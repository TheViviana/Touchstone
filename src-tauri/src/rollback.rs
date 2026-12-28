//! 上一版应用包保留与启动失败回滚（T3 · D4，ADR 0075）。
//!
//! 状态文件位于 `<appData>/launch-state.json`，上一版 `.app` 位于 `<appData>/rollback/Touchstone-<版本>.app`。
//! 纯逻辑（状态机、目录复制、替换）不依赖 Tauri 运行时，单元测试用临时目录模拟 `.app` 结构。

use crate::error::{AppError, ErrorCode};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

pub const MAX_FAILED_LAUNCHES: u32 = 3;
pub const ROLLBACK_DIR_NAME: &str = "rollback";
pub const LAUNCH_STATE_FILE: &str = "launch-state.json";

fn default_schema_version() -> u32 {
    1
}

/// 启动状态：`last_good_version` 与当前版本一致表示上次启动成功（mark_ready 写过）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LaunchState {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub last_good_version: Option<String>,
    #[serde(default)]
    pub attempts: u32,
    #[serde(default)]
    pub rolled_back_to: Option<String>,
    #[serde(default)]
    pub rollback_failure: Option<String>,
    #[serde(default)]
    pub updated_at: String,
}

impl LaunchState {
    fn fresh(current_version: &str, now: &str) -> Self {
        Self {
            schema_version: default_schema_version(),
            version: current_version.to_string(),
            last_good_version: None,
            attempts: 0,
            rolled_back_to: None,
            rollback_failure: None,
            updated_at: now.to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartupOutcome {
    pub state: LaunchState,
    pub attempts: u32,
    pub should_rollback: bool,
    pub first_run: bool,
}

/// 启动早期状态推进：首次启动落初始状态；上次未写好 last-good（或版本不同）则尝试次数 +1，
/// 连续 3 次未成功触发回滚。版本匹配时清零。纯函数，可单测。
pub fn record_startup(
    previous: Option<LaunchState>,
    current_version: &str,
    now: &str,
) -> StartupOutcome {
    let Some(mut state) = previous else {
        return StartupOutcome {
            state: LaunchState::fresh(current_version, now),
            attempts: 0,
            should_rollback: false,
            first_run: true,
        };
    };
    let last_good = state.last_good_version.as_deref() == Some(current_version);
    if last_good {
        state.attempts = 0;
    } else {
        state.attempts = state.attempts.saturating_add(1);
    }
    state.schema_version = default_schema_version();
    state.version = current_version.to_string();
    state.updated_at = now.to_string();
    state.rollback_failure = None;
    StartupOutcome {
        attempts: state.attempts,
        should_rollback: !last_good && state.attempts >= MAX_FAILED_LAUNCHES,
        first_run: false,
        state,
    }
}

/// 首屏就绪：写入 last-good 并清零尝试计数（保留已回滚提示供界面展示）。
pub fn mark_ready_state(
    previous: Option<LaunchState>,
    current_version: &str,
    now: &str,
) -> LaunchState {
    let mut state = previous.unwrap_or_else(|| LaunchState::fresh(current_version, now));
    state.schema_version = default_schema_version();
    state.version = current_version.to_string();
    state.last_good_version = Some(current_version.to_string());
    state.attempts = 0;
    state.updated_at = now.to_string();
    state
}

pub fn launch_state_path(data_dir: &Path) -> PathBuf {
    data_dir.join(LAUNCH_STATE_FILE)
}

pub fn read_launch_state(data_dir: &Path) -> Option<LaunchState> {
    let raw = fs::read_to_string(launch_state_path(data_dir)).ok()?;
    match serde_json::from_str::<LaunchState>(&raw) {
        Ok(state) => Some(state),
        Err(error) => {
            log::warn!("启动状态文件损坏，按首次启动处理：{error}");
            None
        }
    }
}

fn ensure_secure_dir(dir: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0o700))?;
    }
    Ok(())
}

pub fn write_launch_state(data_dir: &Path, state: &LaunchState) -> Result<(), AppError> {
    ensure_secure_dir(data_dir).map_err(|error| {
        AppError::new(
            ErrorCode::Internal,
            format!("无法创建应用数据目录：{error}"),
        )
    })?;
    let path = launch_state_path(data_dir);
    let tmp = path.with_extension("json.tmp");
    let body = serde_json::to_string_pretty(state).map_err(|error| {
        AppError::new(ErrorCode::Internal, format!("序列化启动状态失败：{error}"))
    })?;
    fs::write(&tmp, format!("{body}\n")).map_err(|error| {
        AppError::new(ErrorCode::Internal, format!("写入启动状态失败：{error}"))
    })?;
    fs::rename(&tmp, &path).map_err(|error| {
        AppError::new(ErrorCode::Internal, format!("替换启动状态失败：{error}"))
    })?;
    Ok(())
}

