use std::{path::Path, process::Stdio, time::Duration};
use tokio::{io::AsyncReadExt, process::Command, time::timeout};
use zvs_contract::{
    AppError, AppErrorCode,
    explorer::{GitAction, GitActionInput, GitChangesDto, GitFile},
};

const LIMIT: u64 = 8 * 1024 * 1024;

fn failed() -> AppError {
    AppError::new(
        AppErrorCode::ValidationFailed,
        "Не удалось получить изменения Git",
    )
}

async fn run(root: &Path, args: &[&str]) -> Result<Option<String>, AppError> {
    let mut cmd = Command::new("git");
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    // A clean filter can execute a repository-configured process even during diff.
    if args.first() == Some(&"diff") {
        let keys = Box::pin(run(root, &["config", "--null", "--name-only", "--list"]))
            .await?
            .ok_or_else(failed)?;
        for key in keys
            .split_terminator('\0')
            .filter(|key| key.starts_with("filter."))
        {
            if key.ends_with(".process") || key.ends_with(".clean") {
                cmd.arg("-c").arg(format!("{key}="));
            } else if key.ends_with(".required") {
                cmd.arg("-c").arg(format!("{key}=false"));
            }
        }
    }
    let mut child = cmd
        .current_dir(root)
        .args([
            "--no-pager",
            "--no-optional-locks",
            "--no-lazy-fetch",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "diff.relative=true",
        ])
        .args(args)
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|_| failed())?;
    let mut bytes = Vec::new();
    child
        .stdout
        .take()
        .ok_or_else(failed)?
        .take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .await
        .map_err(|_| failed())?;
    if bytes.len() as u64 > LIMIT {
        return Err(failed());
    }
    Ok(child
        .wait()
        .await
        .map_err(|_| failed())?
        .success()
        .then(|| String::from_utf8_lossy(&bytes).into_owned()))
}

fn parse(output: &str) -> Result<Vec<GitFile>, AppError> {
    if output.is_empty() {
        return Ok(vec![]);
    }
    let (stats, body) = output.split_once("\0\0").ok_or_else(failed)?;
    let mut patches = body
        .strip_prefix("diff --git ")
        .ok_or_else(failed)?
        .split("\ndiff --git ");
    let files = stats
        .split('\0')
        .map(|line| {
            let mut fields = line.splitn(3, '\t');
            let added = fields.next().ok_or_else(failed)?.parse().unwrap_or(0);
            let removed = fields.next().ok_or_else(failed)?.parse().unwrap_or(0);
            let path = fields.next().ok_or_else(failed)?.to_owned();
            let patch = patches
                .next()
                .ok_or_else(failed)?
                .split_once('\n')
                .ok_or_else(failed)?
                .1
                .to_owned();
            Ok(GitFile {
                path,
                added,
                removed,
                patch: Some(patch),
            })
        })
        .collect::<Result<Vec<_>, AppError>>()?;
    if patches.next().is_some() {
        return Err(failed());
    }
    Ok(files)
}

async fn diff(root: &Path, revisions: &[&str]) -> Result<Vec<GitFile>, AppError> {
    let mut args = vec![
        "diff",
        "--relative",
        "--numstat",
        "-z",
        "--patch",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--ignore-submodules=all",
    ];
    args.extend_from_slice(revisions);
    args.extend(["--", "."]);
    parse(&run(root, &args).await?.ok_or_else(failed)?)
}

