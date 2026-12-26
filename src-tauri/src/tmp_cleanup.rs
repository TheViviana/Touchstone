//! 启动时清理崩溃遗留的半写临时文件（C4）。
//! 只删除匹配 `^\..+\.tmp-\d+-\d+$` 的普通文件，符号链接一律跳过、不跟随。
use crate::config;
use std::fs;
use std::path::Path;

const MANAGED_DIRS: &[&str] = &[
    "library",
    "staging",
    "projects",
    "prompts",
    "attachments",
    "translations",
    ".touchstone",
];

pub fn is_tmp_name(name: &str) -> bool {
    let Some(rest) = name.strip_prefix('.') else {
        return false;
    };
    let Some(index) = rest.rfind(".tmp-") else {
        return false;
    };
    if index == 0 {
        return false;
    }
    let suffix = &rest[index + 5..];
    let mut parts = suffix.split('-');
    match (parts.next(), parts.next(), parts.next()) {
        (Some(left), Some(right), None) => {
            !left.is_empty()
                && !right.is_empty()
                && left.chars().all(|item| item.is_ascii_digit())
                && right.chars().all(|item| item.is_ascii_digit())
        }
        _ => false,
    }
}

fn clean_dir(dir: &Path, skip_trash: bool) -> usize {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            if skip_trash && entry.file_name().to_string_lossy() == "trash" {
                continue;
            }
            removed += clean_dir(&path, false);
            continue;
        }
        if !file_type.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if is_tmp_name(&name) && fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }
    removed
}

