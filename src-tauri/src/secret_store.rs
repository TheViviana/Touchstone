use crate::config;
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

/// 本地凭据文件（ADR 0036）：只存应用所需的 API Key，不访问系统钥匙串。
const SECRET_FILE_NAME: &str = "secrets.json";
const MAX_KEY_BYTES: usize = 4096;
const MISSING_LLM_KEY: &str = "尚未配置 oMLX API Key，请先在「设置 → 模型与翻译」中保存";
const MISSING_MINERU_KEY: &str = "尚未配置 MinerU API Key，请先在「设置 → 导入与解析」中保存";
const MISSING_IMAGE_KEY: &str =
    "尚未配置图像生成 API Key（可留空沿用模型服务 API Key），请先在「设置 → 图像生成」中保存";
const MISSING_TTS_KEY: &str =
    "尚未配置语音合成 API Key（可留空沿用模型服务 API Key），请先在「设置 → 语音」中保存";
const MISSING_STT_KEY: &str =
    "尚未配置语音转写 API Key（可留空沿用语音合成/模型服务 API Key），请先在「设置 → 语音」中保存";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(clippy::enum_variant_names)]
pub enum SecretKind {
    OmlxApiKey,
    MineruApiKey,
    ImageApiKey,
    TtsApiKey,
    SttApiKey,
}

/// 凭据文件内容；只允许白名单字段，界面永远只拿到状态、拿不到明文。
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct StoredSecrets {
    #[serde(default)]
    omlx_api_key: Option<String>,
    #[serde(default)]
    mineru_api_key: Option<String>,
    #[serde(default)]
    image_api_key: Option<String>,
    #[serde(default)]
    tts_api_key: Option<String>,
    #[serde(default)]
    stt_api_key: Option<String>,
}

impl StoredSecrets {
    fn get(&self, kind: SecretKind) -> Option<String> {
        match kind {
            SecretKind::OmlxApiKey => self.omlx_api_key.clone(),
            SecretKind::MineruApiKey => self.mineru_api_key.clone(),
            SecretKind::ImageApiKey => self.image_api_key.clone(),
            SecretKind::TtsApiKey => self.tts_api_key.clone(),
            SecretKind::SttApiKey => self.stt_api_key.clone(),
        }
    }

    fn set(&mut self, kind: SecretKind, value: Option<String>) {
        match kind {
            SecretKind::OmlxApiKey => self.omlx_api_key = value,
            SecretKind::MineruApiKey => self.mineru_api_key = value,
            SecretKind::ImageApiKey => self.image_api_key = value,
            SecretKind::TtsApiKey => self.tts_api_key = value,
            SecretKind::SttApiKey => self.stt_api_key = value,
        }
    }

    fn is_empty(&self) -> bool {
        self.omlx_api_key.is_none()
            && self.mineru_api_key.is_none()
            && self.image_api_key.is_none()
            && self.tts_api_key.is_none()
            && self.stt_api_key.is_none()
    }
}

/// 凭据读写的最小后端；默认实现落应用配置目录下的私有文件，测试可注入假后端。
pub(crate) trait SecretBackend {
    fn read_doc(&self) -> Result<StoredSecrets, String>;
    fn write_doc(&self, doc: &StoredSecrets) -> Result<(), String>;
    fn delete_file(&self) -> Result<(), String>;
}

/// 应用配置目录下的 `secrets.json`；文件权限收为仅当前用户可读写（0600）。
pub(crate) struct LocalFileStore {
    path: PathBuf,
}

impl LocalFileStore {
    pub(crate) fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }

    pub(crate) fn at_config_dir() -> Result<Self, AppError> {
        let dir = config::config_dir()
            .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.message))?;
        Ok(Self::new(dir.join(SECRET_FILE_NAME)))
    }
}

fn clean(value: Option<String>) -> Option<String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
}