async fn snapshot(root: &Path) -> Result<Option<GitChangesDto>, AppError> {
    if run(root, &["rev-parse", "--is-inside-work-tree"])
        .await?
        .as_deref()
        .map(str::trim)
        != Some("true")
    {
        return Ok(None);
    }
    let head = run(root, &["rev-parse", "--verify", "HEAD"]).await?;
    let branch = run(root, &["symbolic-ref", "--short", "-q", "HEAD"])
        .await?
        .map(|s| s.trim().to_owned())
        .unwrap_or_else(|| head.as_deref().unwrap_or("HEAD").chars().take(8).collect());
    let upstream = run(
        root,
        &[
            "rev-parse",
            "--abbrev-ref",
            "--symbolic-full-name",
            "@{upstream}",
        ],
    )
    .await?
    .map(|s| s.trim().to_owned());
    let committed = if upstream.is_some() {
        diff(root, &["@{upstream}...HEAD"]).await?
    } else {
        vec![]
    };
    let mut local = if head.is_some() {
        diff(root, &["HEAD"]).await?
    } else {
        diff(root, &["--cached"]).await?
    };
    let others = run(
        root,
        &[
            "ls-files",
            "--others",
            "--exclude-standard",
            "-z",
            "--",
            ".",
        ],
    )
    .await?
    .ok_or_else(failed)?;
    for path in others.split_terminator('\0') {
        local.push(GitFile {
            path: path.to_owned(),
            added: 0,
            removed: 0,
            patch: None,
        });
    }
    let staged = run(
        root,
        &[
            "diff",
            "--cached",
            "--name-only",
            "--relative",
            "--no-ext-diff",
            "--no-textconv",
            "-z",
            "--",
            ".",
        ],
    )
    .await?
    .ok_or_else(failed)?
    .split_terminator('\0')
    .map(str::to_owned)
    .collect();
    let branches = run(
        root,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:strip=2)",
            "refs/heads/",
        ],
    )
    .await?
    .ok_or_else(failed)?
    .lines()
    .map(str::to_owned)
    .collect();
    let at_root = run(root, &["rev-parse", "--show-prefix"])
        .await?
        .is_some_and(|s| s.trim_end_matches(['\r', '\n']).is_empty());
    let remote_name = run(
        root,
        &["config", "--get", &format!("branch.{branch}.remote")],
    )
    .await?
    .map(|s| s.trim().to_owned())
    .unwrap_or_else(|| "origin".to_owned());
    let remote = run(root, &["remote"])
        .await?
        .ok_or_else(failed)?
        .lines()
        .any(|name| name == remote_name && !name.starts_with('-'))
        .then_some(remote_name);
    let remote_branch = run(
        root,
        &["config", "--get", &format!("branch.{branch}.merge")],
    )
    .await?
    .and_then(|s| s.trim().strip_prefix("refs/heads/").map(str::to_owned))
    .unwrap_or_else(|| branch.clone());
    Ok(Some(GitChangesDto {
        branches,
        staged,
        root: at_root.then(|| root.to_string_lossy().into_owned()),
        head: head.map(|s| s.trim().to_owned()),
        remote,
        remote_branch,
        branch,
        upstream,
        local,
        committed,
    }))
}

pub async fn changes(root: &Path) -> Result<Option<GitChangesDto>, AppError> {
    timeout(Duration::from_secs(15), snapshot(root))
        .await
        .map_err(|_| failed())?
}

fn conflict(message: &str) -> AppError {
    AppError::new(AppErrorCode::Conflict, message)
}

async fn execute(root: &Path, args: &[&str], message: &str) -> Result<(), AppError> {
    timeout(Duration::from_secs(120), run(root, args))
        .await
        .map_err(|_| conflict("Превышено время ожидания Git. Обновите список изменений."))??
        .ok_or_else(|| conflict(message))?;
    Ok(())
}

