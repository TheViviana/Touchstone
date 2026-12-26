use super::*;
use crate::config::AppConfig;
use std::ffi::OsString;
use tempfile::tempdir;

struct EnvGuard {
    _lock: std::sync::MutexGuard<'static, ()>,
    saved: Vec<(&'static str, Option<OsString>)>,
}

impl EnvGuard {
    fn new() -> Self {
        let lock = crate::TEST_CONFIG_ENV_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        Self {
            _lock: lock,
            saved: Vec::new(),
        }
    }

    fn set(&mut self, key: &'static str, value: Option<&Path>) {
        if !self.saved.iter().any(|(saved_key, _)| *saved_key == key) {
            self.saved.push((key, std::env::var_os(key)));
        }
        match value {
            Some(path) => std::env::set_var(key, path),
            None => std::env::remove_var(key),
        }
    }
}

impl Drop for EnvGuard {
    fn drop(&mut self) {
        for (key, value) in self.saved.drain(..) {
            match value {
                Some(saved) => std::env::set_var(key, saved),
                None => std::env::remove_var(key),
            }
        }
    }
}

#[test]
fn tail_lines_keeps_last_lines_and_handles_crlf() {
    assert!(tail_lines("", 10).is_empty());
    assert!(tail_lines("a\nb", 0).is_empty());
    assert_eq!(
        tail_lines("a\r\nb\r\nc", 2),
        vec!["b".to_string(), "c".to_string()]
    );
    assert_eq!(tail_lines("only", 5), vec!["only".to_string()]);
}

#[test]
fn redact_config_outputs_whitelist_and_key_status_only() {
    let mut env = EnvGuard::new();
    let config_dir = tempdir().unwrap();
    env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
    let config = AppConfig {
        workspace: "/tmp/demo".to_string(),
        rag_engine: "external".to_string(),
        llm_model: "demo-model".to_string(),
        rag_url: "http://127.0.0.1:8010/v1?key=secret-token#frag".to_string(),
        ..Default::default()
    };
    let value = redact_config(&config);
    assert_eq!(value["workspace"], "/tmp/demo");
    assert_eq!(value["rag_engine"], "external");
    assert_eq!(value["llm_model"], "demo-model");
    assert_eq!(value["rag_url"], "http://127.0.0.1:8010/v1");
    assert!(!value.to_string().contains("secret-token"));
    assert_eq!(value["keys"]["llm"], "unset");
    assert_eq!(value["keys"]["mineru"], "unset");
    let text = value.to_string();
    assert!(!text.contains("sk-"));
    assert!(!text.contains("apiKey"));
    assert!(super::single_line("line1\nline2", 20).contains(' '));
    let long = "x".repeat(30);
    assert!(super::single_line(&long, 10).ends_with('…'));
}

#[test]
fn export_bundle_writes_tail_db_index_config_and_jobs() {
    let mut env = EnvGuard::new();
    let log_dir = tempdir().unwrap();
    let config_dir = tempdir().unwrap();
    let root = tempdir().unwrap();
    env.set("TOUCHSTONE_LOG_DIR", Some(log_dir.path()));
    env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
    crate::workspace::ensure_layout(root.path()).unwrap();
    let _ = crate::db::migrate(root.path()).unwrap();
    crate::jobs::enqueue(root.path(), "import", r#"{"source":"a.md"}"#).unwrap();
    let lines: Vec<String> = (1..=250).map(|i| format!("line-{i:03}")).collect();
    fs::write(log_dir.path().join("touchstone.log"), lines.join("\n")).unwrap();

    let config = AppConfig::default();
    let path = export_bundle(root.path(), &config).unwrap();
    assert!(path.is_file());
    assert!(path
        .file_name()
        .unwrap()
        .to_string_lossy()
        .starts_with("diagnostics-"));
    let content = fs::read_to_string(path).unwrap();
    assert!(content.contains("# 砚 · 诊断包"));
    assert!(content.contains("schema_migrations"));
    assert!(content.contains("表 notes：0"));
    assert!(content.contains("chunks："));
    assert!(content.contains("\"keys\""));
    assert!(content.contains("最近任务"));
    assert!(content.contains("import"));
    assert!(content.contains("line-250"));
    assert!(!content.contains("line-001"));
}

#[test]
fn export_bundle_reports_write_failure() {
    let mut env = EnvGuard::new();
    let blocked = tempdir().unwrap();
    let file = blocked.path().join("not-a-dir");
    fs::write(&file, "x").unwrap();
    env.set("TOUCHSTONE_LOG_DIR", Some(&file));
    let root = tempdir().unwrap();
    let error = export_bundle(root.path(), &AppConfig::default()).unwrap_err();
    assert_eq!(error.code, "INTERNAL");
}

#[test]
fn render_logs_includes_latest_rotated_log_with_source_names() {
    let dir = tempdir().unwrap();
    fs::write(
        dir.path().join("touchstone_20260101-000000.log"),
        "rotated-old",
    )
    .unwrap();
    fs::write(
        dir.path().join("touchstone_20260102-000000.log"),
        "rotated-new",
    )
    .unwrap();
    fs::write(dir.path().join("touchstone.log"), "current-line").unwrap();

    let rendered = render_logs(dir.path());
    assert!(rendered.contains("[touchstone_20260102-000000.log] rotated-new"));
    assert!(rendered.contains("[touchstone.log] current-line"));
    assert!(!rendered.contains("rotated-old"));
    assert_eq!(
        render_logs(tempdir().unwrap().path()),
        "（日志文件不存在或为空）\n"
    );
}

#[test]
fn export_bundle_includes_latest_rotated_log() {
    let mut env = EnvGuard::new();
    let log_dir = tempdir().unwrap();
    let config_dir = tempdir().unwrap();
    let root = tempdir().unwrap();
    env.set("TOUCHSTONE_LOG_DIR", Some(log_dir.path()));
    env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
    fs::write(
        log_dir.path().join("touchstone_20260101-000000.log"),
        "rotated-history-line",
    )
    .unwrap();
    fs::write(log_dir.path().join("touchstone.log"), "current-log-line").unwrap();

    let path = export_bundle(root.path(), &AppConfig::default()).unwrap();
    let content = fs::read_to_string(path).unwrap();
    assert!(content.contains("[touchstone_20260101-000000.log] rotated-history-line"));
    assert!(content.contains("[touchstone.log] current-log-line"));
}

#[test]
fn render_logs_concatenates_rotated_and_current_then_keeps_last_200_lines() {
    let dir = tempdir().unwrap();
    let rotated: Vec<String> = (1..=150).map(|index| format!("r-{index:03}")).collect();
    let current: Vec<String> = (1..=150).map(|index| format!("c-{index:03}")).collect();
    fs::write(
        dir.path().join("touchstone_20260101-000000.log"),
        rotated.join("\n"),
    )
    .unwrap();
    fs::write(dir.path().join("touchstone.log"), current.join("\n")).unwrap();

    let rendered = render_logs(dir.path());
    let lines: Vec<&str> = rendered
        .lines()
        .filter(|line| line.contains("] "))
        .collect();
    assert_eq!(lines.len(), 200);
    assert!(rendered.contains("r-150"));
    assert!(rendered.contains("c-150"));
    assert!(!rendered.contains("r-001"));
}

#[test]
fn log_dir_defaults_to_platform_logs_directory() {
    let mut env = EnvGuard::new();
    env.set("TOUCHSTONE_LOG_DIR", None);
    let dir = log_dir().unwrap();
    assert!(
        dir.ends_with("Library/Logs/com.touchstone.app")
            || dir.ends_with("com.touchstone.app/logs")
    );
}

#[test]
fn crash_report_contains_context_and_payload() {
    let context = CrashContext {
        workspace: "/tmp/vault".to_string(),
        schema_version: "0001_init.sql".to_string(),
    };
    let report = render_crash_report(Some(&context), "boom", "src/lib.rs:1:2", "stack");
    assert!(report.contains("/tmp/vault"));
    assert!(report.contains("0001_init.sql"));
    assert!(report.contains("boom"));
    assert!(report.contains("src/lib.rs:1:2"));
    assert!(report.contains("stack"));
    let empty = render_crash_report(None, "boom", "未知", "");
    assert!(empty.contains("（未知）"));
}

#[test]
fn panic_message_handles_str_string_and_other_payloads() {
    let literal: &str = "literal";
    assert_eq!(panic_message(&literal), "literal");
    let owned = "owned".to_string();
    assert_eq!(panic_message(&owned), "owned");
    assert_eq!(panic_message(&42u32), "非字符串 panic");
}

#[test]
fn crash_log_writes_file_with_panic_details() {
    let mut env = EnvGuard::new();
    let log_dir = tempdir().unwrap();
    env.set("TOUCHSTONE_LOG_DIR", Some(log_dir.path()));
    set_context("/tmp/vault".to_string(), "0001_init.sql".to_string());
    let path = write_crash_log("panic!", "src/main.rs:9:9", "backtrace here").unwrap();
    assert!(path.is_file());
    assert!(path
        .file_name()
        .unwrap()
        .to_string_lossy()
        .starts_with("crash-"));
    let content = fs::read_to_string(path).unwrap();
    assert!(content.contains("panic!"));
    assert!(content.contains("src/main.rs:9:9"));
    assert!(content.contains("backtrace here"));
    assert!(content.contains("/tmp/vault"));
    assert!(content.contains("0001_init.sql"));
}

#[test]
fn panic_hook_installed_by_function_writes_crash_log() {
    let mut env = EnvGuard::new();
    let log_dir = tempdir().unwrap();
    env.set("TOUCHSTONE_LOG_DIR", Some(log_dir.path()));
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    install_panic_hook();
    let result = std::panic::catch_unwind(|| panic!("诊断钩子测试"));
    std::panic::set_hook(previous);
    assert!(result.is_err());
    let files: Vec<PathBuf> = fs::read_dir(log_dir.path())
        .unwrap()
        .filter_map(|entry| entry.ok().map(|item| item.path()))
        .filter(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().starts_with("crash-"))
                .unwrap_or(false)
        })
        .collect();
    assert!(!files.is_empty());
    let matched = files.iter().any(|path| {
        fs::read_to_string(path)
            .map(|content| content.contains("诊断钩子测试"))
            .unwrap_or(false)
    });
    assert!(matched, "崩溃日志未包含本次 panic 消息：{files:?}");
}

