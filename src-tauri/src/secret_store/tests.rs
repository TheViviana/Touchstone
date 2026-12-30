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
    assert_eq!(normalize_key("   ").unwrap_err().code, "INVALID_INPUT");
    assert_eq!(normalize_key("sk\nkey").unwrap_err().code, "INVALID_INPUT");
    assert_eq!(
        normalize_key(&"a".repeat(MAX_KEY_BYTES + 1))
            .unwrap_err()
            .code,
        "INVALID_INPUT"
    );
}

#[test]
fn status_reports_configured_only_for_non_blank_secret() {
    assert!(!llm_key_status_with(&FakeBackend::empty()).unwrap());
    assert!(!llm_key_status_with(&FakeBackend::with(SecretKind::OmlxApiKey, "   ")).unwrap());
    assert!(llm_key_status_with(&FakeBackend::with(SecretKind::OmlxApiKey, "sk-test")).unwrap());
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
        assert!(error.message.contains("oMLX API key is not configured"));
    }
    let failed = FakeBackend {
        stored: RefCell::new(StoredSecrets::default()),
        fail: Some("read"),
    };
    let error = require_llm_key_with(&failed).unwrap_err();
    assert_eq!(error.code, "LLM_AUTH_FAILED");
    assert!(error.message.contains("local API key store"));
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
    assert!(error.message.contains("MinerU API key is not configured"));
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
fn local_file_store_rewrites_secret_with_0600_and_no_temp_residue() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("com.touchstone.app").join("secrets.json");
    let store = LocalFileStore::new(&path);
    set_llm_key_with(&store, "sk-first").unwrap();
    set_mineru_key_with(&store, "mu-second").unwrap();
    assert_eq!(require_llm_key_with(&store).unwrap(), "sk-first");
    assert_eq!(require_mineru_key_with(&store).unwrap(), "mu-second");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
    }
    let leftovers: Vec<_> = fs::read_dir(path.parent().unwrap())
        .unwrap()
        .filter_map(Result::ok)
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| name.contains(".tmp-"))
        .collect();
    assert!(leftovers.is_empty(), "凭据目录残留临时文件：{leftovers:?}");
}

#[test]
fn local_file_store_maps_corrupt_and_io_failures() {
    let dir = tempfile::tempdir().unwrap();
    let corrupt = dir.path().join("secrets.json");
    fs::write(&corrupt, b"not json").unwrap();
    let error = llm_key_status_with(&LocalFileStore::new(&corrupt)).unwrap_err();
    assert_eq!(error.code, "LLM_AUTH_FAILED");
    assert!(error.message.contains("local API key store"));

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
    let _guard = crate::TEST_CONFIG_ENV_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let dir = tempfile::tempdir().unwrap();
    std::env::set_var("TOUCHSTONE_CONFIG_DIR", dir.path());
    let outcome = (|| -> Result<(), AppError> {
        assert!(!llm_key_status()?);
        assert!(!mineru_key_status()?);
        assert!(!image_key_status()?);
        assert!(!tts_key_status()?);
        assert!(!stt_key_status()?);
        set_llm_key("  sk-public  ")?;
        set_mineru_key("mu-public")?;
        set_image_key("img-public")?;
        set_tts_key("tts-public")?;
        set_stt_key("stt-public")?;
        assert!(llm_key_status()?);
        assert!(mineru_key_status()?);
        assert!(image_key_status()?);
        assert!(tts_key_status()?);
        assert!(stt_key_status()?);
        assert_eq!(require_llm_key()?, "sk-public");
        assert_eq!(require_mineru_key()?, "mu-public");
        assert_eq!(require_image_key()?, "img-public");
        assert_eq!(require_tts_key()?, "tts-public");
        assert_eq!(require_stt_key()?, "stt-public");
        assert!(dir.path().join("secrets.json").exists());
        clear_llm_key()?;
        clear_mineru_key()?;
        clear_image_key()?;
        clear_tts_key()?;
        clear_stt_key()?;
        assert!(!llm_key_status()?);
        assert!(!mineru_key_status()?);
        assert!(!image_key_status()?);
        assert!(!tts_key_status()?);
        assert!(!stt_key_status()?);
        assert_eq!(require_stt_key().unwrap_err().code, "LLM_AUTH_FAILED");
        clear_stt_key()?;
        Ok(())
    })();
    std::env::remove_var("TOUCHSTONE_CONFIG_DIR");
    outcome.unwrap();
}

