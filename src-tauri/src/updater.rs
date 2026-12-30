//! 更新器与回滚的运行时胶水（T3 · D2/D4，ADR 0075）：
//! 应用数据目录解析、更新错误码映射、可测试的编排辅助与启动回滚守卫。
//! 具体 Tauri 命令在 `commands/updater.rs`，状态机与替换逻辑在 `rollback.rs`。

use crate::error::{AppError, ErrorCode};
use crate::rollback::{self, SnapshotOutcome, StartupAction, StartupReport};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub published_at: Option<String>,
    pub current_version: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub downloaded: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub percent: Option<f64>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RollbackResult {
    pub rolled_back: bool,
    pub version: String,
}

/// 从插件 `Update` 提取的纯数据，便于映射逻辑单测。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpdateMeta {
    pub version: String,
    pub body: Option<String>,
    pub date_unix: Option<i64>,
    pub current_version: String,
}

/// `<appData>` 优先读 `TOUCHSTONE_APP_DATA_DIR`（探针/测试隔离），否则用 Tauri 应用数据目录。
pub fn app_data_dir_from<F>(
    override_value: Option<String>,
    fallback: F,
) -> Result<PathBuf, AppError>
where
    F: FnOnce() -> Result<PathBuf, String>,
{
    if let Some(dir) = override_value.filter(|value| !value.trim().is_empty()) {
        return Ok(PathBuf::from(dir.trim()));
    }
    fallback().map_err(|error| {
        AppError::new(
            ErrorCode::Internal,
            format!("Failed to locate app data directory: {error}"),
        )
    })
}

pub fn app_data_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, AppError> {
    app_data_dir_from(std::env::var("TOUCHSTONE_APP_DATA_DIR").ok(), || {
        app.path().app_data_dir().map_err(|error| error.to_string())
    })
}

pub fn current_app_bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    rollback::find_app_bundle_from_exe(&exe)
}

pub fn now_rfc3339() -> String {
    chrono::Utc::now().to_rfc3339()
}

/// 下载进度：total 未知时 percent 为 None；进度上限 100%。
pub fn progress_payload(downloaded: u64, total: Option<u64>) -> (u64, Option<u64>, Option<f64>) {
    let percent = total
        .filter(|value| *value > 0)
        .map(|value| (downloaded as f64 / value as f64 * 100.0).min(100.0));
    (downloaded, total, percent)
}

/// 下载进度累计器（保留首次/最近一次 content-length）。
#[derive(Debug, Default)]
pub struct ProgressTracker {
    downloaded: u64,
    total: Option<u64>,
}

impl ProgressTracker {
    pub fn record(&mut self, chunk_len: usize, content_length: Option<u64>) -> UpdateProgress {
        self.downloaded = self.downloaded.saturating_add(chunk_len as u64);
        if content_length.is_some() {
            self.total = content_length;
        }
        let (downloaded, total, percent) = progress_payload(self.downloaded, self.total);
        UpdateProgress {
            downloaded,
            total,
            percent,
        }
    }
}

/// 下载进度回调：把累计进度通过 IPC Channel 发给前端。
pub fn progress_callback(
    channel: tauri::ipc::Channel<UpdateProgress>,
) -> impl FnMut(usize, Option<u64>) + Send + 'static {
    let mut tracker = ProgressTracker::default();
    move |chunk_len, content_length| {
        let _ = channel.send(tracker.record(chunk_len, content_length));
    }
}

/// 检查更新编排：把插件查询结果映射为 DTO（查询/错误路径可单测）。
pub async fn updater_check_with<F, Fut>(
    query: F,
    current_version: &str,
) -> Result<UpdateCheckResult, AppError>
where
    F: FnOnce() -> Fut,
    Fut: std::future::Future<Output = Result<Option<UpdateMeta>, tauri_plugin_updater::Error>>,
{
    let update = query().await.map_err(map_updater_error)?;
    Ok(check_result_from(update, current_version))
}

pub fn check_result_from(meta: Option<UpdateMeta>, current_version: &str) -> UpdateCheckResult {
    match meta {
        Some(meta) => UpdateCheckResult {
            available: true,
            version: Some(meta.version),
            notes: meta.body,
            published_at: meta
                .date_unix
                .and_then(|stamp| chrono::DateTime::from_timestamp(stamp, 0))
                .map(|date| date.to_rfc3339()),
            current_version: meta.current_version,
        },
        None => UpdateCheckResult {
            available: false,
            version: None,
            notes: None,
            published_at: None,
            current_version: current_version.to_string(),
        },
    }
}

/// 更新前保留当前 `.app`；当前不是 `.app` 时跳过并给出原因。
pub fn prepare_update_snapshot(
    data_dir: &Path,
    version: &str,
    current_app: Option<&Path>,
) -> Result<SnapshotOutcome, AppError> {
    match current_app {
        Some(path) => rollback::snapshot_current_app(data_dir, version, path),
        None => Ok(SnapshotOutcome::SkippedNotBundle(
            "Not running from a .app bundle; skipping previous-version snapshot".to_string(),
        )),
    }
}

pub fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

