//! 回收站保留策略（F7 / ADR 0027）。
//!
//! `fs_ops::write_atomic` 每次覆盖写都把旧版全文放进 `.touchstone/trash/<时间戳>-<随机>/<原路径>`，
//! 而编辑器的自动保存默认 1200ms 去抖；不设上限时这个小仓库会随编辑时长无限增长。
//! 这里只做一件事：删掉超过保留期的备份目录，其余一概不动。

use crate::error::AppError;
use crate::workspace::{ensure_layout, resolve_inside};
use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime};

/// 保留期：30 天。取「天」而不是「份数」，理由是备份目录名只有时间戳，
/// 按份数裁剪要先按原路径分组，反而更容易删错；30 天足够覆盖误删/误改的找回窗口。
pub const RETENTION: Duration = Duration::from_secs(30 * 24 * 60 * 60);

/// 按默认保留期清理回收站，返回删除的备份目录数。
pub fn prune(root: &Path) -> Result<usize, AppError> {
    prune_older_than(root, RETENTION)
}

/// 按给定保留期清理：只删 `.touchstone/trash/` 下「最后一次写入早于截止时间」的子目录。
pub fn prune_older_than(root: &Path, retention: Duration) -> Result<usize, AppError> {
    ensure_layout(root)?;
    let trash = resolve_inside(root, ".touchstone/trash")?;
    let trash_root = trash.canonicalize()?;
    let Some(cutoff) = SystemTime::now().checked_sub(retention) else {
        return Ok(0);
    };

    let mut removed = 0;
    for entry in fs::read_dir(&trash_root)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        // 符号链接一律不跟随：回收站内容只可能是本地备份目录，跳过去最省事也最安全。
        if file_type.is_symlink() || !file_type.is_dir() {
            continue;
        }
        let candidate = entry.path();
        let canonical = candidate.canonicalize()?;
        if canonical == trash_root || !canonical.starts_with(&trash_root) {
            continue;
        }
        if let Some(modified) = newest_modified(&canonical) {
            if modified < cutoff {
                fs::remove_dir_all(&canonical)?;
                removed += 1;
            }
        }
    }
    log::info!("回收站清理完成：removed={removed}");
    Ok(removed)
}

/// 备份目录的最后写入时间：取目录自身与其内容的较大者。
/// 只有目录 mtime 不够——目录内单个文件先写完、目录 mtime 更早的边界情况会误删新备份。
fn newest_modified(path: &Path) -> Option<SystemTime> {
    let mut newest = fs::metadata(path)
        .ok()
        .and_then(|meta| meta.modified().ok());
    let entries = fs::read_dir(path).ok()?;
    for entry in entries.flatten() {
        let file_type = entry.file_type().ok()?;
        if file_type.is_symlink() {
            continue;
        }
        let candidate = if file_type.is_dir() {
            newest_modified(&entry.path())
        } else {
            entry.metadata().ok().and_then(|meta| meta.modified().ok())
        };
        if let Some(time) = candidate {
            newest = Some(match newest {
                Some(current) if current >= time => current,
                _ => time,
            });
        }
    }
    newest
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use std::path::PathBuf;
    use tempfile::tempdir;

    fn trash_root(root: &Path) -> PathBuf {
        root.join(".touchstone/trash")
    }

    fn days_ago(days: u64) -> SystemTime {
        SystemTime::now() - Duration::from_secs(days * 24 * 60 * 60)
    }

    fn set_modified(path: &Path, time: SystemTime) {
        let file = File::open(path).unwrap();
        file.set_times(fs::FileTimes::new().set_modified(time))
            .unwrap();
    }

    fn make_backup(root: &Path, name: &str, relative: &str) -> PathBuf {
        let dir = trash_root(root).join(name);
        let file = dir.join(relative);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, "old").unwrap();
        dir
    }

    /// 整棵备份目录一起改旧：目录自身的 mtime 会被新建子目录刷新，必须逐层设置。
    fn age_tree(path: &Path, time: SystemTime) {
        if path.is_dir() {
            for entry in fs::read_dir(path).unwrap() {
                age_tree(&entry.unwrap().path(), time);
            }
        }
        set_modified(path, time);
    }

    #[test]
    fn removes_expired_backups_and_keeps_fresh_ones() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let old = make_backup(root.path(), "20260101T000000-aaaaaaaa", "library/a.md");
        age_tree(&old, days_ago(31));
        let fresh = make_backup(root.path(), "20261223T000000-bbbbbbbb", "library/b.md");

        let removed = prune_older_than(root.path(), RETENTION).unwrap();
        assert_eq!(removed, 1);
        assert!(!old.exists());
        assert!(fresh.join("library/b.md").exists());
    }

    #[test]
    fn keeps_backup_when_directory_mtime_is_old_but_content_is_new() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let dir = make_backup(root.path(), "20261101T000000-cccccccc", "library/c.md");
        set_modified(&dir, days_ago(40));
        set_modified(&dir.join("library/c.md"), SystemTime::now());

        assert_eq!(prune_older_than(root.path(), RETENTION).unwrap(), 0);
        assert!(dir.join("library/c.md").exists());
    }

    #[test]
    fn zero_retention_clears_existing_backups_but_not_trash_root() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        make_backup(root.path(), "20261223T000000-dddddddd", "library/d.md");

        let removed = prune_older_than(root.path(), Duration::from_secs(0)).unwrap();
        assert_eq!(removed, 1);
        assert!(trash_root(root.path()).is_dir());
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_symlinks_out_of_trash() {
        use std::os::unix::fs::symlink;

        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let outside = tempdir().unwrap();
        fs::write(outside.path().join("keep.md"), "keep").unwrap();
        symlink(outside.path(), trash_root(root.path()).join("escape")).unwrap();
        fs::create_dir_all(trash_root(root.path()).join("note")).unwrap();
        fs::write(trash_root(root.path()).join("note/readme.md"), "x").unwrap();

        prune_older_than(root.path(), Duration::from_secs(0)).unwrap();
        assert!(outside.path().join("keep.md").exists(), "越界内容不得被删");
        assert!(
            trash_root(root.path()).join("escape").exists(),
            "链接本身不动"
        );
    }

    #[test]
    fn stray_files_at_trash_root_are_left_alone() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let stray = trash_root(root.path()).join("README.txt");
        fs::write(&stray, "manual").unwrap();

        prune_older_than(root.path(), Duration::from_secs(0)).unwrap();
        assert!(stray.exists());
    }

    #[test]
    fn prune_wrapper_removes_old_backup_and_skips_non_dirs() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        assert_eq!(prune(root.path()).unwrap(), 0);
        let trash = root.path().join(".touchstone/trash");
        fs::write(trash.join("stray-file"), "x").unwrap();
        let backup = trash.join("backup-old");
        fs::create_dir_all(backup.join("library")).unwrap();
        fs::write(backup.join("library/a.md"), "old").unwrap();
        std::thread::sleep(Duration::from_millis(5));
        assert_eq!(prune_older_than(root.path(), Duration::ZERO).unwrap(), 1);
        assert!(!backup.exists());
        assert!(trash.join("stray-file").exists());
    }
}
