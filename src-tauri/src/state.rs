use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};
use std::time::SystemTime;

use crate::config::{self, AppConfig};
use crate::error::{AppError, ErrorCode};

/// 工作区句柄：启动解析一次，进程内只读（ADR 0058）。
pub struct Workspace {
    root: PathBuf,
}

impl Workspace {
    /// 保留 `TOUCHSTONE_WORKSPACE` 环境变量优先级（测试与预览壳依赖它）。
    pub fn open() -> Result<Self, AppError> {
        let raw = crate::workspace::resolve_root()?;
        crate::workspace::ensure_layout(&raw)?;
        let root = raw
            .canonicalize()
            .map_err(|error| AppError::io(ErrorCode::WorkspaceInvalid, &raw, error))?;
        Ok(Self { root })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
}

/// 配置文件的 mtime + size 快照，用于外部手改 `config.toml` 后的惰性重载。
type ConfigStamp = (SystemTime, u64);

fn file_stamp(path: &Path) -> Option<ConfigStamp> {
    let metadata = std::fs::metadata(path).ok()?;
    let modified = metadata.modified().ok()?;
    Some((modified, metadata.len()))
}

/// 唯一可变状态入口。命令通过 `State<'_, AppState>` 取用，不再有全局单例。
pub struct AppState {
    workspace: Workspace,
    config: RwLock<Arc<AppConfig>>,
    /// 仅生产启动路径设置；测试/预览壳为 None，表示不跟随磁盘。
    config_path: Option<PathBuf>,
    config_stamp: RwLock<Option<ConfigStamp>>,
    /// 外部改坏配置时只告警一次，配置文件再次合法并重载后复位。
    config_warned: AtomicBool,
    /// 本次启动是否隔离了损坏数据库并从 Markdown 重建（ADR 0074），供诊断页展示。
    recovery: RwLock<Option<crate::db::DbRecoveryInfo>>,
}

impl AppState {
    /// 生产启动路径：解析工作区 + 读配置 + 跑启动副作用（迁移、回收站、任务清理、临时目录）。
    pub fn init() -> Result<Self, AppError> {
        let workspace = Workspace::open()?;
        let root = workspace.root().to_path_buf();
        let (config, config_path) = config::load_or_create()?;
        let config_stamp = file_stamp(&config_path);

        // 以下顺序与 lib.rs 原 setup 完全一致，失败语义保持"记录但不拦启动"。
        let outcome = crate::db::migrate_with_recovery(&root)?;
        let migrations = outcome.versions;
        let recovery = outcome.recovery;
        crate::diagnostics::set_context(
            root.to_string_lossy().to_string(),
            migrations.last().cloned().unwrap_or_default(),
        );
        // 启动自动对账修复（ADR 0074）：Markdown 是唯一真相，先收敛派生行再判断是否一致。
        match crate::db::reconcile(&root) {
            Ok(report) => {
                if report.has_fixes() {
                    log::info!(
                        "启动自动对账 修复 inserted={} updated={} versions={} removed={}",
                        report.inserted,
                        report.updated,
                        report.versions_added,
                        report.removed
                    );
                }
                if report.skipped > 0 {
                    log::warn!("启动自动对账 跳过无效笔记 skipped={}", report.skipped);
                }
            }
            Err(error) => log::warn!("启动自动对账失败：{error}"),
        }
        match crate::integrity::check(&root) {
            Ok(report) => {
                if report.missing_files.is_empty()
                    && report.unindexed_files.is_empty()
                    && report.stale_chunks.is_empty()
                    && !report.truncated
                {
                    log::info!("启动对账 一致");
                } else {
                    log::warn!(
                        "启动对账 不一致 missing={} unindexed={} stale={}",
                        report.missing_files.len(),
                        report.unindexed_files.len(),
                        report.stale_chunks.len()
                    );
                }
            }
            Err(error) => log::warn!("启动对账失败：{error}"),
        }
        // 回收站只保留 30 天（ADR 0027）。清理失败只影响磁盘占用，不拦启动。
        if let Err(error) = crate::trash::prune(&root) {
            log::warn!("回收站清理跳过：{error}");
        }
        // 先回收上次崩溃遗留的 MinerU 进程组，再清理临时目录，避免删掉仍在写入的目录。
        if let Err(error) = crate::mineru::recover_orphan(&root) {
            log::warn!("MinerU 残留进程回收跳过：{error}");
        }
        // 任务记录与 jsonl 按天数与条数双上限清理（ADR 0009 修订）。
        if let Err(error) = crate::jobs::prune(
            &root,
            crate::jobs::RETENTION_DAYS,
            crate::jobs::MAX_RETAINED_JOBS,
        ) {
            log::warn!("任务记录清理跳过：{error}");
        }
        // 崩溃遗留的半写临时文件与配置目录临时文件在启动时清掉（C4）。
        let removed = crate::tmp_cleanup::cleanup_stale_temps(&root);
        log::info!("启动清理半写残留：removed={removed}");
        // 上次进程崩溃遗留的临时转换目录在启动时清掉；随后立即重建空 tmp，保证布局齐全。
        if let Err(error) = crate::workspace::prune_tmp(&root) {
            log::warn!("临时目录清理跳过：{error}");
        }
        if let Err(error) = std::fs::create_dir_all(root.join(".touchstone/tmp")) {
            log::warn!("临时目录重建跳过：{error}");
        }

        Ok(Self {
            workspace,
            config: RwLock::new(Arc::new(config)),
            config_path: Some(config_path),
            config_stamp: RwLock::new(config_stamp),
            config_warned: AtomicBool::new(false),
            recovery: RwLock::new(recovery),
        })
    }

