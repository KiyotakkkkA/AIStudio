use std::collections::HashMap;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::thread;

use super::{FLAG, REQUEST, UNAVAILABLE, WorkerRequest};
use crate::drivers::mcp::windows_command::{is_file, windows_launch};
use crate::toolchain::LaunchSpec;
use mxc_sdk::v1::{
    self, ContainerRequest, FilesystemPolicy, NetworkAction, NetworkEgressPolicy,
    NetworkIngressPolicy, NetworkPolicy, WaitResult,
};

// Run before Tauri initialisation. Keeping the SDK in a child lets the existing
// foreground and background supervisors own cancellation, pipes and timeouts.
pub fn worker() -> Option<i32> {
    if std::env::args_os().nth(1).as_deref() != Some(std::ffi::OsStr::new(FLAG)) {
        return None;
    }
    Some(run().unwrap_or_else(|error| {
        eprintln!("{UNAVAILABLE} ({error})");
        125
    }))
}

fn run() -> io::Result<i32> {
    let data: WorkerRequest =
        serde_json::from_str(&std::env::var(REQUEST).map_err(io::Error::other)?)?;
    let mut child = v1::spawn(request(data)?, Default::default()).map_err(io::Error::other)?;
    if let Some(mut pipe) = child.take_stdin() {
        thread::spawn(move || {
            let _ = io::copy(&mut io::stdin().lock(), &mut pipe);
        });
    }
    let out = child.take_stdout().map(|mut pipe| {
        thread::spawn(move || {
            let mut stdout = io::stdout().lock();
            io::copy(&mut pipe, &mut stdout)?;
            stdout.flush()
        })
    });
    let err = child
        .take_stderr()
        .map(|mut pipe| thread::spawn(move || io::copy(&mut pipe, &mut io::stderr().lock())));
    let status = child.wait()?;
    if let Some(out) = out {
        out.join().map_err(|_| io::Error::other("stdout"))??;
    }
    if let Some(err) = err {
        err.join().map_err(|_| io::Error::other("stderr"))??;
    }
    Ok(match status {
        WaitResult::Exited(code) => code,
        WaitResult::TimedOut => 124,
    })
}

// CreateProcess receives one command line. Preserve empty arguments, embedded
// quotes and trailing backslashes according to the Windows CRT convention.
fn quote(arg: &str) -> String {
    if !arg.is_empty() && !arg.contains([' ', '\t', '"', '\n', '\r']) {
        return arg.to_owned();
    }
    let mut result = String::from("\"");
    let mut slashes = 0;
    for ch in arg.chars() {
        if ch == '\\' {
            slashes += 1;
            continue;
        }
        result.extend(std::iter::repeat_n(
            '\\',
            if ch == '"' { 2 * slashes + 1 } else { slashes },
        ));
        result.push(ch);
        slashes = 0;
    }
    result.extend(std::iter::repeat_n('\\', slashes * 2));
    result.push('"');
    result
}

// uv run needs exclusive locks even when fully offline. For the bundled
// scripts' simple, pinned PEP 723 manifests, reuse a matching installed
// environment without opening the shared package cache for writes.
fn cached_python(script: &Path, cache: &Path) -> Option<PathBuf> {
    let source = std::fs::read_to_string(script).ok()?;
    let metadata = source.strip_prefix("# /// script")?.split_once("# ///")?.0;
    let field = |prefix: &str| metadata.lines().find_map(|line| line.strip_prefix(prefix));
    let minimum: u32 = field("# requires-python = \">=3.")?
        .strip_suffix('"')?
        .parse()
        .ok()?;
    let dependencies: Vec<String> = serde_json::from_str(field("# dependencies = ")?).ok()?;
    let mut packages = Vec::new();
    for dependency in dependencies {
        let (name, version) = dependency.split_once("==")?;
        if !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
            || !version.bytes().all(|c| c.is_ascii_digit() || c == b'.')
        {
            return None;
        }
        packages.push(format!("{}-{version}.dist-info", name.replace('-', "_")));
    }
    let mut dirs = std::fs::read_dir(cache.join("environments-v2"))
        .ok()?
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| entry.path())
        .collect::<Vec<_>>();
    dirs.sort();
    dirs.into_iter().find(|dir| {
        let lib = dir.join("Lib/site-packages");
        dir.join("Scripts/python.exe").is_file()
            && packages.iter().all(|name| lib.join(name).is_dir())
            && std::fs::read_to_string(dir.join("pyvenv.cfg")).is_ok_and(|config| {
                config
                    .lines()
                    .find_map(|line| line.strip_prefix("version_info = 3."))
                    .and_then(|version| version.split('.').next()?.parse::<u32>().ok())
                    .is_some_and(|minor| minor >= minimum)
            })
    })
}

