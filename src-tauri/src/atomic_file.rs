//! 面向应用自身状态文件（config.toml / 索引 manifest / 诊断包 / 凭据）的原子写。
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static SEQ: AtomicU64 = AtomicU64::new(0);

fn temp_path(path: &Path) -> std::io::Result<PathBuf> {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent)?;
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("state");
    // 同进程内并发写同一目标时必须互不干扰：pid 不够，再加自增序号。
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    Ok(parent.join(format!(".{name}.tmp-{}-{seq}", std::process::id())))
}

#[cfg(test)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FailStage {
    Write,
    Rename,
}

#[cfg(test)]
thread_local! {
    static FAIL_STAGE: std::cell::Cell<Option<FailStage>> = const { std::cell::Cell::new(None) };
}

/// 测试用故障注入：在指定阶段返回 ENOSPC（28），其余路径与真实写入一致。
#[cfg(test)]
pub fn with_failure<T>(stage: Option<FailStage>, run: impl FnOnce() -> T) -> T {
    struct Restore(Option<FailStage>);
    impl Drop for Restore {
        fn drop(&mut self) {
            FAIL_STAGE.with(|cell| cell.set(self.0));
        }
    }
    let previous = FAIL_STAGE.with(|cell| cell.replace(stage));
    let _restore = Restore(previous);
    run()
}

#[cfg(test)]
fn injected_failure(stage: FailStage) -> Option<std::io::Error> {
    FAIL_STAGE
        .with(|cell| cell.get() == Some(stage))
        .then(|| std::io::Error::from_raw_os_error(28))
}

fn write_with(path: &Path, bytes: &[u8], private: bool) -> std::io::Result<()> {
    let temp = temp_path(path)?;
    let write_result = (|| {
        let mut options = OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        if private {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let _ = private;
        let mut file = options.open(&temp)?;
        #[cfg(test)]
        if let Some(error) = injected_failure(FailStage::Write) {
            return Err(error);
        }
        file.write_all(bytes)?;
        file.sync_all()
    })();
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temp);
        return Err(error);
    }
    #[cfg(test)]
    if let Some(error) = injected_failure(FailStage::Rename) {
        let _ = fs::remove_file(&temp);
        return Err(error);
    }
    if let Err(error) = fs::rename(&temp, path) {
        let _ = fs::remove_file(&temp);
        return Err(error);
    }
    // 父目录 fsync 作为可选加固，失败不视为写失败。
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let _ = fs::File::open(parent).and_then(|dir| dir.sync_all());
    Ok(())
}

/// 先写同目录临时文件并 fsync，再 rename 覆盖目标；失败时清理临时文件。
pub fn write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    write_with(path, bytes, false)
}

/// 私有文件（Unix 创建即 0600）：凭据这类内容不允许有"创建时是 0644"的窗口。
pub fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    write_with(path, bytes, true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Barrier};
    use tempfile::tempdir;

    fn temp_files(dir: &Path) -> Vec<String> {
        fs::read_dir(dir)
            .unwrap()
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|name| name.contains(".tmp-"))
            .collect()
    }

    #[test]
    fn writes_and_replaces_without_temp_residue() {
        let root = tempdir().unwrap();
        let target = root.path().join("nested/state.json");
        write(&target, b"first").unwrap();
        write(&target, b"second").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "second");
        assert!(temp_files(target.parent().unwrap()).is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn unwritable_parent_returns_error_and_leaves_target_absent() {
        use std::os::unix::fs::PermissionsExt;
        let root = tempdir().unwrap();
        let parent = root.path().join("read-only");
        fs::create_dir_all(&parent).unwrap();
        fs::set_permissions(&parent, fs::Permissions::from_mode(0o500)).unwrap();
        let target = parent.join("state.json");
        let error = write(&target, b"x").unwrap_err();
        assert_eq!(error.kind(), std::io::ErrorKind::PermissionDenied);
        assert!(!target.exists());
        assert!(temp_files(&parent).is_empty());
        fs::set_permissions(&parent, fs::Permissions::from_mode(0o700)).unwrap();
    }

    #[test]
    fn failed_rename_cleans_temp_file() {
        let root = tempdir().unwrap();
        let target = root.path().join("target-is-dir");
        fs::create_dir_all(&target).unwrap();
        let error = write(&target, b"x").unwrap_err();
        assert!(error.kind() != std::io::ErrorKind::NotFound);
        assert!(target.is_dir());
        assert!(temp_files(root.path()).is_empty());
    }

    #[test]
    fn concurrent_writes_never_interleave() {
        let root = tempdir().unwrap();
        let target = root.path().join("state.json");
        let barrier = Arc::new(Barrier::new(2));
        let content_a = vec![b'a'; 4096];
        let content_b = vec![b'b'; 4096];
        let mut handles = Vec::new();
        for content in [content_a.clone(), content_b.clone()] {
            let target = target.clone();
            let barrier = Arc::clone(&barrier);
            handles.push(std::thread::spawn(move || {
                barrier.wait();
                for _ in 0..200 {
                    write(&target, &content).unwrap();
                }
            }));
        }
        for handle in handles {
            handle.join().unwrap();
        }
        let final_bytes = fs::read(&target).unwrap();
        assert!(final_bytes == content_a || final_bytes == content_b);
        assert!(temp_files(root.path()).is_empty());
    }

    #[test]
    fn injected_write_failure_reports_disk_full_and_keeps_old_content() {
        let root = tempdir().unwrap();
        let target = root.path().join("state.json");
        write(&target, b"old-content").unwrap();
        let error =
            with_failure(Some(FailStage::Write), || write(&target, b"new-content")).unwrap_err();
        assert_eq!(error.raw_os_error(), Some(28));
        let app: crate::error::AppError = error.into();
        assert_eq!(app.code.as_str(), "DISK_FULL");
        assert_eq!(fs::read_to_string(&target).unwrap(), "old-content");
        assert!(temp_files(root.path()).is_empty());
    }

    #[test]
    fn injected_rename_failure_reports_disk_full_and_keeps_old_content() {
        let root = tempdir().unwrap();
        let target = root.path().join("state.json");
        write(&target, b"old-content").unwrap();
        let error =
            with_failure(Some(FailStage::Rename), || write(&target, b"new-content")).unwrap_err();
        assert_eq!(error.raw_os_error(), Some(28));
        let app: crate::error::AppError = error.into();
        assert_eq!(app.code.as_str(), "DISK_FULL");
        assert_eq!(fs::read_to_string(&target).unwrap(), "old-content");
        assert!(temp_files(root.path()).is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn private_write_sets_0600_on_create() {
        use std::os::unix::fs::PermissionsExt;
        let root = tempdir().unwrap();
        let target = root.path().join("secrets.json");
        fs::write(&target, "old").unwrap();
        fs::set_permissions(&target, fs::Permissions::from_mode(0o644)).unwrap();
        write_private(&target, b"secret").unwrap();
        let mode = fs::metadata(&target).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        assert_eq!(fs::read_to_string(&target).unwrap(), "secret");
        assert!(temp_files(root.path()).is_empty());
    }
}