fn read_doc_from(path: &Path) -> Result<StoredSecrets, String> {
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(StoredSecrets::default())
        }
        Err(error) => return Err(error.to_string()),
    };
    if text.trim().is_empty() {
        return Ok(StoredSecrets::default());
    }
    let parsed: StoredSecrets =
        serde_json::from_str(&text).map_err(|error| format!("凭据文件损坏：{error}"))?;
    Ok(StoredSecrets {
        omlx_api_key: clean(parsed.omlx_api_key),
        mineru_api_key: clean(parsed.mineru_api_key),
        image_api_key: clean(parsed.image_api_key),
        tts_api_key: clean(parsed.tts_api_key),
        stt_api_key: clean(parsed.stt_api_key),
    })
}

fn write_private_file(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path).map_err(|error| error.to_string())?;
    file.write_all(bytes).map_err(|error| error.to_string())?;
    file.sync_all().map_err(|error| error.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn delete_secret_at(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

fn write_doc_to(path: &Path, doc: &StoredSecrets) -> Result<(), String> {
    if doc.is_empty() {
        return delete_secret_at(path);
    }
    let parent = path
        .parent()
        .ok_or_else(|| "凭据文件路径无效".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let payload = serde_json::to_vec_pretty(doc).map_err(|error| error.to_string())?;
    let tmp = path.with_extension(format!("json.tmp-{}", std::process::id()));
    write_private_file(&tmp, &payload)?;
    #[cfg(windows)]
    {
        // Windows 的 rename 不覆盖既有文件；先删旧文件再替换。
        if path.exists() {
            if let Err(error) = fs::remove_file(path) {
                let _ = fs::remove_file(&tmp);
                return Err(error.to_string());
            }
        }
    }
    if let Err(error) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(error.to_string());
    }
    Ok(())
}

impl SecretBackend for LocalFileStore {
    fn read_doc(&self) -> Result<StoredSecrets, String> {
        read_doc_from(&self.path)
    }

    fn write_doc(&self, doc: &StoredSecrets) -> Result<(), String> {
        write_doc_to(&self.path, doc)
    }

    fn delete_file(&self) -> Result<(), String> {
        delete_secret_at(&self.path)
    }
}

fn store_error(action: &str, detail: String) -> AppError {
    AppError::new(
        "LLM_AUTH_FAILED",
        format!("无法访问本地 API Key 存储（{action}）：{detail}"),
    )
}

/// 保存前统一校验：去首尾空白，拒绝空串、控制字符与超长值。
pub fn normalize_key(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::new("STATE_INVALID", "API Key 不能为空"));
    }
    if trimmed.len() > MAX_KEY_BYTES || trimmed.chars().any(char::is_control) {
        return Err(AppError::new("STATE_INVALID", "API Key 格式不合法"));
    }
    Ok(trimmed.to_string())
}

fn status_with(backend: &dyn SecretBackend, kind: SecretKind) -> Result<bool, AppError> {
    let doc = backend
        .read_doc()
        .map_err(|detail| store_error("读取", detail))?;
    Ok(doc.get(kind).is_some_and(|value| !value.trim().is_empty()))
}

fn set_with(backend: &dyn SecretBackend, kind: SecretKind, raw: &str) -> Result<(), AppError> {
    let key = normalize_key(raw)?;
    let mut doc = backend
        .read_doc()
        .map_err(|detail| store_error("读取", detail))?;
    doc.set(kind, Some(key));
    backend
        .write_doc(&doc)
        .map_err(|detail| store_error("写入", detail))
}

fn clear_with(backend: &dyn SecretBackend, kind: SecretKind) -> Result<(), AppError> {
    let mut doc = backend
        .read_doc()
        .map_err(|detail| store_error("读取", detail))?;
    doc.set(kind, None);
    let outcome = if doc.is_empty() {
        backend.delete_file()
    } else {
        backend.write_doc(&doc)
    };
    outcome.map_err(|detail| store_error("删除", detail))
}

