use crate::error::AppError;

/// 系统钥匙串条目（ADR 0030）：只存 oMLX 的一条 API Key，不读写其他条目。
#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]
pub const KEYCHAIN_SERVICE: &str = "com.touchstone.app";
#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]
pub const OMLX_ACCOUNT: &str = "omlx-api-key";
const MAX_KEY_BYTES: usize = 4096;
const MISSING_KEY: &str = "尚未配置 oMLX API Key，请先在左下角「设置」中保存";

/// 钥匙串读写的最小后端；默认实现走系统钥匙串，测试用内存假后端。
pub trait SecretBackend {
    fn read(&self) -> Result<Option<String>, String>;
    fn write(&self, secret: &str) -> Result<(), String>;
    fn delete(&self) -> Result<(), String>;
}

trait KeyringEntry {
    fn get_password(&self) -> Result<String, keyring::Error>;
    fn set_password(&self, password: &str) -> Result<(), keyring::Error>;
    fn delete_credential(&self) -> Result<(), keyring::Error>;
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
impl KeyringEntry for keyring::Entry {
    fn get_password(&self) -> Result<String, keyring::Error> {
        keyring::Entry::get_password(self)
    }

    fn set_password(&self, password: &str) -> Result<(), keyring::Error> {
        keyring::Entry::set_password(self, password)
    }