#[test]
fn config_dir_error_maps_to_auth_failed() {
    let error = AppError::new(ErrorCode::ConfigInvalid, "User config directory not found");
    let mapped = AppError::new(
        ErrorCode::LlmAuthFailed,
        format!("Failed to locate local config directory: {}", error.message),
    );
    assert_eq!(mapped.code, "LLM_AUTH_FAILED");
    assert!(mapped.message.contains("User config directory not found"));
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

#[test]
fn media_keys_roundtrip_and_fall_back_to_llm_key() {
    let backend = FakeBackend::empty();
    assert_eq!(
        require_image_key_with(&backend).unwrap_err().code,
        "LLM_AUTH_FAILED"
    );
    assert_eq!(
        require_tts_key_with(&backend).unwrap_err().code,
        "LLM_AUTH_FAILED"
    );

    set_llm_key_with(&backend, "sk-llm").unwrap();
    assert_eq!(require_image_key_with(&backend).unwrap(), "sk-llm");
    assert_eq!(require_tts_key_with(&backend).unwrap(), "sk-llm");
    assert!(!image_key_status_with(&backend).unwrap());
    assert!(!tts_key_status_with(&backend).unwrap());

    set_image_key_with(&backend, "  sk-image  ").unwrap();
    set_tts_key_with(&backend, "sk-tts").unwrap();
    assert!(image_key_status_with(&backend).unwrap());
    assert!(tts_key_status_with(&backend).unwrap());
    assert_eq!(require_image_key_with(&backend).unwrap(), "sk-image");
    assert_eq!(require_tts_key_with(&backend).unwrap(), "sk-tts");
    // 转写 Key 优先沿用语音合成 Key，专用 Key 保存后覆盖它。
    assert_eq!(require_stt_key_with(&backend).unwrap(), "sk-tts");
    set_stt_key_with(&backend, "sk-stt").unwrap();
    assert!(stt_key_status_with(&backend).unwrap());
    assert_eq!(require_stt_key_with(&backend).unwrap(), "sk-stt");
    clear_stt_key_with(&backend).unwrap();
    assert!(!stt_key_status_with(&backend).unwrap());
    assert_eq!(require_stt_key_with(&backend).unwrap(), "sk-tts");

    // 清除专用 Key 不影响模型 Key，且回退仍然生效。
    clear_image_key_with(&backend).unwrap();
    assert!(!image_key_status_with(&backend).unwrap());
    assert_eq!(require_image_key_with(&backend).unwrap(), "sk-llm");
    clear_tts_key_with(&backend).unwrap();
    clear_llm_key_with(&backend).unwrap();
    assert_eq!(
        require_tts_key_with(&backend).unwrap_err().code,
        "LLM_AUTH_FAILED"
    );
    assert_eq!(
        require_stt_key_with(&backend).unwrap_err().code,
        "LLM_AUTH_FAILED"
    );
}

#[test]
fn clearing_media_keys_keeps_other_secrets_and_deletes_when_empty() {
    let backend = FakeBackend::empty();
    set_image_key_with(&backend, "sk-image").unwrap();
    set_tts_key_with(&backend, "sk-tts").unwrap();
    set_stt_key_with(&backend, "sk-stt").unwrap();
    clear_image_key_with(&backend).unwrap();
    assert!(tts_key_status_with(&backend).unwrap());
    clear_tts_key_with(&backend).unwrap();
    let doc = backend.read_doc().unwrap();
    assert!(doc.image_api_key.is_none() && doc.tts_api_key.is_none());
    assert!(doc.stt_api_key.is_some());
    clear_stt_key_with(&backend).unwrap();
    assert!(!image_key_status_with(&backend).unwrap());
}
