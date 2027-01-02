use super::{
    AppError, AppErrorCode, CatalogueItemState as State, DownloadItemKind, DownloadKind,
    SpeechModelDto, StartDownloadInput, VoiceModelInput, VoiceModelsDto, VoiceService, catalogue,
    missing,
};
use crate::{
    downloads::CatalogueItem,
    toolchain::{ToolchainCommand, ToolchainService},
};
use std::{process::Stdio, time::Duration};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use zvs_contract::{CatalogueSource, ToolchainRuntime, ToolchainSource, ToolchainStatus};

const KEY: &str = "voice.output.pack";
const URL: &str = "https://models.silero.ai/models/tts/ru";
const UV: ToolchainRuntime = ToolchainRuntime::Uv;

struct Pack {
    name: &'static str,
    label: &'static str,
    description: &'static str,
    size: u64,
    checksum: &'static str,
}

const PACKS: [Pack; 1] = [Pack {
    name: "xenia",
    label: "Ксения",
    description: "Русский голос для озвучивания ответов в голосовом чате.",
    size: 141 * 1024 * 1024,
    checksum: "04cc9b1d08ce38bcaa9d02c488d80d3e6806d17f7eaa7c95982f36a3cbf50b2e",
}];

impl Pack {
    fn key(&self) -> String {
        format!("curated:voice:{}", self.name)
    }
    fn file(&self) -> String {
        "v5_6_ru.pt".into()
    }
}

pub(super) fn items() -> impl Iterator<Item = CatalogueItem> {
    PACKS.iter().map(|pack| CatalogueItem {
        display_name: format!("{} · Silero", pack.label),
        description: pack.description.into(),
        size_bytes: pack.size,
        url: format!("{URL}/{}", pack.file()),
        file_name: pack.file(),
        checksum: catalogue::checksum(pack.checksum),
        tags: vec!["голосовой пакет".into(), "русский".into(), "Silero".into()],
        ..CatalogueItem::new(
            pack.key(),
            DownloadItemKind::Model,
            CatalogueSource::Curated,
            format!("silero-{}", pack.name),
        )
    })
}

fn unavailable() -> AppError {
    AppError::new(
        AppErrorCode::Conflict,
        "Голосовой пакет или среда выполнения недоступны",
    )
}
fn failure() -> AppError {
    AppError::new(AppErrorCode::NativeError, "Не удалось озвучить ответ")
}

pub(super) fn runtime(tools: &ToolchainService) -> Result<State, AppError> {
    let dto = tools.get(UV)?;
    Ok(match dto.status {
        ToolchainStatus::Ready if dto.source == Some(ToolchainSource::Managed) => State::Installed,
        ToolchainStatus::Installing => State::Downloading,
        _ => State::Available,
    })
}

impl VoiceService {
    fn pack_path(&self, pack: &Pack) -> std::path::PathBuf {
        DownloadKind::Model
            .dir(&self.options().assets_dir)
            .join(pack.file())
    }

    pub async fn packs(&self, tools: &ToolchainService) -> Result<VoiceModelsDto, AppError> {
        let states = self.states().await?;
        let models: Vec<_> = PACKS
            .iter()
            .enumerate()
            .map(|(i, p)| {
                let key = p.key();
                let state = states.get(&key).copied().unwrap_or(State::Available);
                SpeechModelDto {
                    model_ref: key,
                    display_name: p.label.into(),
                    description: p.description.into(),
                    size_bytes: p.size,
                    state: if state == State::Installed && !self.pack_path(p).is_file() {
                        State::Available
                    } else {
                        state
                    },
                    recommended: i == 0,
                }
            })
            .collect();
        let selected = self.stored_string(KEY)?;
        let mut installed = models.iter().filter(|m| m.state == State::Installed);
        let selected_ref = installed
            .clone()
            .find(|m| Some(&m.model_ref) == selected.as_ref())
            .or_else(|| installed.next())
            .map(|m| m.model_ref.clone());
        Ok(VoiceModelsDto {
            models,
            selected_ref,
            engine_state: runtime(tools)?,
            recommended_ref: PACKS[0].key(),
            reason: "Для синтеза речи используется uv из раздела «Среды выполнения».".into(),
        })
    }

    pub async fn install_pack(
        &self,
        tools: &ToolchainService,
        input: &VoiceModelInput,
    ) -> Result<VoiceModelsDto, AppError> {
        let list = self.packs(tools).await?;
        let model = list
            .models
            .iter()
            .find(|m| m.model_ref == input.model_ref)
            .ok_or_else(unavailable)?;
        if !catalogue::speech_supported(self.options().platform) {
            return Err(unavailable());
        }
        if missing(list.engine_state) {
            tools.install(UV).await?;
        }
        if missing(model.state) {
            self.options()
                .downloads
                .start(&StartDownloadInput::new(&model.model_ref))
                .await?;
        }
        self.options()
            .settings
            .set(KEY, &serde_json::json!(model.model_ref))?;
        self.packs(tools).await
    }