    fn delete_credential(&self) -> Result<(), keyring::Error> {
        keyring::Entry::delete_credential(self)
    }
}

/// 系统钥匙串后端。`open` 允许在无桌面钥匙串的 CI 里注入内存条目，生产路径仍走平台条目。
pub struct SystemKeychain {
    open: Box<dyn Fn() -> Result<Box<dyn KeyringEntry>, String>>,
}

impl SystemKeychain {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    fn platform() -> Self {
        Self {
            open: Box::new(|| {
                keyring::Entry::new(KEYCHAIN_SERVICE, OMLX_ACCOUNT)
                    .map(|entry| Box::new(entry) as Box<dyn KeyringEntry>)
                    .map_err(|error| error.to_string())
            }),
        }
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    fn platform() -> Self {
        Self {
            open: Box::new(|| Err("当前平台不支持系统钥匙串".to_string())),
        }
    }
}

impl SecretBackend for SystemKeychain {
    fn read(&self) -> Result<Option<String>, String> {
        let entry = (self.open)()?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    fn write(&self, secret: &str) -> Result<(), String> {
        let entry = (self.open)()?;
        entry
            .set_password(secret)
            .map_err(|error| error.to_string())
    }

    fn delete(&self) -> Result<(), String> {
        let entry = (self.open)()?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    }
}

fn keychain_error(action: &str, detail: String) -> AppError {
    AppError::new(
        "LLM_AUTH_FAILED",
        format!("无法访问系统钥匙串（{action}）：{detail}"),
    )
}

/// 保存前统一校验：去首尾空白，拒绝空串、控制字符与超长值（ADR 0030）。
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

pub fn llm_key_status_with(backend: &dyn SecretBackend) -> Result<bool, AppError> {
    let secret = backend
        .read()
        .map_err(|detail| keychain_error("读取", detail))?;
    Ok(secret.is_some_and(|value| !value.trim().is_empty()))
}

pub fn set_llm_key_with(backend: &dyn SecretBackend, raw: &str) -> Result<(), AppError> {
    let key = normalize_key(raw)?;
    backend
        .write(&key)
        .map_err(|detail| keychain_error("写入", detail))
}

pub fn clear_llm_key_with(backend: &dyn SecretBackend) -> Result<(), AppError> {
    backend
        .delete()
        .map_err(|detail| keychain_error("删除", detail))
}

/// LLM 请求前的唯一入口：缺 Key 直接拒绝，不发空鉴权请求；Key 只留在 Rust 侧。
pub fn require_llm_key_with(backend: &dyn SecretBackend) -> Result<String, AppError> {
    let secret = backend
        .read()
        .map_err(|detail| keychain_error("读取", detail))?;
    match secret {
        Some(raw) if !raw.trim().is_empty() => Ok(raw.trim().to_string()),
        _ => Err(AppError::new("LLM_AUTH_FAILED", MISSING_KEY)),
    }
}

pub fn llm_key_status() -> Result<bool, AppError> {
    llm_key_status_with(&SystemKeychain::platform())
}

pub fn set_llm_key(key: &str) -> Result<(), AppError> {
    set_llm_key_with(&SystemKeychain::platform(), key)
}

pub fn clear_llm_key() -> Result<(), AppError> {
    clear_llm_key_with(&SystemKeychain::platform())
}

pub fn require_llm_key() -> Result<String, AppError> {
    require_llm_key_with(&SystemKeychain::platform())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct FakeBackend {
        stored: RefCell<Option<String>>,
        fail: Option<&'static str>,
    }

    impl FakeBackend {
        fn empty() -> Self {
            Self {
                stored: RefCell::new(None),
                fail: None,
            }
        }

        fn with(value: &str) -> Self {
            Self {
                stored: RefCell::new(Some(value.to_string())),
                fail: None,
            }
        }

        fn failing(operation: &'static str) -> Self {
            Self {
                stored: RefCell::new(None),
                fail: Some(operation),
            }
        }
    }

    impl SecretBackend for FakeBackend {
        fn read(&self) -> Result<Option<String>, String> {
            if self.fail == Some("read") {
                return Err("denied".to_string());
            }
            Ok(self.stored.borrow().clone())
        }

        fn write(&self, secret: &str) -> Result<(), String> {
            if self.fail == Some("write") {
                return Err("denied".to_string());
            }
            *self.stored.borrow_mut() = Some(secret.to_string());
            Ok(())
        }

        fn delete(&self) -> Result<(), String> {
            if self.fail == Some("delete") {
                return Err("denied".to_string());
            }
            *self.stored.borrow_mut() = None;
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
        assert!(!llm_key_status_with(&FakeBackend::with("   ")).unwrap());
        assert!(llm_key_status_with(&FakeBackend::with("sk-test")).unwrap());
    }

    #[test]
    fn save_trims_then_clear_is_idempotent() {
        let backend = FakeBackend::empty();
        set_llm_key_with(&backend, "  sk-saved  ").unwrap();
        assert_eq!(backend.stored.borrow().as_deref(), Some("sk-saved"));
        assert!(llm_key_status_with(&backend).unwrap());

        clear_llm_key_with(&backend).unwrap();
        assert!(!llm_key_status_with(&backend).unwrap());
        clear_llm_key_with(&backend).unwrap();
    }

    #[test]
    fn require_returns_key_or_missing_error() {
        assert_eq!(
            require_llm_key_with(&FakeBackend::with("  sk-live ")).unwrap(),
            "sk-live"
        );
        for backend in [FakeBackend::empty(), FakeBackend::with("  ")] {
            let error = require_llm_key_with(&backend).unwrap_err();
            assert_eq!(error.code, "LLM_AUTH_FAILED");
            assert!(error.message.contains("尚未配置 oMLX API Key"));
        }
    }

    struct FakeEntry {
        stored: std::rc::Rc<RefCell<Option<String>>>,
        fail: Option<&'static str>,
    }

    impl FakeEntry {
        fn empty() -> Self {
            Self {
                stored: std::rc::Rc::new(RefCell::new(None)),
                fail: None,
            }
        }

        fn failing(operation: &'static str) -> Self {
            Self {
                stored: std::rc::Rc::new(RefCell::new(None)),
                fail: Some(operation),
            }
        }
    }

    impl KeyringEntry for FakeEntry {
        fn get_password(&self) -> Result<String, keyring::Error> {
            if self.fail == Some("read") {
                return Err(keyring::Error::BadStoreFormat("denied".into()));
            }
            self.stored.borrow().clone().ok_or(keyring::Error::NoEntry)
        }

        fn set_password(&self, password: &str) -> Result<(), keyring::Error> {
            if self.fail == Some("write") {
                return Err(keyring::Error::BadStoreFormat("denied".into()));
            }
            *self.stored.borrow_mut() = Some(password.to_string());
            Ok(())
        }

        fn delete_credential(&self) -> Result<(), keyring::Error> {
            if self.fail == Some("delete") {
                return Err(keyring::Error::BadStoreFormat("denied".into()));
            }
            let existed = self.stored.borrow_mut().take().is_some();
            if existed {
                Ok(())
            } else {
                Err(keyring::Error::NoEntry)
            }
        }
    }

    #[test]
    fn system_keychain_wraps_platform_entry() {
        let shared = FakeEntry::empty();
        let shared_stored = std::rc::Rc::clone(&shared.stored);
        let backend = SystemKeychain {
            open: Box::new(move || {
                Ok(Box::new(FakeEntry {
                    stored: std::rc::Rc::clone(&shared_stored),
                    fail: None,
                }) as Box<dyn KeyringEntry>)
            }),
        };
        assert!(!llm_key_status_with(&backend).unwrap());
        set_llm_key_with(&backend, "  sk-mock  ").unwrap();
        assert!(llm_key_status_with(&backend).unwrap());
        assert_eq!(require_llm_key_with(&backend).unwrap(), "sk-mock");
        clear_llm_key_with(&backend).unwrap();
        assert!(!llm_key_status_with(&backend).unwrap());
        // 重复删除不存在条目仍视为成功。
        clear_llm_key_with(&backend).unwrap();

        let read_fail = SystemKeychain {
            open: Box::new(|| Ok(Box::new(FakeEntry::failing("read")) as Box<dyn KeyringEntry>)),
        };
        assert_eq!(
            llm_key_status_with(&read_fail).unwrap_err().code,
            "LLM_AUTH_FAILED"
        );
        let write_fail = SystemKeychain {
            open: Box::new(|| Ok(Box::new(FakeEntry::failing("write")) as Box<dyn KeyringEntry>)),
        };
        assert_eq!(
            set_llm_key_with(&write_fail, "sk").unwrap_err().code,
            "LLM_AUTH_FAILED"
        );
        let delete_fail = SystemKeychain {
            open: Box::new(|| Ok(Box::new(FakeEntry::failing("delete")) as Box<dyn KeyringEntry>)),
        };
        assert_eq!(
            clear_llm_key_with(&delete_fail).unwrap_err().code,
            "LLM_AUTH_FAILED"
        );
        let open_fail = SystemKeychain {
            open: Box::new(|| Err("no store".into())),
        };
        assert_eq!(
            llm_key_status_with(&open_fail).unwrap_err().code,
            "LLM_AUTH_FAILED"
        );
    }

    #[test]
    fn platform_wrappers_route_through_system_backend() {
        if keyring::Entry::store_status().is_ok() {
            // 平台钥匙串可用时先触发默认存储初始化，再换成内存 mock，避免读写真实钥匙串。
            let _ = keyring::Entry::new(KEYCHAIN_SERVICE, OMLX_ACCOUNT);
            keyring_core::set_default_store(keyring_core::mock::Store::new().unwrap());
            assert!(!llm_key_status().unwrap());
            set_llm_key("  sk-platform  ").unwrap();
            assert!(llm_key_status().unwrap());
            assert_eq!(require_llm_key().unwrap(), "sk-platform");
            clear_llm_key().unwrap();
            assert!(!llm_key_status().unwrap());
            clear_llm_key().unwrap();
        } else {
            // 无平台钥匙串的 Linux CI：公开包装统一映射为 LLM_AUTH_FAILED，不 panic。
            assert_eq!(llm_key_status().unwrap_err().code, "LLM_AUTH_FAILED");
            assert_eq!(set_llm_key("sk").unwrap_err().code, "LLM_AUTH_FAILED");
            assert_eq!(clear_llm_key().unwrap_err().code, "LLM_AUTH_FAILED");
            assert_eq!(require_llm_key().unwrap_err().code, "LLM_AUTH_FAILED");
        }
    }

    #[test]
    fn backend_failures_map_to_auth_failed() {
        assert_eq!(
            llm_key_status_with(&FakeBackend::failing("read"))
                .unwrap_err()
                .code,
            "LLM_AUTH_FAILED"
        );
        assert_eq!(
            set_llm_key_with(&FakeBackend::failing("write"), "sk")
                .unwrap_err()
                .code,
            "LLM_AUTH_FAILED"
        );
        assert_eq!(
            clear_llm_key_with(&FakeBackend::failing("delete"))
                .unwrap_err()
                .code,
            "LLM_AUTH_FAILED"
        );
    }
}