#[test]
fn strip_query_removes_query_and_fragment() {
    assert_eq!(strip_query("http://a/b?key=x#frag"), "http://a/b");
    assert_eq!(strip_query("http://a/b#frag"), "http://a/b");
    assert_eq!(strip_query("http://a/b"), "http://a/b");
}

#[test]
fn app_identifier_matches_tauri_config() {
    let raw = include_str!("../../tauri.conf.json");
    let parsed: serde_json::Value = serde_json::from_str(raw).unwrap();
    assert_eq!(parsed["identifier"].as_str(), Some(APP_IDENTIFIER));
}

#[test]
fn export_bundle_never_contains_secret_values() {
    const SENTINEL: &str = "SENTINEL-SECRET-9f3a17";
    let mut env = EnvGuard::new();
    let log_dir = tempdir().unwrap();
    let config_dir = tempdir().unwrap();
    let root = tempdir().unwrap();
    env.set("TOUCHSTONE_LOG_DIR", Some(log_dir.path()));
    env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
    crate::secret_store::set_llm_key(SENTINEL).unwrap();
    let config = AppConfig {
        llm_url: format!("http://127.0.0.1:8000/?api_key={SENTINEL}"),
        ..AppConfig::default()
    };
    let path = export_bundle(root.path(), &config).unwrap();
    let text = fs::read_to_string(path).unwrap();
    assert!(!text.contains(SENTINEL));
    assert!(!text.contains("9f3a17"));
    assert!(text.contains("\"llm\": \"set\""));
}

