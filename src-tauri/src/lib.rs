#![cfg_attr(not(test), deny(clippy::unwrap_used, clippy::expect_used))]

mod atomic_file;
mod commands;
mod config;
mod config_save;
mod db;
mod diagnostics;
mod error;
mod fs_ops;
mod http_egress;
mod integrity;
#[cfg(test)]
mod ipc_bindings;
mod job_guard;
mod jobs;
mod mineru;
mod ocr;
mod publish_lock;
mod rag_index;
mod rollback;
mod secret_store;
mod state;
mod tmp_cleanup;
mod trash;
mod updater;
mod workspace;

pub use error::AppError;
use error::ErrorCode;
use std::path::PathBuf;
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

#[cfg(test)]
pub(crate) static TEST_CONFIG_ENV_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Debug, Clone, PartialEq, Eq)]
enum LogFileTarget {
    Folder { path: PathBuf, file_name: String },
    Platform { file_name: String },
}

/// 正常使用写系统日志目录；探针/测试通过 `TOUCHSTONE_LOG_DIR` 把日志隔离到临时目录。
fn log_file_target(override_dir: Option<String>) -> LogFileTarget {
    let file_name = "touchstone".to_string();
    match override_dir.filter(|value| !value.trim().is_empty()) {
        Some(path) => LogFileTarget::Folder {
            path: PathBuf::from(path),
            file_name,
        },
        None => LogFileTarget::Platform { file_name },
    }
}

fn build_log_targets() -> Vec<Target> {
    let mut targets = vec![
        match log_file_target(std::env::var("TOUCHSTONE_LOG_DIR").ok()) {
            LogFileTarget::Folder { path, file_name } => Target::new(TargetKind::Folder {
                path,
                file_name: Some(file_name),
            }),
            LogFileTarget::Platform { file_name } => Target::new(TargetKind::LogDir {
                file_name: Some(file_name),
            }),
        },
    ];
    // 开发与 CI 要能在终端看到日志；打包后只留文件，避免泄漏到系统控制台。
    if cfg!(debug_assertions) {
        targets.push(Target::new(TargetKind::Stdout));
    }
    targets
}

const STARTUP_DIALOG_TITLE: &str = "Touchstone cannot open the workspace";

/// 只有数据库迁移/前向兼容拒绝才弹窗阻断；工作区/配置等其它启动错误保持无弹窗退出。
pub(crate) fn should_show_startup_dialog(error: &AppError) -> bool {
    error.code == ErrorCode::DbMigrationFailed
}

/// 启动失败弹窗正文（纯函数，测试不依赖真实 GUI）。
pub(crate) fn startup_error_dialog_body(error: &AppError) -> String {
    format!(
        "{}\n\nPlease upgrade the app, or back up and rebuild from Markdown (do not delete workspace files if it cannot be opened).",
        error.message
    )
}

