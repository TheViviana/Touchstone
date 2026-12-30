use crate::error::{AppError, ErrorCode};
use crate::workspace::{ensure_layout, resolve_inside};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;

/// 发布锁固定落在 `.touchstone/locks/`，不进 `library/` 与 `custom-documents`（R14）。
pub const PUBLISH_LOCK_PATH: &str = ".touchstone/locks/publish.lock";

fn now_millis() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// 独占创建（O_EXCL）发布锁：锁文件写 PID 与获取时间，供陈旧判定与释放归属校验。
/// 已存在且未超过 `stale_ms` → STATE_INVALID；陈旧或内容损坏 → 接管，避免一次崩溃永久锁死发布。
pub fn acquire_publish_lock(root: &Path, stale_ms: i64) -> Result<u32, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, PUBLISH_LOCK_PATH)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let pid = std::process::id();
    for _ in 0..2 {
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                let payload = serde_json::json!({
                    "pid": pid,
                    "acquiredAt": now_millis(),
                    "staleMs": stale_ms,
                });
                file.write_all(payload.to_string().as_bytes())?;
                file.sync_all()?;
                log::info!("发布锁已获取：pid={pid}");
                return Ok(pid);
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                if !lock_is_stale(&path, stale_ms)? {
                    return Err(AppError::new(
                        ErrorCode::StateInvalid,
                        "Publish lock is held; wait for the current publish to finish and try again",
                    ));
                }
                fs::remove_file(&path)?;
            }
            Err(error) => return Err(error.into()),
        }
    }
    Err(AppError::new(
        ErrorCode::StateInvalid,
        "Failed to acquire publish lock: lock file was repeatedly occupied",
    ))
}

fn lock_is_stale(path: &Path, stale_ms: i64) -> Result<bool, AppError> {
    let text = fs::read_to_string(path)?;
    let acquired = serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|value| value.get("acquiredAt").and_then(|item| item.as_i64()));
    match acquired {
        // 损坏或缺少时间戳按陈旧处理：否则一次半截写入就会永久锁死发布。
        None => Ok(true),
        Some(value) => Ok(now_millis() - value > stale_ms),
    }
}

/// 只释放自己持有的锁：PID 不匹配说明锁已被其它进程接管，不能删。
pub fn release_publish_lock(root: &Path, pid: u32) -> Result<bool, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, PUBLISH_LOCK_PATH)?;
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error.into()),
    };
    let owner = serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|value| value.get("pid").and_then(|item| item.as_u64()));
    if owner != Some(u64::from(pid)) {
        return Ok(false);
    }
    fs::remove_file(&path)?;
    log::info!("发布锁已释放：pid={pid}");
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn lock_is_exclusive_and_written_with_pid() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();

        let pid = acquire_publish_lock(root.path(), 60_000).unwrap();
        assert_eq!(pid, std::process::id());
        let text = fs::read_to_string(root.path().join(PUBLISH_LOCK_PATH)).unwrap();
        assert!(text.contains(&format!("\"pid\":{pid}")));

        let second = acquire_publish_lock(root.path(), 60_000).unwrap_err();
        assert_eq!(second.code, "STATE_INVALID");
    }

    #[test]
    fn release_only_for_owner() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let pid = acquire_publish_lock(root.path(), 60_000).unwrap();

        assert!(!release_publish_lock(root.path(), pid + 1).unwrap());
        assert!(root.path().join(PUBLISH_LOCK_PATH).exists());
        assert!(release_publish_lock(root.path(), pid).unwrap());
        assert!(!root.path().join(PUBLISH_LOCK_PATH).exists());
        // 已释放时再释放是幂等的，不抛错。
        assert!(!release_publish_lock(root.path(), pid).unwrap());
    }

    #[test]
    fn stale_or_broken_lock_is_taken_over() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let path = root.path().join(PUBLISH_LOCK_PATH);

        fs::write(
            &path,
            serde_json::json!({ "pid": 1, "acquiredAt": now_millis() - 10_000 }).to_string(),
        )
        .unwrap();
        assert!(acquire_publish_lock(root.path(), 5_000).is_ok());

        fs::write(&path, "not json").unwrap();
        assert!(acquire_publish_lock(root.path(), 60_000).is_ok());
        assert!(release_publish_lock(root.path(), std::process::id()).unwrap());
    }

    #[test]
    fn lock_is_not_written_into_library() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        acquire_publish_lock(root.path(), 60_000).unwrap();

        assert!(!root.path().join("library/publish.lock").exists());
        assert!(root.path().join(".touchstone/locks/publish.lock").exists());
    }
}
