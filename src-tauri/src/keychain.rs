use crate::error::AppError;

/// 系统钥匙串条目（ADR 0030）：只存 oMLX 的一条 API Key，不读写其他条目。
pub const KEYCHAIN_SERVICE: &str = "com.touchstone.app";
pub const OMLX_ACCOUNT: &str = "omlx-api-key";
const MAX_KEY_BYTES: usize = 4096;
const MISSING_KEY: &str = "尚未配置 oMLX API Key，请先在左下角「设置」中保存";

/// 钥匙串读写的最小后端；默认实现走系统钥匙串，测试用内存假后端。
pub trait SecretBackend {
    fn read(&self) -> Result<Option<String>, String>;
    fn write(&self, secret: &str) -> Result<(), String>;
    fn delete(&self) -> Result<(), String>;
}

pub struct SystemKeychain;

impl SecretBackend for SystemKeychain {
    fn read(&self) -> Result<Option<String>, String> {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, OMLX_ACCOUNT)
            .map_err(|error| error.to_string())?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    fn write(&self, secret: &str) -> Result<(), String> {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, OMLX_ACCOUNT)
            .map_err(|error| error.to_string())?;
        entry
            .set_password(secret)
            .map_err(|error| error.to_string())
    }

    fn delete(&self) -> Result<(), String> {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, OMLX_ACCOUNT)
            .map_err(|error| error.to_string())?;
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
    llm_key_status_with(&SystemKeychain)
}

pub fn set_llm_key(key: &str) -> Result<(), AppError> {
    set_llm_key_with(&SystemKeychain, key)
}

pub fn clear_llm_key() -> Result<(), AppError> {
    clear_llm_key_with(&SystemKeychain)
}

pub fn require_llm_key() -> Result<String, AppError> {
    require_llm_key_with(&SystemKeychain)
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

    #[test]
    fn system_keychain_wraps_platform_entry() {
        // Linux 无 Secret Service 的 CI 无法初始化平台后端；系统包装冒烟仅在可用平台执行，
        // 读写统一映射由上方 FakeBackend 用例稳定覆盖。
        if keyring::Entry::store_status().is_err() {
            return;
        }
        // 触发 keyring v1 的默认存储初始化后换成内存 mock，避免测试读写真实系统钥匙串。
        let _ = keyring::Entry::new(KEYCHAIN_SERVICE, OMLX_ACCOUNT);
        keyring_core::set_default_store(keyring_core::mock::Store::new().unwrap());

        assert!(!llm_key_status().unwrap());
        set_llm_key("  sk-mock  ").unwrap();
        assert!(llm_key_status().unwrap());
        assert_eq!(require_llm_key().unwrap(), "sk-mock");
        clear_llm_key().unwrap();
        assert!(!llm_key_status().unwrap());
        // 重复删除不存在条目仍视为成功。
        clear_llm_key().unwrap();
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