    /// 测试与预览壳：只建句柄，不跑副作用。
    #[cfg(test)]
    pub fn for_test(root: PathBuf, config: AppConfig) -> Self {
        Self {
            workspace: Workspace { root },
            config: RwLock::new(Arc::new(config)),
            config_path: None,
            config_stamp: RwLock::new(None),
            config_warned: AtomicBool::new(false),
            recovery: RwLock::new(None),
        }
    }

    /// 本次启动的数据库损坏恢复告知；未发生损坏恢复时为 None。
    pub fn recovery_info(&self) -> Option<crate::db::DbRecoveryInfo> {
        self.recovery
            .read()
            .unwrap_or_else(|poison| poison.into_inner())
            .clone()
    }

    pub fn workspace(&self) -> &Workspace {
        &self.workspace
    }

    /// 读配置：先比对配置文件 mtime+size，外部改过才重载；clone 一个 Arc 就释放锁。
    pub fn config(&self) -> Arc<AppConfig> {
        if self.config_changed_on_disk() {
            match config::load_or_create() {
                Ok((fresh, _)) => self.set_config(fresh),
                Err(error) => {
                    self.warn_stale_once(&error);
                }
            }
        }
        self.config
            .read()
            .unwrap_or_else(|poison| poison.into_inner())
            .clone()
    }

    fn config_changed_on_disk(&self) -> bool {
        let Some(path) = self.config_path.as_deref() else {
            return false;
        };
        let stored = *self
            .config_stamp
            .read()
            .unwrap_or_else(|poison| poison.into_inner());
        file_stamp(path) != stored
    }

    /// 去抖告警：同一次坏配置只记一条 warn，返回本次是否真的输出。
    fn warn_stale_once(&self, error: &AppError) -> bool {
        if self.config_warned.swap(true, Ordering::Relaxed) {
            return false;
        }
        log::warn!("配置文件重载失败，继续使用上一份可用配置：{error}");
        true
    }

    pub fn set_config(&self, config: AppConfig) {
        *self
            .config
            .write()
            .unwrap_or_else(|poison| poison.into_inner()) = Arc::new(config);
        if let Some(path) = self.config_path.as_deref() {
            *self
                .config_stamp
                .write()
                .unwrap_or_else(|poison| poison.into_inner()) = file_stamp(path);
        }
        self.config_warned.store(false, Ordering::Relaxed);
    }