fn require_with(backend: &dyn SecretBackend, kind: SecretKind) -> Result<String, AppError> {
    let doc = backend
        .read_doc()
        .map_err(|detail| store_error("读取", detail))?;
    match doc.get(kind) {
        Some(raw) if !raw.trim().is_empty() => Ok(raw.trim().to_string()),
        _ => Err(AppError::new(
            "LLM_AUTH_FAILED",
            match kind {
                SecretKind::OmlxApiKey => MISSING_LLM_KEY,
                SecretKind::MineruApiKey => MISSING_MINERU_KEY,
                SecretKind::ImageApiKey => MISSING_IMAGE_KEY,
                SecretKind::TtsApiKey => MISSING_TTS_KEY,
                SecretKind::SttApiKey => MISSING_STT_KEY,
            },
        )),
    }
}

pub fn llm_key_status_with(backend: &dyn SecretBackend) -> Result<bool, AppError> {
    status_with(backend, SecretKind::OmlxApiKey)
}

pub fn set_llm_key_with(backend: &dyn SecretBackend, raw: &str) -> Result<(), AppError> {
    set_with(backend, SecretKind::OmlxApiKey, raw)
}

pub fn clear_llm_key_with(backend: &dyn SecretBackend) -> Result<(), AppError> {
    clear_with(backend, SecretKind::OmlxApiKey)
}

/// LLM 请求前的唯一入口：缺 Key 直接拒绝，不发空鉴权请求；Key 只留在 Rust 侧。
pub fn require_llm_key_with(backend: &dyn SecretBackend) -> Result<String, AppError> {
    require_with(backend, SecretKind::OmlxApiKey)
}

pub fn mineru_key_status_with(backend: &dyn SecretBackend) -> Result<bool, AppError> {
    status_with(backend, SecretKind::MineruApiKey)
}

pub fn set_mineru_key_with(backend: &dyn SecretBackend, raw: &str) -> Result<(), AppError> {
    set_with(backend, SecretKind::MineruApiKey, raw)
}

pub fn clear_mineru_key_with(backend: &dyn SecretBackend) -> Result<(), AppError> {
    clear_with(backend, SecretKind::MineruApiKey)
}

/// 远程解析前的唯一入口：缺 Key 直接拒绝，不把匿名请求发到官方 API。
pub fn require_mineru_key_with(backend: &dyn SecretBackend) -> Result<String, AppError> {
    require_with(backend, SecretKind::MineruApiKey)
}

/// 媒体服务 Key 缺失时沿用模型服务 Key，避免同一服务需要在两个页面重复保存。
fn require_media_key_with(
    backend: &dyn SecretBackend,
    kind: SecretKind,
) -> Result<String, AppError> {
    match require_with(backend, kind) {
        Ok(key) => Ok(key),
        Err(error) => match require_with(backend, SecretKind::OmlxApiKey) {
            Ok(key) => Ok(key),
            Err(_) => Err(error),
        },
    }
}

fn set_media_key_with(
    backend: &dyn SecretBackend,
    kind: SecretKind,
    raw: &str,
) -> Result<(), AppError> {
    set_with(backend, kind, raw)
}

pub fn image_key_status_with(backend: &dyn SecretBackend) -> Result<bool, AppError> {
    status_with(backend, SecretKind::ImageApiKey)
}

pub fn set_image_key_with(backend: &dyn SecretBackend, raw: &str) -> Result<(), AppError> {
    set_media_key_with(backend, SecretKind::ImageApiKey, raw)
}

pub fn clear_image_key_with(backend: &dyn SecretBackend) -> Result<(), AppError> {
    clear_with(backend, SecretKind::ImageApiKey)
}

pub fn require_image_key_with(backend: &dyn SecretBackend) -> Result<String, AppError> {
    require_media_key_with(backend, SecretKind::ImageApiKey)
}

pub fn tts_key_status_with(backend: &dyn SecretBackend) -> Result<bool, AppError> {
    status_with(backend, SecretKind::TtsApiKey)
}

pub fn set_tts_key_with(backend: &dyn SecretBackend, raw: &str) -> Result<(), AppError> {
    set_media_key_with(backend, SecretKind::TtsApiKey, raw)
}