/// 进程启动失败：记录错误后以非 0 退出，不触发 panic 与崩溃日志（ADR 0060 修订）。
pub fn run() {
    diagnostics::install_panic_hook();
    let outcome = tauri::Builder::default()
        // 单实例必须位于所有插件之前：第二个进程聚焦已有窗口后立即退出（ADR 0062）。
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .clear_targets()
                .targets(build_log_targets())
                .level(log::LevelFilter::Info)
                .max_file_size(5 * 1024 * 1024)
                .rotation_strategy(RotationStrategy::KeepOne)
                .build(),
        )
        // 更新器与进程重启插件位于日志之后（ADR 0075）：日志始终最先初始化。
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(http_egress::EgressState::default())
        .setup(|app| {
            let state = match state::AppState::init() {
                Ok(state) => state,
                Err(error) => {
                    // setup 返回 Err 会让 Tauri 内部 panic 并触发崩溃日志；启动失败改为明确记录后退出。
                    log::error!("启动初始化失败：{error}");
                    if should_show_startup_dialog(&error) {
                        app.dialog()
                            .message(startup_error_dialog_body(&error))
                            .kind(MessageDialogKind::Error)
                            .title(STARTUP_DIALOG_TITLE)
                            .blocking_show();
                    }
                    std::process::exit(1);
                }
            };
            log::info!(
                "砚启动 v{} 工作区 {}",
                env!("CARGO_PKG_VERSION"),
                state.workspace().root().display()
            );
            app.manage(state);
            updater::startup_guard(app.handle());
            commands::rag::maybe_perf_index_load(&app.state::<state::AppState>());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_info,
            commands::app::config_load,
            commands::app::config_save,
            commands::app::open_external_url,
            commands::app::workspace_resolve,
            commands::fs::fs_read_text,
            commands::fs::fs_read_bytes,
            commands::fs::fs_write_atomic,
            commands::fs::fs_write_bytes,
            commands::fs::fs_list,
            commands::fs::fs_ensure_dir,
            commands::fs::fs_stat,
            commands::fs::fs_move_file,
            commands::fs::fs_move_to_trash,
            commands::fs::hash_file,
            commands::fs::publish_lock_acquire,
            commands::fs::publish_lock_release,
            commands::imports::import_store_original,
            commands::ocr::ocr_image,
            commands::jobs::job_enqueue,
            commands::jobs::job_finish,
            commands::jobs::job_status,
            commands::jobs::job_list,
            commands::jobs::job_clear,
            commands::jobs::run_job,
            commands::db::db_migrate,
            commands::db::db_stats,
            commands::db::db_rebuild_from_markdown,
            commands::db::db_list_backups,
            commands::db::db_restore_backup,
            commands::db::db_recovery_status,
            commands::diagnostics::diagnostics_export,
            commands::trash::trash_list,
            commands::trash::trash_restore,
            commands::trash::trash_clear,
            commands::maintenance::integrity_check,
            commands::mineru::mineru_probe,
            commands::mineru::mineru_run,
            commands::mineru::mineru_cleanup,
            commands::mineru::mineru_extract,
            commands::http::rag_http,
            commands::http::rag_ask_stream,
            commands::http::llm_http,
            commands::http::llm_models,
            commands::http::llm_chat_stream,
            commands::http::translate_http,
            commands::http::http_cancel,
            commands::rag::rag_index_commit,
            commands::rag::rag_index_status,
            commands::rag::rag_index_reload,
            commands::rag::rag_index_search,
            commands::rag::llm_embed,
            commands::rag::llm_rerank,
            commands::secrets::llm_key_status,
            commands::secrets::llm_key_set,
            commands::secrets::llm_key_clear,
            commands::secrets::mineru_key_status,
            commands::secrets::mineru_key_set,
            commands::secrets::mineru_key_clear,
            commands::secrets::image_key_status,
            commands::secrets::image_key_set,
            commands::secrets::image_key_clear,
            commands::secrets::tts_key_status,
            commands::secrets::tts_key_set,
            commands::secrets::tts_key_clear,
            commands::secrets::stt_key_status,
            commands::secrets::stt_key_set,
            commands::secrets::stt_key_clear,
            commands::media::image_models,
            commands::media::image_generate,
            commands::media::image_fetch,
            commands::media::tts_models,
            commands::media::tts_speech,
            commands::media::stt_models,
            commands::media::stt_transcribe,
            commands::updater::updater_check,
            commands::updater::updater_download_install,
            commands::updater::updater_relaunch,
            commands::updater::updater_mark_ready,
            commands::updater::updater_rollback_info,
            commands::updater::updater_rollback,
        ])
        .run(tauri::generate_context!());
    if let Err(error) = &outcome {
        log::error!("砚启动失败：{error}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod log_target_tests {
    use super::*;

    struct Restore(Option<std::ffi::OsString>);

    impl Drop for Restore {
        fn drop(&mut self) {
            match self.0.take() {
                Some(previous) => std::env::set_var("TOUCHSTONE_LOG_DIR", previous),
                None => std::env::remove_var("TOUCHSTONE_LOG_DIR"),
            }
        }
    }

    fn with_log_dir<T>(value: Option<&str>, run: impl FnOnce() -> T) -> T {
        let _lock = crate::TEST_CONFIG_ENV_LOCK
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let _restore = Restore(std::env::var_os("TOUCHSTONE_LOG_DIR"));
        match value {
            Some(path) => std::env::set_var("TOUCHSTONE_LOG_DIR", path),
            None => std::env::remove_var("TOUCHSTONE_LOG_DIR"),
        }
        run()
    }

    #[test]
    fn log_file_target_defaults_to_platform_log_dir() {
        assert_eq!(
            log_file_target(None),
            LogFileTarget::Platform {
                file_name: "touchstone".to_string()
            }
        );
    }

    #[test]
    fn log_file_target_uses_override_folder() {
        assert_eq!(
            log_file_target(Some("/tmp/probe-logs".to_string())),
            LogFileTarget::Folder {
                path: std::path::PathBuf::from("/tmp/probe-logs"),
                file_name: "touchstone".to_string(),
            }
        );
    }

    #[test]
    fn blank_override_is_treated_as_unset() {
        with_log_dir(Some("   "), || {
            assert_eq!(
                log_file_target(std::env::var("TOUCHSTONE_LOG_DIR").ok()),
                LogFileTarget::Platform {
                    file_name: "touchstone".to_string()
                }
            );
        });
    }

    #[test]
    fn build_log_targets_keeps_stdout_in_debug_builds() {
        let targets = with_log_dir(Some("/tmp/probe-targets"), build_log_targets);
        // release 构建只有文件目标；debug 额外加 Stdout。
        let expected = if cfg!(debug_assertions) { 2 } else { 1 };
        assert_eq!(targets.len(), expected);
    }

    #[test]
    fn build_log_targets_without_override_uses_platform_default() {
        let targets = with_log_dir(None, build_log_targets);
        let expected = if cfg!(debug_assertions) { 2 } else { 1 };
        assert_eq!(targets.len(), expected);
    }

    #[test]
    fn build_log_targets_with_blank_override_falls_back_to_platform() {
        let targets = with_log_dir(Some("   "), build_log_targets);
        let expected = if cfg!(debug_assertions) { 2 } else { 1 };
        assert_eq!(targets.len(), expected);
    }

    #[test]
    fn blank_override_is_rejected_without_env_lookup() {
        assert_eq!(
            log_file_target(Some("  \t ".to_string())),
            LogFileTarget::Platform {
                file_name: "touchstone".to_string()
            }
        );
    }

    #[test]
    fn startup_dialog_uses_english_title_and_body_with_message() {
        let error = AppError::new(
            ErrorCode::DbMigrationFailed,
            "Database schema is newer than this app",
        );
        assert!(should_show_startup_dialog(&error));
        assert_eq!(STARTUP_DIALOG_TITLE, "Touchstone cannot open the workspace");
        let body = startup_error_dialog_body(&error);
        assert!(body.contains("Database schema is newer than this app"));
        assert!(body.contains("Please upgrade the app"));
        assert!(body.contains("rebuild from Markdown"));
        assert!(body.contains("do not delete workspace files"));
        let other = AppError::new(ErrorCode::WorkspaceInvalid, "Workspace directory missing");
        assert!(!should_show_startup_dialog(&other));
    }

    #[test]
    fn restore_puts_previous_log_dir_back() {
        let _lock = crate::TEST_CONFIG_ENV_LOCK
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let saved = std::env::var_os("TOUCHSTONE_LOG_DIR");
        std::env::remove_var("TOUCHSTONE_LOG_DIR");
        drop(Restore(Some(std::ffi::OsString::from(
            "/tmp/restore-check",
        ))));
        assert_eq!(
            std::env::var("TOUCHSTONE_LOG_DIR").unwrap(),
            "/tmp/restore-check"
        );
        match saved {
            Some(previous) => std::env::set_var("TOUCHSTONE_LOG_DIR", previous),
            None => std::env::remove_var("TOUCHSTONE_LOG_DIR"),
        }
    }
}