/// 下载安装前的准备：解析应用数据目录并保留当前 `.app`（阻塞复制放到 blocking 线程）。
pub async fn prepare_update_environment<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> Result<(PathBuf, SnapshotOutcome), AppError> {
    let data_dir = app_data_dir(app)?;
    let snapshot_app = current_app_bundle();
    let snapshot_input = data_dir.clone();
    let snapshot = tauri::async_runtime::spawn_blocking(move || {
        prepare_update_snapshot(
            &snapshot_input,
            env!("CARGO_PKG_VERSION"),
            snapshot_app.as_deref(),
        )
    })
    .await
    .map_err(join_error)??;
    Ok((data_dir, snapshot))
}

/// 远端无可用更新时的统一错误。
pub fn latest_version_error() -> AppError {
    AppError::new(ErrorCode::StateInvalid, "Already on the latest version")
}

pub fn snapshot_outcome_report(outcome: &SnapshotOutcome) -> String {
    match outcome {
        SnapshotOutcome::Saved(_) => "Saved previous app bundle for rollback".to_string(),
        SnapshotOutcome::SkippedSameVersion(_) => {
            "Previous app bundle backup already exists; skipping copy".to_string()
        }
        SnapshotOutcome::SkippedNotBundle(reason) => {
            format!("Skipped previous app bundle snapshot: {reason}")
        }
    }
}

/// 新版本写入磁盘后清除旧回滚提示，等待下次启动验证新版本是否就绪。
pub fn clear_rolled_back_notice(data_dir: &Path) -> Result<(), AppError> {
    let Some(mut state) = rollback::read_launch_state(data_dir) else {
        return Ok(());
    };
    if state.rolled_back_to.is_none() {
        return Ok(());
    }
    state.rolled_back_to = None;
    rollback::write_launch_state(data_dir, &state)
}

pub fn mark_ready_now(data_dir: &Path, version: &str, now: &str) -> Result<(), AppError> {
    let previous = rollback::read_launch_state(data_dir);
    let state = rollback::mark_ready_state(previous, version, now);
    rollback::write_launch_state(data_dir, &state)
}

/// 手动回滚结果封装：当前不是 `.app` 或缺备份时返回可读错误。
pub fn manual_rollback_for(
    data_dir: &Path,
    current_app: Option<&Path>,
    now: &str,
) -> Result<RollbackResult, AppError> {
    let current = current_app.ok_or_else(|| {
        AppError::new(
            ErrorCode::StateInvalid,
            "Not running from a .app bundle; cannot roll back manually",
        )
    })?;
    let version = rollback::manual_rollback(data_dir, current, now, |_| Ok(()))?;
    Ok(RollbackResult {
        rolled_back: true,
        version,
    })
}

/// 启动守卫的日志文案（纯函数，便于覆盖三种启动结果）。
pub fn startup_report_message(report: &StartupReport) -> Option<String> {
    match &report.action {
        StartupAction::None => {
            if report.attempts > 0 {
                Some(format!(
                    "Startup not ready yet: attempts={}/{}",
                    report.attempts,
                    rollback::MAX_FAILED_LAUNCHES
                ))
            } else {
                None
            }
        }
        StartupAction::RolledBack { version } => Some(format!(
            "Startup failed {} consecutive times; rolled back to {} and restarted the previous version",
            report.attempts, version
        )),
        StartupAction::RollbackFailed { reason } => {
            Some(format!(
                "Automatic rollback did not complete; falling back to in-app manual rollback: {reason}"
            ))
        }
    }
}

/// 更新器错误映射到既有错误码（不新增错误码，ADR 0075）。
pub fn map_updater_error(error: tauri_plugin_updater::Error) -> AppError {
    use tauri_plugin_updater::Error as UpdaterError;
    match error {
        UpdaterError::Reqwest(_) | UpdaterError::Network(_) | UpdaterError::ReleaseNotFound => {
            AppError::new(
                ErrorCode::HttpTransport,
                format!("Update check failed: cannot reach update service ({error})"),
            )
            .retryable()
        }
        UpdaterError::Minisign(_)
        | UpdaterError::Base64(_)
        | UpdaterError::SignatureUtf8(_)
        | UpdaterError::SignedVersionMismatch { .. }
        | UpdaterError::MissingSignedVersion => AppError::new(
            ErrorCode::InvalidInput,
            format!("Update signature verification failed ({error})"),
        ),
        UpdaterError::Io(_) => AppError::new(
            ErrorCode::Internal,
            format!("Failed to write update: {error}"),
        )
        .retryable(),
        other => AppError::new(ErrorCode::Internal, format!("Update failed: {other}")),
    }
}

fn open_app_bundle(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut cmd = std::process::Command::new("open");
        cmd.arg(path);
        cmd
    };
    #[cfg(not(target_os = "macos"))]
    let mut command = std::process::Command::new(path);
    command
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

/// 启动早期调用：推进 launch-state 并在连续 3 次启动未就绪时替换回上一版 `.app` 并重启。
pub fn startup_guard<R: tauri::Runtime>(app: &AppHandle<R>) {
    let Ok(data_dir) = app_data_dir(app) else {
        log::warn!("无法定位应用数据目录，跳过启动回滚检查");
        return;
    };
    let current_app = current_app_bundle();
    let report = rollback::startup_prepare(
        &data_dir,
        env!("CARGO_PKG_VERSION"),
        &now_rfc3339(),
        current_app.as_deref(),
        open_app_bundle,
    );
    if let Some(message) = startup_report_message(&report) {
        log::warn!("{message}");
        if matches!(report.action, StartupAction::RolledBack { .. }) {
            std::process::exit(0);
        }
    }
}

#[cfg(test)]
pub(crate) static UPDATER_ENV_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(test)]
mod tests;
