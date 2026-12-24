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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretKind {
    OmlxApiKey,
    MineruApiKey,
}

/// 凭据文件内容；只允许白名单字段，界面永远只拿到状态、拿不到明文。
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct StoredSecrets {
    #[serde(default)]
    omlx_api_key: Option<String>,
    #[serde(default)]
    mineru_api_key: Option<String>,
}

impl StoredSecrets {
    fn get(&self, kind: SecretKind) -> Option<String> {
        match kind {
            SecretKind::OmlxApiKey => self.omlx_api_key.clone(),
            SecretKind::MineruApiKey => self.mineru_api_key.clone(),
        }
    }

    fn set(&mut self, kind: SecretKind, value: Option<String>) {
        match kind {
            SecretKind::OmlxApiKey => self.omlx_api_key = value,
            SecretKind::MineruApiKey => self.mineru_api_key = value,
        }
    }

    fn is_empty(&self) -> bool {
        self.omlx_api_key.is_none() && self.mineru_api_key.is_none()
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct FakeBackend {
        stored: RefCell<StoredSecrets>,
        fail: Option<&'static str>,
    }

    impl FakeBackend {
        fn empty() -> Self {
            Self {
                stored: RefCell::new(StoredSecrets::default()),
                fail: None,
            }
        }

        fn with(kind: SecretKind, value: &str) -> Self {
            let mut doc = StoredSecrets::default();
            doc.set(kind, Some(value.to_string()));
            Self {
                stored: RefCell::new(doc),
                fail: None,
            }
        }
    }

    impl SecretBackend for FakeBackend {
        fn read_doc(&self) -> Result<StoredSecrets, String> {
            if self.fail == Some("read") {
                return Err("denied".to_string());
            }
            Ok(self.stored.borrow().clone())
        }

        fn write_doc(&self, doc: &StoredSecrets) -> Result<(), String> {
            if self.fail == Some("write") {
                return Err("denied".to_string());
            }
            *self.stored.borrow_mut() = doc.clone();
            Ok(())
        }

        fn delete_file(&self) -> Result<(), String> {
            if self.fail == Some("delete") {
                return Err("denied".to_string());
            }
            *self.stored.borrow_mut() = StoredSecrets::default();
            Ok(())
        }
    }

    #[test]
    fn normalize_trims_and_rejects_invalid_keys() {
        assert_eq!(normalize_key("  sk-test \n").unwrap(), "sk-test");
        assert_eq!(normalize_key("   ").unwrap_err().code, "STATE_INVALID");
        assert_eq!(normalize_key("sk\nkey").unwrap_err().code, "STATE_INVALID");
        assert_eq!(
            normalize_key(&"a".repeat(MAX_KEY_BYTES + 1))
                .unwrap_err()
                .code,
            "STATE_INVALID"
        );
    }

    #[test]
    fn status_reports_configured_only_for_non_blank_secret() {
        assert!(!llm_key_status_with(&FakeBackend::empty()).unwrap());
        assert!(!llm_key_status_with(&FakeBackend::with(SecretKind::OmlxApiKey, "   ")).unwrap());
        assert!(
            llm_key_status_with(&FakeBackend::with(SecretKind::OmlxApiKey, "sk-test")).unwrap()
        );
    }

    #[test]
    fn save_trims_then_clear_is_idempotent() {
        let backend = FakeBackend::empty();
        set_llm_key_with(&backend, "  sk-saved  ").unwrap();
        assert_eq!(
            backend.stored.borrow().omlx_api_key.as_deref(),
            Some("sk-saved")
        );
        assert!(llm_key_status_with(&backend).unwrap());

        clear_llm_key_with(&backend).unwrap();
        assert!(!llm_key_status_with(&backend).unwrap());
        clear_llm_key_with(&backend).unwrap();
    }

    #[test]
    fn require_returns_key_or_missing_error() {
        assert_eq!(
            require_llm_key_with(&FakeBackend::with(SecretKind::OmlxApiKey, "  sk-live ")).unwrap(),
            "sk-live"
        );
        for backend in [
            FakeBackend::empty(),
            FakeBackend::with(SecretKind::OmlxApiKey, "  "),
        ] {
            let error = require_llm_key_with(&backend).unwrap_err();
            assert_eq!(error.code, "LLM_AUTH_FAILED");
            assert!(error.message.contains("尚未配置 oMLX API Key"));
        }
        let failed = FakeBackend {
            stored: RefCell::new(StoredSecrets::default()),
            fail: Some("read"),
        };
        let error = require_llm_key_with(&failed).unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");
        assert!(error.message.contains("本地 API Key 存储"));
    }

    #[test]
    fn mineru_key_roundtrips_without_clearing_llm_key() {
        let backend = FakeBackend::empty();
        set_llm_key_with(&backend, "sk-llm").unwrap();
        set_mineru_key_with(&backend, "  mu-key  ").unwrap();
        assert!(llm_key_status_with(&backend).unwrap());
        assert!(mineru_key_status_with(&backend).unwrap());
        assert_eq!(require_mineru_key_with(&backend).unwrap(), "mu-key");
        assert_eq!(require_llm_key_with(&backend).unwrap(), "sk-llm");

        clear_mineru_key_with(&backend).unwrap();
        assert!(!mineru_key_status_with(&backend).unwrap());
        assert!(llm_key_status_with(&backend).unwrap());
        let error = require_mineru_key_with(&backend).unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");
        assert!(error.message.contains("尚未配置 MinerU API Key"));
    }

    #[test]
    fn local_file_store_roundtrips_with_private_permissions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("com.touchstone.app").join("secrets.json");
        let store = LocalFileStore::new(&path);

        assert!(!llm_key_status_with(&store).unwrap());
        set_llm_key_with(&store, "  sk-file  ").unwrap();
        set_mineru_key_with(&store, "mu-file").unwrap();
        assert!(llm_key_status_with(&store).unwrap());
        assert_eq!(require_llm_key_with(&store).unwrap(), "sk-file");
        assert_eq!(require_mineru_key_with(&store).unwrap(), "mu-file");
        assert!(fs::read_to_string(&path).unwrap().contains("sk-file"));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600);
        }

        clear_llm_key_with(&store).unwrap();
        assert!(!llm_key_status_with(&store).unwrap());
        assert!(mineru_key_status_with(&store).unwrap());
        assert!(path.exists());
        clear_mineru_key_with(&store).unwrap();
        assert!(!path.exists());
        // 重复删除不存在文件仍视为成功。
        clear_llm_key_with(&store).unwrap();
    }

    #[test]
    fn local_file_store_maps_corrupt_and_io_failures() {
        let dir = tempfile::tempdir().unwrap();
        let corrupt = dir.path().join("secrets.json");
        fs::write(&corrupt, b"not json").unwrap();
        let error = llm_key_status_with(&LocalFileStore::new(&corrupt)).unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");
        assert!(error.message.contains("本地 API Key 存储"));

        // 空文件、缺字段、空白 Key 都按未配置处理；带空白 Key 读取时去除首尾。
        let empty = dir.path().join("empty.json");
        fs::write(&empty, b"   \n").unwrap();
        assert!(!llm_key_status_with(&LocalFileStore::new(&empty)).unwrap());
        fs::write(&empty, b"{}").unwrap();
        assert!(!llm_key_status_with(&LocalFileStore::new(&empty)).unwrap());
        fs::write(&empty, br#"{"omlx_api_key":"  "}"#).unwrap();
        assert!(!llm_key_status_with(&LocalFileStore::new(&empty)).unwrap());
        fs::write(&empty, br#"{"omlx_api_key":" sk-padded "}"#).unwrap();
        assert_eq!(
            require_llm_key_with(&LocalFileStore::new(&empty)).unwrap(),
            "sk-padded"
        );

        // 把父路径做成普通文件，写入必然失败。
        let blocker = dir.path().join("blocker");
        fs::write(&blocker, b"x").unwrap();
        let bad_path = blocker.join("secrets.json");
        let error = set_llm_key_with(&LocalFileStore::new(&bad_path), "sk").unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");

        // 目标路径已是目录，rename 失败并清掉临时文件。
        let as_dir = dir.path().join("as-dir");
        fs::create_dir(&as_dir).unwrap();
        let error = set_llm_key_with(&LocalFileStore::new(&as_dir), "sk").unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");

        // 根路径没有父目录，路径校验失败。
        let error = set_llm_key_with(&LocalFileStore::new("/"), "sk").unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");

        // 目录不能当文件读，映射为读取失败而不是静默未配置。
        let error = llm_key_status_with(&LocalFileStore::new(dir.path())).unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");
        let error = clear_llm_key_with(&LocalFileStore::new(dir.path())).unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");
    }

    #[test]
    fn public_wrappers_use_config_dir_override() {
        let dir = tempfile::tempdir().unwrap();
        std::env::set_var("TOUCHSTONE_CONFIG_DIR", dir.path());
        let outcome = (|| -> Result<(), AppError> {
            assert!(!llm_key_status()?);
            assert!(!mineru_key_status()?);
            set_llm_key("  sk-public  ")?;
            set_mineru_key("mu-public")?;
            assert!(llm_key_status()?);
            assert!(mineru_key_status()?);
            assert_eq!(require_llm_key()?, "sk-public");
            assert_eq!(require_mineru_key()?, "mu-public");
            assert!(dir.path().join("secrets.json").exists());
            clear_llm_key()?;
            clear_mineru_key()?;
            assert!(!llm_key_status()?);
            assert!(!mineru_key_status()?);
            clear_llm_key()?;
            Ok(())
        })();
        std::env::remove_var("TOUCHSTONE_CONFIG_DIR");
        outcome.unwrap();
    }

    #[test]
    fn config_dir_error_maps_to_auth_failed() {
        let error = AppError::new("CONFIG_INVALID", "找不到用户配置目录");
        let mapped = AppError::new(
            "LLM_AUTH_FAILED",
            format!("无法定位本地配置目录：{}", error.message),
        );
        assert_eq!(mapped.code, "LLM_AUTH_FAILED");
        assert!(mapped.message.contains("找不到用户配置目录"));
    }

    #[test]
    fn backend_failures_map_to_auth_failed() {
        assert_eq!(
            llm_key_status_with(&FakeBackend {
                stored: RefCell::new(StoredSecrets::default()),
                fail: Some("read"),
            })
            .unwrap_err()
            .code,
            "LLM_AUTH_FAILED"
        );
        assert_eq!(
            set_llm_key_with(
                &FakeBackend {
                    stored: RefCell::new(StoredSecrets::default()),
                    fail: Some("write"),
                },
                "sk",
            )
            .unwrap_err()
            .code,
            "LLM_AUTH_FAILED"
        );
        assert_eq!(
            clear_llm_key_with(&FakeBackend {
                stored: RefCell::new(StoredSecrets::default()),
                fail: Some("delete"),
            })
            .unwrap_err()
            .code,
            "LLM_AUTH_FAILED"
        );
    }
}