/// 从 `Touchstone-<版本>.app` 解析备份版本号。
pub fn parse_backup_version(name: &str) -> Option<String> {
    let rest = name.strip_prefix("Touchstone-")?.strip_suffix(".app")?;
    let version = rest.trim();
    if version.is_empty()
        || !version
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '.' || ch == '-')
    {
        return None;
    }
    Some(version.to_string())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackupApp {
    pub version: String,
    pub path: PathBuf,
}

pub fn rollback_candidate(data_dir: &Path) -> Option<BackupApp> {
    let dir = data_dir.join(ROLLBACK_DIR_NAME);
    let entries = fs::read_dir(&dir).ok()?;
    let mut found: Vec<(SystemTime, BackupApp)> = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        let Some(version) = parse_backup_version(name) else {
            continue;
        };
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() || !meta.is_dir() {
            continue;
        }
        let modified = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
        found.push((modified, BackupApp { version, path }));
    }
    found.sort_by_key(|item| std::cmp::Reverse(item.0));
    found.into_iter().next().map(|(_, backup)| backup)
}

/// 从可执行文件路径向上找到 `.app` 包根目录。
pub fn find_app_bundle_from_exe(exe: &Path) -> Option<PathBuf> {
    for ancestor in exe.ancestors() {
        if ancestor
            .extension()
            .and_then(|value| value.to_str())
            .is_some_and(|ext| ext == "app")
        {
            return Some(ancestor.to_path_buf());
        }
    }
    None
}

fn copy_dir_all(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    if let Ok(meta) = fs::metadata(src) {
        let _ = fs::set_permissions(dst, meta.permissions());
    }
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let target = dst.join(entry.file_name());
        if file_type.is_symlink() {
            let link = fs::read_link(entry.path())?;
            #[cfg(unix)]
            std::os::unix::fs::symlink(link, &target)?;
            #[cfg(not(unix))]
            fs::copy(entry.path(), &target)?;
        } else if file_type.is_dir() {
            copy_dir_all(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SnapshotOutcome {
    Saved(PathBuf),
    SkippedSameVersion(PathBuf),
    SkippedNotBundle(String),
}

/// 更新前保留当前 `.app` 到 `<appData>/rollback/`，只保留最近 1 份。
pub fn snapshot_current_app(
    data_dir: &Path,
    current_version: &str,
    current_app: &Path,
) -> Result<SnapshotOutcome, AppError> {
    let is_bundle = current_app.is_dir()
        && current_app
            .extension()
            .and_then(|value| value.to_str())
            .is_some_and(|ext| ext == "app");
    if !is_bundle {
        return Ok(SnapshotOutcome::SkippedNotBundle(
            "当前运行不是 .app 应用包，跳过上一版保留".to_string(),
        ));
    }
    let rollback_dir = data_dir.join(ROLLBACK_DIR_NAME);
    ensure_secure_dir(&rollback_dir).map_err(|error| {
        AppError::new(
            ErrorCode::Internal,
            format!("无法创建回滚备份目录：{error}"),
        )
    })?;
    let target = rollback_dir.join(format!("Touchstone-{current_version}.app"));
    if target.is_dir() {
        return Ok(SnapshotOutcome::SkippedSameVersion(target));
    }
    if let Ok(entries) = fs::read_dir(&rollback_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let Some(name) = name.to_str() else { continue };
            if name.starts_with("Touchstone-") || name.starts_with(".Touchstone-rollback-") {
                let path = entry.path();
                let _ = fs::remove_dir_all(&path);
                let _ = fs::remove_file(&path);
            }
        }
    }
    let tmp = rollback_dir.join(format!(".Touchstone-{current_version}.app.tmp"));
    let _ = fs::remove_dir_all(&tmp);
    if let Err(error) = copy_dir_all(current_app, &tmp) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(AppError::new(
            ErrorCode::Internal,
            format!("无法保留上一版应用包用于回滚：{error}"),
        ));
    }
    if let Err(error) = fs::rename(&tmp, &target) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(AppError::new(
            ErrorCode::Internal,
            format!("无法写入上一版应用包备份：{error}"),
        ));
    }
    Ok(SnapshotOutcome::Saved(target))
}