fn clean_config_dir() -> usize {
    let Ok(path) = config::config_path() else {
        return 0;
    };
    let Some(parent) = path.parent() else {
        return 0;
    };
    let Ok(entries) = fs::read_dir(parent) else {
        return 0;
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() || !file_type.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if is_tmp_name(&name) && fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    removed
}

/// 清理受管目录与配置目录里的半写残留，返回删除文件数。
pub fn cleanup_stale_temps(root: &Path) -> usize {
    let mut removed = 0;
    for dir_name in MANAGED_DIRS {
        let dir = root.join(dir_name);
        removed += clean_dir(&dir, *dir_name == ".touchstone");
    }
    removed += clean_config_dir();
    removed
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    /// 测试隔离：`cleanup_stale_temps` 会按 `TOUCHSTONE_CONFIG_DIR` 清理配置目录里的半写临时文件。
    /// 调用它的测试必须独占该环境变量并指向自己的临时目录，否则会删掉并行测试正在写入的
    /// config 临时文件，造成偶发 FILE_NOT_FOUND。
    struct IsolatedConfigDir {
        _lock: std::sync::MutexGuard<'static, ()>,
        previous: Option<std::ffi::OsString>,
    }

    impl IsolatedConfigDir {
        fn new(dir: &Path) -> Self {
            let lock = crate::TEST_CONFIG_ENV_LOCK
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            let previous = std::env::var_os("TOUCHSTONE_CONFIG_DIR");
            std::env::set_var("TOUCHSTONE_CONFIG_DIR", dir);
            Self {
                _lock: lock,
                previous,
            }
        }
    }

    impl Drop for IsolatedConfigDir {
        fn drop(&mut self) {
            match &self.previous {
                Some(value) => std::env::set_var("TOUCHSTONE_CONFIG_DIR", value),
                None => std::env::remove_var("TOUCHSTONE_CONFIG_DIR"),
            }
        }
    }

    #[test]
    fn tmp_name_pattern_is_strict() {
        assert!(is_tmp_name(".note.md.tmp-123-45"));
        assert!(is_tmp_name(".config.toml.tmp-1-2"));
        assert!(!is_tmp_name("note.md.tmp-123-45"));
        assert!(!is_tmp_name(".note.md.tmp-abc-45"));
        assert!(!is_tmp_name(".note.md.tmp-1"));
        assert!(!is_tmp_name(".note.md.tmp-1-2-3"));
        assert!(!is_tmp_name("..tmp-1-2"));
    }

    #[test]
    fn removes_only_residual_temps_and_skips_symlink_and_trash() {
        let cfg_dir = tempdir().unwrap();
        let _cfg = IsolatedConfigDir::new(cfg_dir.path());
        let root = tempdir().unwrap();
        let managed = [
            "library",
            "staging",
            "projects",
            "prompts",
            "attachments",
            "translations",
            ".touchstone/tmp",
        ];
        for dir in managed {
            let full = root.path().join(dir);
            fs::create_dir_all(&full).unwrap();
            fs::write(full.join(".draft.md.tmp-12-3"), "half").unwrap();
        }
        fs::write(root.path().join("library/keep.md"), "formal").unwrap();
        fs::write(root.path().join("library/.bad.tmp-abc-1"), "keep").unwrap();
        let trash = root
            .path()
            .join(".touchstone/trash/20260101T000000000-aaaaaaaa");
        fs::create_dir_all(&trash).unwrap();
        fs::write(trash.join(".old.md.tmp-1-1"), "keep").unwrap();

        let outside = tempdir().unwrap();
        let outside_file = outside.path().join("outside.md");
        fs::write(&outside_file, "outside").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&outside_file, root.path().join("library/.link.md.tmp-9-9"))
            .unwrap();

        let removed = cleanup_stale_temps(root.path());
        assert_eq!(removed, managed.len());
        for dir in managed {
            assert!(!root.path().join(dir).join(".draft.md.tmp-12-3").exists());
        }
        assert!(root.path().join("library/keep.md").exists());
        assert!(root.path().join("library/.bad.tmp-abc-1").exists());
        assert!(trash.join(".old.md.tmp-1-1").exists());
        assert_eq!(fs::read_to_string(&outside_file).unwrap(), "outside");
    }

    fn kill_child_contents(body: &str) -> Vec<u8> {
        let head = "---\n{\"id\":\"note-kill\",\"title\":\"Kill\",\"status\":\"draft\",\"verdict\":\"open\",\"updatedAt\":\"2026-12-26T00:00:00Z\"}\n---\n";
        let mut content = format!("{head}{body}").into_bytes();
        let target_len = 64 * 1024;
        content.resize(target_len, b'.');
        content
    }

    fn has_tmp_residue(dir: &Path) -> bool {
        let Ok(entries) = fs::read_dir(dir) else {
            return false;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                if has_tmp_residue(&path) {
                    return true;
                }
            } else if is_tmp_name(&entry.file_name().to_string_lossy()) {
                return true;
            }
        }
        false
    }

    #[test]
    fn crash_kill_20_times_rebuilds_consistent_workspace() {
        if let Ok(target) = std::env::var("TOUCHSTONE_KILL_TARGET") {
            let path = std::path::PathBuf::from(target);
            let content_a = kill_child_contents(&"A".repeat(48 * 1024));
            let content_b = kill_child_contents(&"B".repeat(48 * 1024));
            let mut use_b = true;
            loop {
                let payload = if use_b { &content_b } else { &content_a };
                let _ = crate::atomic_file::write(&path, payload);
                use_b = !use_b;
            }
        }

        // 父进程独占配置目录，避免 clean_config_dir 误清其他并行测试的 config 临时文件。
        let cfg_dir = tempdir().unwrap();
        let _cfg = IsolatedConfigDir::new(cfg_dir.path());
        let root = tempdir().unwrap();
        crate::workspace::ensure_layout(root.path()).unwrap();
        let target = root.path().join("library/note.md");
        let content_a = kill_child_contents(&"A".repeat(48 * 1024));
        let content_b = kill_child_contents(&"B".repeat(48 * 1024));
        crate::atomic_file::write(&target, &content_a).unwrap();

        let exe = std::env::current_exe().unwrap();
        let mut seed = 0x5eed_1234_abcd_ef01u64;
        for attempt in 0..20 {
            seed = seed
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            let delay = 5 + ((seed >> 33) % 36);
            let mut child = std::process::Command::new(&exe)
                .args([
                    "--exact",
                    "tmp_cleanup::tests::crash_kill_20_times_rebuilds_consistent_workspace",
                    "--nocapture",
                ])
                .env("TOUCHSTONE_KILL_TARGET", &target)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .unwrap();
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
            while std::time::Instant::now() < deadline {
                if fs::read(&target)
                    .map(|data| data == content_b)
                    .unwrap_or(false)
                {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(1));
            }
            std::thread::sleep(std::time::Duration::from_millis(delay));
            let _ = child.kill();
            let _ = child.wait();

            let actual = fs::read(&target).unwrap_or_default();
            assert!(
                actual == content_a || actual == content_b,
                "第 {} 次杀进程后文件出现半截或混合内容",
                attempt + 1
            );
            cleanup_stale_temps(root.path());
            assert!(!has_tmp_residue(root.path()), "半写残留必须清掉");
            crate::atomic_file::write(&target, &content_a).unwrap();
        }

        let rebuild = crate::db::rebuild_from_markdown(root.path()).unwrap();
        assert_eq!(rebuild.notes, 1);
        assert!(rebuild.skipped.is_empty());
        let report = crate::integrity::check(root.path()).unwrap();
        assert_eq!(report.notes_in_db, 1);
        assert_eq!(report.files_on_disk, 1);
        assert!(report.missing_files.is_empty());
        assert!(report.unindexed_files.is_empty());
        assert!(report.stale_chunks.is_empty());
    }

    #[test]
    fn removes_config_dir_residual_temp() {
        let cfg_dir = tempdir().unwrap();
        let _cfg = IsolatedConfigDir::new(cfg_dir.path());
        fs::write(cfg_dir.path().join(".config.toml.tmp-7-8"), "half").unwrap();
        fs::write(cfg_dir.path().join("config.toml"), "keep").unwrap();
        let root = tempdir().unwrap();

        let removed = cleanup_stale_temps(root.path());
        assert_eq!(removed, 1);
        assert!(!cfg_dir.path().join(".config.toml.tmp-7-8").exists());
        assert!(cfg_dir.path().join("config.toml").exists());
    }
}