pub fn clear_tts_key_with(backend: &dyn SecretBackend) -> Result<(), AppError> {
    clear_with(backend, SecretKind::TtsApiKey)
}

pub fn require_tts_key_with(backend: &dyn SecretBackend) -> Result<String, AppError> {
    require_media_key_with(backend, SecretKind::TtsApiKey)
}

pub fn stt_key_status_with(backend: &dyn SecretBackend) -> Result<bool, AppError> {
    status_with(backend, SecretKind::SttApiKey)
}

pub fn set_stt_key_with(backend: &dyn SecretBackend, raw: &str) -> Result<(), AppError> {
    set_media_key_with(backend, SecretKind::SttApiKey, raw)
}

pub fn clear_stt_key_with(backend: &dyn SecretBackend) -> Result<(), AppError> {
    clear_with(backend, SecretKind::SttApiKey)
}

/// 转写 Key 缺失时依次沿用语音合成 Key、模型服务 Key；都缺失才报专用提示。
pub fn require_stt_key_with(backend: &dyn SecretBackend) -> Result<String, AppError> {
    if let Ok(key) = require_with(backend, SecretKind::SttApiKey) {
        return Ok(key);
    }
    for kind in [SecretKind::TtsApiKey, SecretKind::OmlxApiKey] {
        if let Ok(key) = require_with(backend, kind) {
            return Ok(key);
        }
    }
    require_with(backend, SecretKind::SttApiKey)
}

fn local_store() -> Result<LocalFileStore, AppError> {
    LocalFileStore::at_config_dir()
}

pub fn llm_key_status() -> Result<bool, AppError> {
    llm_key_status_with(&local_store()?)
}

pub fn set_llm_key(key: &str) -> Result<(), AppError> {
    set_llm_key_with(&local_store()?, key)
}

pub fn clear_llm_key() -> Result<(), AppError> {
    clear_llm_key_with(&local_store()?)
}

pub fn require_llm_key() -> Result<String, AppError> {
    require_llm_key_with(&local_store()?)
}

pub fn mineru_key_status() -> Result<bool, AppError> {
    mineru_key_status_with(&local_store()?)
}

pub fn set_mineru_key(key: &str) -> Result<(), AppError> {
    set_mineru_key_with(&local_store()?, key)
}

pub fn clear_mineru_key() -> Result<(), AppError> {
    clear_mineru_key_with(&local_store()?)
}

pub fn require_mineru_key() -> Result<String, AppError> {
    require_mineru_key_with(&local_store()?)
}

pub fn image_key_status() -> Result<bool, AppError> {
    image_key_status_with(&local_store()?)
}

pub fn set_image_key(key: &str) -> Result<(), AppError> {
    set_image_key_with(&local_store()?, key)
}

pub fn clear_image_key() -> Result<(), AppError> {
    clear_image_key_with(&local_store()?)
}

pub fn require_image_key() -> Result<String, AppError> {
    require_image_key_with(&local_store()?)
}

pub fn tts_key_status() -> Result<bool, AppError> {
    tts_key_status_with(&local_store()?)
}

pub fn set_tts_key(key: &str) -> Result<(), AppError> {
    set_tts_key_with(&local_store()?, key)
}

pub fn clear_tts_key() -> Result<(), AppError> {
    clear_tts_key_with(&local_store()?)
}

pub fn require_tts_key() -> Result<String, AppError> {
    require_tts_key_with(&local_store()?)
}

pub fn stt_key_status() -> Result<bool, AppError> {
    stt_key_status_with(&local_store()?)
}

pub fn set_stt_key(key: &str) -> Result<(), AppError> {
    set_stt_key_with(&local_store()?, key)
}

pub fn clear_stt_key() -> Result<(), AppError> {
    clear_stt_key_with(&local_store()?)
}

pub fn require_stt_key() -> Result<String, AppError> {
    require_stt_key_with(&local_store()?)
}

#[cfg(test)]
mod tests;