pub async fn act(root: &Path, input: &GitActionInput) -> Result<(), AppError> {
    static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _guard = BUSY
        .try_lock()
        .map_err(|_| conflict("Другая операция Git ещё не завершена."))?;
    let data = changes(root).await?.ok_or_else(failed)?;
    if data.root.as_ref() != Some(&input.root)
        || data.branch != input.branch
        || data.head != input.head
    {
        return Err(conflict(
            "Рабочая папка или ветка изменилась. Обновите список изменений.",
        ));
    }
    let target = &input.target;
    if matches!(input.action, GitAction::Switch | GitAction::Create) {
        if target.starts_with('-')
            || target == "HEAD"
            || target == "@"
            || target.contains('\0')
            || run(root, &["check-ref-format", &format!("refs/heads/{target}")])
                .await?
                .is_none()
        {
            return Err(conflict("Недопустимое имя ветки."));
        }
        if input.action == GitAction::Create {
            return execute(
                root,
                &["switch", "--no-track", "-c", target],
                "Не удалось создать ветку. Проверьте её имя и локальные изменения.",
            )
            .await;
        }
        if !data.branches.contains(target) {
            return Err(conflict("Ветка не найдена."));
        }
        return execute(
            root,
            &["switch", "--no-guess", "--", target],
            "Не удалось переключить ветку. Проверьте локальные изменения.",
        )
        .await;
    }
    if run(root, &["symbolic-ref", "-q", "HEAD"]).await?.is_none() {
        return Err(conflict("Сначала выберите или создайте ветку."));
    }
    let push = matches!(input.action, GitAction::Push | GitAction::CommitPush);
    if push
        && data
            .remote
            .as_ref()
            .is_none_or(|name| format!("{name}/{}", data.remote_branch) != *target)
    {
        return Err(conflict(
            "Проверьте удалённую ветку и обновите список изменений.",
        ));
    }
    let commit = input.action != GitAction::Push;
    if commit {
        if input.message.contains('\0') {
            return Err(conflict("Недопустимое сообщение коммита."));
        }
        if input.include_unstaged {
            execute(
                root,
                &["add", "-A", "--", "."],
                "Не удалось подготовить файлы для коммита.",
            )
            .await?;
        }
        let paths = run(root, &["diff", "--cached", "--name-only", "-z", "--"])
            .await?
            .ok_or_else(failed)?;
        let mut files = paths.split_terminator('\0');
        let first = files
            .next()
            .ok_or_else(|| conflict("Нет подготовленных изменений для коммита."))?;
        let generated = if files.next().is_none() {
            format!("Update {first}")
        } else {
            format!("Update {} files", paths.split_terminator('\0').count())
        };
        let message = if input.message.trim().is_empty() {
            &generated
        } else {
            input.message.trim()
        };
        execute(root,&["commit","-m",message],"Не удалось создать коммит. Проверьте имя автора, адрес почты и подготовленные изменения.").await?;
    }
    if push {
        let remote = data.remote.as_deref().ok_or_else(failed)?;
        let refspec = format!(
            "refs/heads/{}:refs/heads/{}",
            data.branch, data.remote_branch
        );
        let message = if commit {
            "Коммит создан, но отправить его не удалось. Проверьте доступ к репозиторию и повторите отправку."
        } else {
            "Не удалось отправить коммиты. Проверьте доступ к репозиторию и состояние удалённой ветки."
        };
        execute(
            root,
            &[
                "push",
                "--no-follow-tags",
                "--set-upstream",
                "--",
                remote,
                &refspec,
            ],
            message,
        )
        .await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn changes_are_scoped_to_the_selected_subfolder() {
        let dir = crate::testing::temporary_directory("git-panel-");
        let root = dir.path();
        let sub = root.join("src");
        std::fs::create_dir(&sub).unwrap();
        run(root, &["init", "-q"]).await.unwrap().unwrap();
        std::fs::write(sub.join("a.txt"), "before\n").unwrap();
        std::fs::write(root.join("outside.txt"), "hidden\n").unwrap();
        run(root, &["add", "."]).await.unwrap().unwrap();
        run(
            root,
            &[
                "-c",
                "user.name=test",
                "-c",
                "user.email=test@example.org",
                "commit",
                "--no-gpg-sign",
                "-qm",
                "base",
            ],
        )
        .await
        .unwrap()
        .unwrap();
        std::fs::write(sub.join("a.txt"), "after\n").unwrap();
        std::fs::write(sub.join("new.txt"), "new\n").unwrap();
        std::fs::write(root.join("outside.txt"), "changed\n").unwrap();
        let result = changes(&sub).await.unwrap().unwrap();
        assert_eq!(result.local.len(), 2);
        assert_eq!(result.local[0].path, "a.txt");
        assert_eq!(result.local[0].added, 1);
        assert_eq!(result.local[1].path, "new.txt");
        assert!(result.local[1].patch.is_none());
    }

    #[tokio::test]
    async fn commit_switch_and_push_to_a_local_remote() {
        let dir = crate::testing::temporary_directory("git-actions-");
        let remote = crate::testing::temporary_directory("git-remote-");
        let root = dir.path();
        run(remote.path(), &["init", "--bare", "-q"])
            .await
            .unwrap()
            .unwrap();
        for args in [
            vec!["init", "-q", "-b", "main"],
            vec!["config", "user.name", "test"],
            vec!["config", "user.email", "test@example.org"],
            vec!["config", "commit.gpgSign", "false"],
            vec!["remote", "add", "origin", remote.path().to_str().unwrap()],
        ] {
            run(root, &args).await.unwrap().unwrap();
        }
        std::fs::write(root.join("a.txt"), "hello\n").unwrap();
        let mut input = GitActionInput {
            id: zvs_contract::ConversationId::parse("0199aa11-1111-7111-8111-111111111111")
                .unwrap(),
            action: GitAction::CommitPush,
            root: root.to_string_lossy().into_owned(),
            branch: "main".into(),
            head: None,
            target: "origin/main".into(),
            message: String::new(),
            include_unstaged: true,
        };
        act(root, &input).await.unwrap();
        let snapshot = changes(root).await.unwrap().unwrap();
        assert_eq!(snapshot.upstream.as_deref(), Some("origin/main"));
        assert!(snapshot.local.is_empty());
        assert!(act(root, &input).await.is_err());
        input.head = snapshot.head;
        input.action = GitAction::Create;
        input.target = "--detach".into();
        assert!(act(root, &input).await.is_err());
        input.target = "topic".into();
        act(root, &input).await.unwrap();
        input.action = GitAction::Switch;
        input.branch = "topic".into();
        input.target = "main".into();
        act(root, &input).await.unwrap();
        assert_eq!(changes(root).await.unwrap().unwrap().branch, "main");
    }

    #[test]
    fn pairs_binary_and_text_patches_with_literal_paths() {
        let files=parse("1\t2\ta b\0-\t-\tф\tб\0\0diff --git a/a b b/a b\n@@ -1 +1 @@\n+one\ndiff --git a/x b/x\nBinary files differ\n").unwrap();
        assert_eq!(files[0].removed, 2);
        assert_eq!(files[1].path, "ф\tб");
        assert_eq!(files[1].patch.as_deref(), Some("Binary files differ\n"));
        assert!(parse("1\t0\tx\0\0").is_err());
        assert!(parse("").unwrap().is_empty());
    }
}