#[test]
fn export_bundle_recent_errors_include_error_codes_paths_and_section() {
    let mut env = EnvGuard::new();
    let root = tempdir().unwrap();
    let log_dir = tempdir().unwrap();
    let config_dir = tempdir().unwrap();
    env.set("TOUCHSTONE_LOG_DIR", Some(log_dir.path()));
    env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
    let cases = [
        ("FILE_NOT_FOUND", "library/missing.md"),
        ("FILE_READ_ONLY", "library/readonly.md"),
        ("FILE_ESCAPE", "library/../escape.md"),
        ("DISK_FULL", "library/full.md"),
        ("CONFIG_INVALID", "config/config.toml"),
    ];
    let log_content: String = cases
        .iter()
        .enumerate()
        .map(|(index, (code, path))| {
            format!("2026-12-26 10:0{index}:00.000 [ERROR] 读取失败 code={code} path={path}\n")
        })
        .collect();
    fs::write(log_dir.path().join("touchstone.log"), log_content).unwrap();

    let path = export_bundle(root.path(), &AppConfig::default()).unwrap();
    let text = fs::read_to_string(path).unwrap();
    assert!(text.contains("## 最近错误（最多 20 条）"));
    for (code, target) in cases {
        assert!(text.contains(code), "诊断包缺少错误码 {code}");
        assert!(text.contains(target), "诊断包缺少路径 {target}");
    }
}

#[test]
fn prune_dir_keeps_newest_entries_and_ignores_other_files() {
    let dir = tempdir().unwrap();
    for index in 0..25 {
        fs::write(
            dir.path()
                .join(format!("diagnostics-20260101-0000{index:02}.md")),
            "x",
        )
        .unwrap();
    }
    fs::write(dir.path().join("keep-me.txt"), "x").unwrap();
    prune_dir(dir.path(), "diagnostics-", ".md", 20);
    let mut names: Vec<String> = fs::read_dir(dir.path())
        .unwrap()
        .filter_map(Result::ok)
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .collect();
    names.sort();
    assert_eq!(names.len(), 21);
    assert!(names.contains(&"keep-me.txt".to_string()));
    assert!(!names.contains(&"diagnostics-20260101-000000.md".to_string()));
    assert!(names.contains(&"diagnostics-20260101-000024.md".to_string()));
    prune_dir(&dir.path().join("missing"), "diagnostics-", ".md", 20);
    prune_dir(dir.path(), "diagnostics-", ".md", 30);
}