    pub async fn select_pack(
        &self,
        tools: &ToolchainService,
        input: &VoiceModelInput,
    ) -> Result<VoiceModelsDto, AppError> {
        let mut list = self.packs(tools).await?;
        if !list
            .models
            .iter()
            .any(|m| m.model_ref == input.model_ref && m.state == State::Installed)
        {
            return Err(unavailable());
        }
        self.options()
            .settings
            .set(KEY, &serde_json::json!(input.model_ref))?;
        list.selected_ref = Some(input.model_ref.clone());
        Ok(list)
    }

    pub async fn synthesize(
        &self,
        tools: &ToolchainService,
        text: &str,
    ) -> Result<String, AppError> {
        if text.chars().count() > 500 || runtime(tools)? != State::Installed {
            return Err(unavailable());
        }
        let selected = self.stored_string(KEY)?;
        let mut available = PACKS.iter().filter(|p| self.pack_path(p).is_file());
        let pack = available
            .clone()
            .find(|p| Some(&p.key()) == selected.as_ref())
            .or_else(|| available.next())
            .ok_or_else(unavailable)?;
        let mut slot = self.inner.speaker.lock().await;
        let mut speaker = match slot.take() {
            Some(worker) => worker,
            None => Worker::start(tools, &self.pack_path(pack), pack.checksum, false)?,
        };
        let audio = tokio::time::timeout(Duration::from_secs(300), speaker.request(text))
            .await
            .map_err(|_| failure())??;
        *slot = Some(speaker);
        Ok(audio)
    }

    pub(super) async fn transcribe_gigaam(
        &self,
        model: &super::SpeechModel,
        audio: &std::path::Path,
    ) -> Result<String, AppError> {
        let failed = || AppError::new(AppErrorCode::NativeError, super::whisper::RECOGNITION_FAILED);
        let mut slot = self.inner.gigaam.lock().await;
        let mut worker = match slot.take() {
            Some(worker) => worker,
            None => Worker::start(
                &self.options().toolchain,
                &self.model_path(model),
                model.sha256,
                true,
            )
            .map_err(|_| failed())?,
        };
        let path = audio.to_str().ok_or_else(failed)?;
        let reply = tokio::time::timeout(Duration::from_secs(300), worker.request(path))
            .await
            .map_err(|_| failed())?
            .map_err(|_| failed())?;
        let text = serde_json::from_str(&reply).map_err(|_| failed())?;
        *slot = Some(worker);
        Ok(text)
    }
}

pub(super) struct Worker {
    _process: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
}

impl Worker {
    fn start(
        tools: &ToolchainService,
        path: &std::path::Path,
        checksum: &str,
        recognition: bool,
    ) -> Result<Self, AppError> {
        let spec = tools.launch(ToolchainCommand::Uv, &[])?;
        if !std::path::Path::new(&spec.command).starts_with(tools.root()) {
            return Err(unavailable());
        }
        let mut command = Command::new(spec.command);
        command
            .envs(spec.env)
            .args([
                "run",
                "--no-project",
                "--no-config",
                "--python",
                "3.12",
                "--with",
                "torch==2.9.1",
                "--with",
                "numpy==2.6.0",
            ]);
        let script = if recognition {
            command.args([
                "--with",
                "torchaudio==2.9.1",
                "--with",
                "gigaam @ https://github.com/salute-developers/GigaAM/archive/fc30525741be9c11e4d014814a2df3113730da19.zip",
            ]);
            include_str!("gigaam.py")
        } else {
            command.args(["--with", "num2words==0.5.14"]);
            include_str!("speaker.py")
        };
        command
            .args(["python", "-I", "-u", "-c", script])
            .arg(path)
            .arg(checksum)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        let mut process = command.spawn().map_err(|_| failure())?;
        Ok(Self {
            input: process.stdin.take().ok_or_else(failure)?,
            output: BufReader::new(process.stdout.take().ok_or_else(failure)?),
            _process: process,
        })
    }

    async fn request(&mut self, text: &str) -> Result<String, AppError> {
        let mut line = serde_json::to_vec(text).map_err(|_| failure())?;
        line.push(b'\n');
        self.input.write_all(&line).await.map_err(|_| failure())?;
        let mut result = String::new();
        if self
            .output
            .read_line(&mut result)
            .await
            .map_err(|_| failure())?
            == 0
        {
            return Err(failure());
        }
        Ok(result.trim_end().to_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use zvs_contract::Validate;

    #[test]
    fn only_xenia_is_offered_with_a_pinned_digest() {
        assert_eq!(items().count(), 1);
        assert_eq!(PACKS[0].key(), "curated:voice:xenia");
        for item in items() {
            assert!(item.checksum.is_some());
            assert!(item.checksum.validate().is_ok());
            assert!(item.url.ends_with(&item.file_name));
        }
    }
}