/// 用备份替换当前 `.app`（先复制到同目录临时包再交换，跨卷也可用）。
pub fn perform_rollback<F>(
    current_app: &Path,
    backup_app: &Path,
    mut launch: F,
) -> Result<(), String>
where
    F: FnMut(&Path) -> Result<(), String>,
{
    if !backup_app.is_dir() {
        return Err("回滚备份不存在或不是应用包".to_string());
    }
    let parent = current_app
        .parent()
        .ok_or_else(|| "当前应用路径没有父目录".to_string())?;
    if !parent.is_dir() {
        return Err("当前应用所在目录不可用，无法自动替换".to_string());
    }
    let pid = std::process::id();
    let tmp = parent.join(format!(".Touchstone-rollback-{pid}.app"));
    let old = parent.join(format!(".Touchstone-rollback-old-{pid}.app"));
    let _ = fs::remove_dir_all(&tmp);
    let _ = fs::remove_dir_all(&old);
    copy_dir_all(backup_app, &tmp).map_err(|error| format!("复制回滚包失败：{error}"))?;
    fs::rename(current_app, &old).map_err(|error| {
        let _ = fs::remove_dir_all(&tmp);
        format!("无法移开当前应用包（可能没有写权限）：{error}")
    })?;
    if let Err(error) = fs::rename(&tmp, current_app) {
        let _ = fs::rename(&old, current_app);
        let _ = fs::remove_dir_all(&tmp);
        return Err(format!("无法替换为上一版本：{error}"));
    }
    let _ = fs::remove_dir_all(&old);
    launch(current_app).map_err(|error| format!("已替换应用包但重启失败：{error}"))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StartupAction {
    None,
    RolledBack { version: String },
    RollbackFailed { reason: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartupReport {
    pub state: LaunchState,
    pub attempts: u32,
    pub action: StartupAction,
}

/// 启动早期入口：落盘尝试计数；连续失败达到阈值且存在备份时自动替换并拉起旧版本。
/// 自动替换失败/没有备份时降级记录 `rollback_failure`，由设置页提供手动回滚。
pub fn startup_prepare<F>(
    data_dir: &Path,
    current_version: &str,
    now: &str,
    current_app: Option<&Path>,
    mut launch: F,
) -> StartupReport
where
    F: FnMut(&Path) -> Result<(), String>,
{
    let previous = read_launch_state(data_dir);
    let outcome = record_startup(previous, current_version, now);
    let mut state = outcome.state;
    if let Err(error) = write_launch_state(data_dir, &state) {
        log::warn!("写入启动状态失败：{error}");
    }
    if !outcome.should_rollback {
        return StartupReport {
            state,
            attempts: outcome.attempts,
            action: StartupAction::None,
        };
    }
    let Some(backup) = rollback_candidate(data_dir) else {
        let reason = "未找到可回滚的上一版本备份".to_string();
        state.rollback_failure = Some(reason.clone());
        let _ = write_launch_state(data_dir, &state);
        return StartupReport {
            state,
            attempts: outcome.attempts,
            action: StartupAction::RollbackFailed { reason },
        };
    };
    let Some(app) = current_app else {
        let reason = "无法定位当前应用包，已降级为应用内手动回滚".to_string();
        state.rollback_failure = Some(reason.clone());
        let _ = write_launch_state(data_dir, &state);
        return StartupReport {
            state,
            attempts: outcome.attempts,
            action: StartupAction::RollbackFailed { reason },
        };
    };
    match perform_rollback(app, &backup.path, &mut launch) {
        Ok(()) => {
            state.version = backup.version.clone();
            state.last_good_version = Some(backup.version.clone());
            state.rolled_back_to = Some(backup.version.clone());
            state.attempts = 0;
            state.rollback_failure = None;
            state.updated_at = now.to_string();
            let _ = write_launch_state(data_dir, &state);
            StartupReport {
                state,
                attempts: outcome.attempts,
                action: StartupAction::RolledBack {
                    version: backup.version,
                },
            }
        }
        Err(reason) => {
            state.rollback_failure = Some(reason.clone());
            let _ = write_launch_state(data_dir, &state);
            StartupReport {
                state,
                attempts: outcome.attempts,
                action: StartupAction::RollbackFailed { reason },
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RollbackInfo {
    pub available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rolled_back_to: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub failure_reason: Option<String>,
}

pub fn rollback_info(data_dir: &Path) -> RollbackInfo {
    let backup = rollback_candidate(data_dir);
    let state = read_launch_state(data_dir);
    RollbackInfo {
        available: backup.is_some(),
        version: backup.map(|item| item.version),
        rolled_back_to: state.as_ref().and_then(|item| item.rolled_back_to.clone()),
        failure_reason: state
            .as_ref()
            .and_then(|item| item.rollback_failure.clone()),
    }
}

/// 手动回滚：替换当前应用包并更新状态；重启由调用方决定（界面随后调用 relaunch）。
pub fn manual_rollback<F>(
    data_dir: &Path,
    current_app: &Path,
    now: &str,
    launch: F,
) -> Result<String, AppError>
where
    F: FnMut(&Path) -> Result<(), String>,
{
    let Some(backup) = rollback_candidate(data_dir) else {
        return Err(AppError::new(
            ErrorCode::FileNotFound,
            "没有可回滚的上一版本应用包",
        ));
    };
    perform_rollback(current_app, &backup.path, launch)
        .map_err(|reason| AppError::new(ErrorCode::FileReadOnly, reason))?;
    let previous = read_launch_state(data_dir);
    let mut state = previous.unwrap_or_else(|| LaunchState::fresh(&backup.version, now));
    state.version = backup.version.clone();
    state.last_good_version = Some(backup.version.clone());
    state.rolled_back_to = Some(backup.version.clone());
    state.attempts = 0;
    state.rollback_failure = None;
    state.updated_at = now.to_string();
    let _ = write_launch_state(data_dir, &state);
    Ok(backup.version)
}

#[cfg(test)]
mod tests;