// App execution aliases delegate to a package manager outside the container.
// Only substitute an unambiguous local CPython installation for the generic alias.
pub(super) fn resolve_python_alias(spec: &mut LaunchSpec, local: &Path) {
    let aliases = local.join("Microsoft/WindowsApps");
    if !["python.exe", "python3.exe"].iter().any(|name| {
        crate::workspace::paths::same_folder(&aliases.join(name), Path::new(&spec.command))
    }) {
        return;
    }
    let Ok(entries) = std::fs::read_dir(local.join("Python")) else {
        return;
    };
    let mut runtimes = entries
        .flatten()
        .filter(|entry| {
            entry
                .file_name()
                .to_string_lossy()
                .starts_with("pythoncore-3.")
        })
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| entry.path())
        .filter(|path| path.join("python.exe").is_file() && path.join("Lib").is_dir());
    if let Some(root) = runtimes.next()
        && runtimes.next().is_none()
    {
        spec.command = root.join("python.exe").to_string_lossy().into_owned();
        spec.env
            .insert("PYTHONHOME".into(), root.to_string_lossy().into_owned());
    }
}

fn request(data: WorkerRequest) -> io::Result<ContainerRequest> {
    let WorkerRequest {
        mut spec,
        temp,
        work,
        skill,
        workspace,
    } = data;
    let mut fs = FilesystemPolicy::default();
    if skill.is_some()
        && spec.args.first().is_some_and(|arg| arg == "run")
        && let Some(script) = spec.args.get(1)
        && let Some(cache) = spec.env.get("UV_CACHE_DIR")
        && let Some(venv) = cached_python(Path::new(script), Path::new(cache))
    {
        spec.command = venv
            .join("Scripts/python.exe")
            .to_string_lossy()
            .into_owned();
        spec.args[0] = "-B".to_owned();
        fs.readonly_paths.push(venv.to_string_lossy().into_owned());
    }
    let cwd = spec.cwd.ok_or_else(|| io::Error::other("missing cwd"))?;
    let mut env: HashMap<String, String> = spec.env.into_iter().collect();
    for key in [
        "SystemRoot",
        "WINDIR",
        "COMSPEC",
        "PATHEXT",
        "PROCESSOR_ARCHITECTURE",
        "NUMBER_OF_PROCESSORS",
    ] {
        if let Ok(value) = std::env::var(key) {
            env.insert(key.to_owned(), value);
        }
    }
    if !env.contains_key("LOCALAPPDATA") {
        let local = zvs_contract::layout::local_data_dir()?;
        env.insert("LOCALAPPDATA".into(), local.to_string_lossy().into_owned());
    }
    if let Some(home) = env.get("PYTHONHOME") {
        fs.readonly_paths.push(home.clone());
    }
    for key in ["TEMP", "TMP", "TMPDIR", "APPDATA", "USERPROFILE", "HOME"] {
        env.insert(key.to_owned(), temp.to_string_lossy().into_owned());
    }
    let launch = windows_launch(&spec.command, &spec.args, &env, &is_file, &cwd);
    let mut command = quote(&launch.file);
    for arg in launch.args {
        command.push(' ');
        if launch.verbatim {
            command.push_str(&arg);
        } else {
            command.push_str(&quote(&arg));
        }
    }
    // Only the host launcher supplies these managed directories. Never grant
    // write access to caches used by subsequent native processes.
    if let Some(directory) = env
        .get("UV_PYTHON_INSTALL_DIR")
        .filter(|path| Path::new(path).is_dir())
    {
        fs.readonly_paths.push(directory.clone());
    }
    env.insert(
        "UV_CACHE_DIR".into(),
        temp.join("uv-cache").to_string_lossy().into_owned(),
    );
    env.insert(
        "npm_config_cache".into(),
        temp.join("npm-cache").to_string_lossy().into_owned(),
    );
    env.insert("UV_OFFLINE".into(), "1".into());
    env.insert("PYTHONDONTWRITEBYTECODE".into(), "1".into());
    if !cwd.starts_with(&temp)
        && !work.as_ref().is_some_and(|dir| cwd.starts_with(dir))
        && !workspace.as_ref().is_some_and(|dir| cwd.starts_with(dir))
    {
        fs.readonly_paths.push(cwd.to_string_lossy().into_owned());
    }
    fs.readwrite_paths.push(temp.to_string_lossy().into_owned());
    if let Some(dir) = workspace {
        fs.readwrite_paths.push(dir.to_string_lossy().into_owned());
    }
    if let Some(dir) = work {
        fs.readwrite_paths.push(dir.to_string_lossy().into_owned());
        if let Some(parent) = dir.parent() {
            let attachments = parent.join("attachments");
            if attachments.is_dir() {
                fs.readonly_paths
                    .push(attachments.to_string_lossy().into_owned());
            }
        }
    }
    if let Some(dir) = skill {
        fs.readonly_paths.push(dir.to_string_lossy().into_owned());
    }
    fs.readonly_paths.push(launch.file);
    Ok(ContainerRequest {
        working_directory: Some(cwd.to_string_lossy().into_owned()),
        filesystem: Some(fs),
        environment: Some(env.into_iter().collect()),
        inherit_default_environment: Some(false),
        network: Some(NetworkPolicy {
            ingress: Some(NetworkIngressPolicy {
                default: Some(NetworkAction::Deny),
                host_loopback: Some(NetworkAction::Deny),
            }),
            egress: Some(NetworkEgressPolicy {
                default: Some(NetworkAction::Deny),
                ..Default::default()
            }),
            ..Default::default()
        }),
        // Node and PowerShell require Win32k even without a visible window.
        // Keep clipboard access and input injection disabled.
        ui: Some(v1::UiPolicy {
            disable: false,
            ..Default::default()
        }),
        ..ContainerRequest::new(command)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::temporary_directory;
    use crate::toolchain::LaunchSpec;

    #[test]
    fn quotes_windows_arguments() {
        assert_eq!(quote(""), "\"\"");
        assert_eq!(quote("a b\\"), "\"a b\\\\\"");
        assert_eq!(quote("a\"b"), "\"a\\\"b\"");
    }

    #[test]
    fn workspace_policy_uses_bound_root_not_cwd() {
        let root = temporary_directory("mxc-policy-");
        let temp = root.join("scratch");
        let workspace = root.join("workspace");
        let cwd = root.join("other");
        let spec = LaunchSpec {
            command: "test.exe".into(),
            args: Vec::new(),
            cwd: Some(cwd.clone()),
            env: Default::default(),
        };
        for bound in [None, Some(workspace.clone())] {
            let plan = request(WorkerRequest {
                spec: spec.clone(),
                temp: temp.clone(),
                work: None,
                skill: None,
                workspace: bound.clone(),
            })
            .expect("request");
            let fs = plan.filesystem.expect("filesystem");
            assert!(
                fs.readonly_paths
                    .contains(&cwd.to_string_lossy().into_owned())
            );
            assert!(
                !fs.readwrite_paths
                    .contains(&cwd.to_string_lossy().into_owned())
            );
            assert_eq!(
                fs.readwrite_paths
                    .contains(&workspace.to_string_lossy().into_owned()),
                bound.is_some()
            );
            let network = plan.network.expect("network");
            assert!(matches!(
                network.egress.expect("egress").default,
                Some(NetworkAction::Deny)
            ));
            assert!(matches!(
                network.ingress.expect("ingress").default,
                Some(NetworkAction::Deny)
            ));
        }
    }

    #[test]
    #[ignore = "requires native Windows MXC and the Windows Python install manager"]
    fn sandbox_runs_python_in_nested_chat_directory() {
        let root = temporary_directory("mxc-python-");
        let temp = root.join("scratch");
        let work = root.join("work");
        let cwd = work.join("_work");
        std::fs::create_dir_all(&cwd).expect("cwd");
        std::fs::create_dir(&temp).expect("scratch");
        let file = cwd.join("benchmark.py");
        std::fs::write(
            &file,
            "import os; assert os.environ['LOCALAPPDATA']; print(sorted([3, 1, 2]))",
        )
        .expect("script");
        let local = zvs_contract::layout::local_data_dir().expect("known folder");
        let spec = LaunchSpec {
            command: local
                .join("Microsoft/WindowsApps/python.exe")
                .to_string_lossy()
                .into_owned(),
            args: vec![file.to_string_lossy().into_owned()],
            cwd: Some(cwd),
            env: Default::default(),
        };
        let native =
            super::super::windows_launch_spec(spec.clone(), super::super::Isolation::Native)
                .expect("native");
        let output = std::process::Command::new(native.command)
            .args(native.args)
            .current_dir(native.cwd.expect("cwd"))
            .envs(native.env)
            .output()
            .expect("native python");
        assert!(output.status.success(), "{output:?}");
        let spec = super::super::windows_launch_spec(spec, super::super::Isolation::Sandbox)
            .expect("sandbox");
        let plan = request(WorkerRequest {
            spec,
            temp,
            work: Some(work),
            skill: None,
            workspace: None,
        })
        .expect("request");
        let isolated = v1::run(plan, Default::default()).expect("MXC starts");
        assert_eq!(isolated.outcome, WaitResult::Exited(0), "{isolated:?}");
        assert_eq!(
            String::from_utf8_lossy(&isolated.stdout).trim(),
            "[1, 2, 3]"
        );
        assert_eq!(isolated.stdout, output.stdout);
    }

    #[test]
    #[ignore = "requires native Windows MXC support"]
    fn sandbox_enforces_file_boundaries() {
        let root = temporary_directory("mxc-test-");
        let temp = root.join("scratch");
        let cwd = root.join("project");
        let work = root.join("work");
        for dir in [&temp, &cwd, &work] {
            std::fs::create_dir(dir).expect("directory");
        }
        std::fs::write(cwd.join("input.txt"), "hello").expect("input");
        std::fs::write(root.join("private.txt"), "private").expect("outside");
        let spec = LaunchSpec {
            command: std::env::var("COMSPEC").expect("cmd"),
            args: vec!["/d".into(), "/c".into(), "type input.txt > ..\\work\\result.txt & echo nope > blocked.txt & type ..\\private.txt".into()],
            cwd: Some(cwd.clone()),
            env: Default::default(),
        };
        let request = request(WorkerRequest {
            spec,
            temp,
            work: Some(work.clone()),
            skill: None,
            workspace: None,
        })
        .expect("request");
        let output = v1::run(request, Default::default()).expect("MXC starts");
        assert!(work.join("result.txt").exists(), "{output:?}");
        assert_eq!(
            std::fs::read(work.join("result.txt")).expect("result"),
            b"hello"
        );
        assert!(!cwd.join("blocked.txt").exists());
        assert!(!String::from_utf8_lossy(&output.stdout).contains("private"));
        assert_ne!(output.outcome, WaitResult::Exited(0));
    }
}