    pub fn reload_config(&self) -> Result<Arc<AppConfig>, AppError> {
        let (config, _) = config::load_or_create()?;
        self.set_config(config);
        Ok(self.config())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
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

        fn set(&mut self, key: &'static str, value: Option<&std::path::Path>) {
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
    fn for_test_exposes_root_and_swaps_config() {
        let root = tempdir().unwrap();
        let state = AppState::for_test(root.path().to_path_buf(), AppConfig::default());
        assert_eq!(state.workspace().root(), root.path());
        let mut next = (*state.config()).clone();
        next.llm_url = "http://127.0.0.1:9999".to_string();
        state.set_config(next);
        assert_eq!(state.config().llm_url, "http://127.0.0.1:9999");
    }

    #[test]
    fn open_prefers_env_workspace_and_creates_layout() {
        let mut env = EnvGuard::new();
        let root = tempdir().unwrap();
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        let workspace = Workspace::open().unwrap();
        assert_eq!(
            workspace.root(),
            root.path().canonicalize().unwrap().as_path()
        );
        assert!(root.path().join("library").is_dir());
    }

    #[test]
    fn open_falls_back_to_config_workspace_and_reload_reads_disk() {
        let mut env = EnvGuard::new();
        let config_dir = tempdir().unwrap();
        let root = tempdir().unwrap();
        std::fs::create_dir_all(config_dir.path()).unwrap();
        let defaults = AppConfig {
            workspace: root.path().to_string_lossy().to_string(),
            ..Default::default()
        };
        std::fs::write(
            config_dir.path().join("config.toml"),
            config::default_config_text(&defaults).unwrap(),
        )
        .unwrap();
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
        env.set("TOUCHSTONE_WORKSPACE", None);

        let workspace = Workspace::open().unwrap();
        assert_eq!(
            workspace.root(),
            root.path().canonicalize().unwrap().as_path()
        );

        let state = AppState::for_test(root.path().to_path_buf(), AppConfig::default());
        let reloaded = state.reload_config().unwrap();
        assert_eq!(reloaded.workspace, root.path().to_string_lossy());
        assert!(config_dir.path().join("config.toml").is_file());
    }

    fn init_with_config(root: &Path, config_dir: &Path, llm_model: &str) -> AppConfig {
        let defaults = AppConfig {
            workspace: root.to_string_lossy().to_string(),
            llm_model: llm_model.to_string(),
            ..Default::default()
        };
        std::fs::write(
            config_dir.join("config.toml"),
            config::default_config_text(&defaults).unwrap(),
        )
        .unwrap();
        defaults
    }

    #[test]
    fn config_reloads_when_file_changes_externally() {
        let mut env = EnvGuard::new();
        let root = tempdir().unwrap();
        let config_dir = tempdir().unwrap();
        let defaults = init_with_config(root.path(), config_dir.path(), "original-model");
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));

        let state = AppState::init().unwrap();
        assert_eq!(state.config().llm_model, "original-model");

        let updated = AppConfig {
            llm_model: "externally-edited-model".to_string(),
            ..defaults
        };
        std::fs::write(
            config_dir.path().join("config.toml"),
            config::default_config_text(&updated).unwrap(),
        )
        .unwrap();

        assert_eq!(state.config().llm_model, "externally-edited-model");
    }

    #[test]
    fn broken_config_keeps_last_good_snapshot_and_warns_once() {
        let mut env = EnvGuard::new();
        let root = tempdir().unwrap();
        let config_dir = tempdir().unwrap();
        let defaults = init_with_config(root.path(), config_dir.path(), "good-model");
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));

        let state = AppState::init().unwrap();
        assert_eq!(state.config().llm_model, "good-model");

        std::fs::write(config_dir.path().join("config.toml"), "llm_model = [").unwrap();
        assert_eq!(state.config().llm_model, "good-model");
        assert!(state.config_warned.load(Ordering::Relaxed));
        assert!(!state.warn_stale_once(&AppError::new(ErrorCode::ConfigInvalid, "bad config")));
        assert_eq!(state.config().llm_model, "good-model");

        let fixed = AppConfig {
            llm_model: "fixed-model".to_string(),
            ..defaults
        };
        std::fs::write(
            config_dir.path().join("config.toml"),
            config::default_config_text(&fixed).unwrap(),
        )
        .unwrap();
        assert_eq!(state.config().llm_model, "fixed-model");
        assert!(!state.config_warned.load(Ordering::Relaxed));
    }

    static LOG_LINES: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
    static LOG_INIT: std::sync::Once = std::sync::Once::new();

    struct CaptureLogger;

    impl log::Log for CaptureLogger {
        fn enabled(&self, _metadata: &log::Metadata<'_>) -> bool {
            true
        }
        fn log(&self, record: &log::Record<'_>) {
            if let Ok(mut lines) = LOG_LINES.lock() {
                lines.push(record.args().to_string());
            }
        }
        fn flush(&self) {}
    }

    fn install_log_capture() {
        LOG_INIT.call_once(|| {
            let _ = log::set_boxed_logger(Box::new(CaptureLogger));
            log::set_max_level(log::LevelFilter::Trace);
        });
    }

    fn captured_logs() -> Vec<String> {
        LOG_LINES
            .lock()
            .map(|lines| lines.clone())
            .unwrap_or_default()
    }

    #[test]
    fn startup_integrity_logs_consistent() {
        let mut env = EnvGuard::new();
        install_log_capture();
        let root = tempdir().unwrap();
        let config_dir = tempdir().unwrap();
        init_with_config(root.path(), config_dir.path(), "log-consistent");
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
        if let Ok(mut lines) = LOG_LINES.lock() {
            lines.clear();
        }

        let _state = AppState::init().unwrap();
        let logs = captured_logs();
        assert!(logs.iter().any(|line| line.contains("启动对账 一致")));
        assert!(!logs.iter().any(|line| line.contains("启动自动对账 修复")));
    }

    fn write_valid_note(root: &Path, id: &str) {
        std::fs::create_dir_all(root.join("library")).unwrap();
        let meta = serde_json::json!({
            "id": id,
            "title": format!("标题 {id}"),
            "status": "reviewed",
            "verdict": "open",
            "tags": [],
            "source": { "kind": "manual", "path": "", "sha256": "", "importedAt": "2026-12-24T10:00:00+08:00" },
            "cleaning": { "mode": "fidelity", "report": null, "coverage": null },
            "rag": { "docId": null, "publishedTitle": null, "publishedAt": null, "contentHash": null, "workspace": "rag2" },
            "createdAt": "2026-12-24T10:00:00+08:00",
            "updatedAt": "2026-12-24T10:00:00+08:00"
        });
        std::fs::write(
            root.join("library").join(format!("{id}.md")),
            format!("---\n{}\n---\n正文", serde_json::to_string(&meta).unwrap()),
        )
        .unwrap();
    }

    #[test]
    fn startup_reconcile_heals_external_library_edits_then_reports_consistent() {
        let mut env = EnvGuard::new();
        install_log_capture();
        let root = tempdir().unwrap();
        let config_dir = tempdir().unwrap();
        init_with_config(root.path(), config_dir.path(), "log-heal");
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
        write_valid_note(root.path(), "external-note");
        if let Ok(mut lines) = LOG_LINES.lock() {
            lines.clear();
        }

        let _state = AppState::init().unwrap();
        let logs = captured_logs();
        let fix_index = logs
            .iter()
            .position(|line| line.contains("启动自动对账 修复 inserted=1"))
            .expect("应记录自动修复计数");
        let consistent_index = logs
            .iter()
            .position(|line| line.contains("启动对账 一致"))
            .expect("修复后应判定一致");
        assert!(fix_index < consistent_index);
    }

    #[test]
    fn startup_quarantines_corrupt_database_and_exposes_recovery_notice() {
        let mut env = EnvGuard::new();
        install_log_capture();
        let root = tempdir().unwrap();
        let config_dir = tempdir().unwrap();
        init_with_config(root.path(), config_dir.path(), "log-corrupt");
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
        write_valid_note(root.path(), "rebuild-note");
        std::fs::create_dir_all(root.path().join(".touchstone")).unwrap();
        std::fs::write(
            root.path().join(".touchstone/state.db"),
            b"corrupt state database",
        )
        .unwrap();

        let state = AppState::init().unwrap();
        let notice = state.recovery_info().expect("启动后应可查询损坏恢复告知");
        assert!(notice.quarantined_file.starts_with("corrupt-"));
        assert_eq!(notice.rebuilt_notes, 1);
        assert_eq!(notice.rebuilt_versions, 1);
        assert!(root
            .path()
            .join(".touchstone/backups")
            .join(&notice.quarantined_file)
            .is_file());
        assert!(captured_logs()
            .iter()
            .any(|line| line.contains("数据库损坏，已隔离到")));
    }

    #[test]
    fn startup_integrity_logs_inconsistent_counts() {
        let mut env = EnvGuard::new();
        install_log_capture();
        let root = tempdir().unwrap();
        let config_dir = tempdir().unwrap();
        init_with_config(root.path(), config_dir.path(), "log-inconsistent");
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));
        std::fs::create_dir_all(root.path().join("library")).unwrap();
        crate::db::migrate(root.path()).unwrap();
        {
            let connection =
                crate::db::open_connection(root.path().join(".touchstone/state.db")).unwrap();
            connection
                .execute(
                    "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
                     VALUES ('gone', 'library/gone.md', 'Gone', 'draft', 'open', 'h', 'now')",
                    [],
                )
                .unwrap();
        }
        if let Ok(mut lines) = LOG_LINES.lock() {
            lines.clear();
        }

        let _state = AppState::init().unwrap();
        assert!(captured_logs()
            .iter()
            .any(|line| line.contains("启动对账 不一致 missing=1 unindexed=0 stale=0")));
    }

    #[test]
    fn init_runs_startup_side_effects() {
        let mut env = EnvGuard::new();
        let root = tempdir().unwrap();
        let config_dir = tempdir().unwrap();
        std::fs::create_dir_all(config_dir.path()).unwrap();
        let defaults = AppConfig {
            workspace: root.path().to_string_lossy().to_string(),
            ..Default::default()
        };
        std::fs::write(
            config_dir.path().join("config.toml"),
            config::default_config_text(&defaults).unwrap(),
        )
        .unwrap();
        env.set("TOUCHSTONE_WORKSPACE", Some(root.path()));
        env.set("TOUCHSTONE_CONFIG_DIR", Some(config_dir.path()));

        let state = AppState::init().unwrap();
        assert_eq!(
            state.workspace().root(),
            root.path().canonicalize().unwrap().as_path()
        );
        assert!(root.path().join(".touchstone/state.db").is_file());
        assert!(root.path().join("inbox/originals").is_dir());
    }
}
