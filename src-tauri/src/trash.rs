//! 回收站保留策略（F7 / ADR 0027）。
//!
//! `fs_ops::write_atomic` 每次覆盖写都把旧版全文放进 `.touchstone/trash/<时间戳>-<随机>/<原路径>`，
//! 而编辑器的自动保存默认 1200ms 去抖；不设上限时这个小仓库会随编辑时长无限增长。
//! 这里只做一件事：删掉超过保留期的备份目录，其余一概不动。

use crate::error::{AppError, ErrorCode};
use crate::workspace::{ensure_layout, resolve_inside};
use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime};

const MAX_LIST: usize = 100;

#[derive(Debug, Serialize, PartialEq, Eq, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct TrashEntry {
    pub id: String,
    pub original_path: String,
    pub saved_at: String,
}

#[derive(Debug, Serialize, PartialEq, Eq, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct TrashRestoreResult {
    pub path: String,
}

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

/// 一键清空 `.touchstone/trash/` 下全部备份目录，返回删除数量；保留回收站根目录、散落文件与符号链接。
pub fn clear(root: &Path) -> Result<usize, AppError> {
    ensure_layout(root)?;
    let trash_root = resolve_inside(root, ".touchstone/trash")?.canonicalize()?;
    let mut removed = 0;
    for entry in fs::read_dir(&trash_root)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        if file_type.is_symlink() || !file_type.is_dir() {
            continue;
        }
        let candidate = entry.path();
        let canonical = candidate.canonicalize()?;
        if canonical == trash_root || !canonical.starts_with(&trash_root) {
            continue;
        }
        fs::remove_dir_all(&canonical)?;
        removed += 1;
    }
    log::info!("回收站一键清除完成：removed={removed}");
    Ok(removed)
}

fn collect_regular_files(dir: &Path, out: &mut Vec<PathBuf>) -> Result<(), AppError> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            collect_regular_files(&path, out)?;
        } else if file_type.is_file() {
            out.push(path);
        }
    }
    Ok(())
}

fn saved_at_of(id: &str, backup: &Path) -> String {
    if let Some((stamp, _)) = id.split_once('-') {
        if let Ok(parsed) = chrono::NaiveDateTime::parse_from_str(stamp, "%Y%m%dT%H%M%S%3f") {
            return parsed.format("%Y-%m-%d %H:%M:%S").to_string();
        }
    }
    fs::metadata(backup)
        .ok()
        .and_then(|meta| meta.modified().ok())
        .map(|time| {
            chrono::DateTime::<chrono::Local>::from(time)
                .format("%Y-%m-%d %H:%M:%S")
                .to_string()
        })
        .unwrap_or_default()
}

/// 列出 `.touchstone/trash/*` 备份（最新在前，最多 100 条）；跳过符号链接、非目录与越界项。
pub fn list(root: &Path) -> Result<Vec<TrashEntry>, AppError> {
    ensure_layout(root)?;
    let trash_root = resolve_inside(root, ".touchstone/trash")?.canonicalize()?;
    let mut entries = Vec::new();
    let Ok(items) = fs::read_dir(&trash_root) else {
        return Ok(entries);
    };
    for item in items.flatten() {
        let Ok(file_type) = item.file_type() else {
            continue;
        };
        if file_type.is_symlink() || !file_type.is_dir() {
            continue;
        }
        let id = item.file_name().to_string_lossy().to_string();
        if id.is_empty() || id == "." || id == ".." || id.contains(['/', '\\']) {
            continue;
        }
        let backup = item.path();
        let Ok(canonical) = backup.canonicalize() else {
            continue;
        };
        if canonical == trash_root || !canonical.starts_with(&trash_root) {
            continue;
        }
        let mut files = Vec::new();
        if collect_regular_files(&canonical, &mut files).is_err() || files.len() != 1 {
            continue;
        }
        let Ok(payload) = files[0].canonicalize() else {
            continue;
        };
        let Ok(relative) = payload.strip_prefix(&canonical) else {
            continue;
        };
        let original_path = relative.to_string_lossy().replace('\\', "/");
        if original_path.is_empty() {
            continue;
        }
        entries.push(TrashEntry {
            saved_at: saved_at_of(&id, &canonical),
            id,
            original_path,
        });
    }
    entries.sort_by(|left, right| right.id.cmp(&left.id));
    entries.truncate(MAX_LIST);
    Ok(entries)
}

fn validate_id(id: &str) -> Result<(), AppError> {
    if id.is_empty() {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            "Trash id must not be empty",
        ));
    }
    let mut components = Path::new(id).components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => Ok(()),
        _ => Err(AppError::new(
            ErrorCode::FileEscape,
            format!("Invalid trash id: {id}"),
        )),
    }
}

/// 把指定备份恢复到原路径；目标已存在时先原子移入回收站，不静默覆盖。
pub fn restore(root: &Path, id: &str) -> Result<TrashRestoreResult, AppError> {
    ensure_layout(root)?;
    validate_id(id)?;
    let trash_root = resolve_inside(root, ".touchstone/trash")?.canonicalize()?;
    let backup = trash_root.join(id);
    let meta = match fs::symlink_metadata(&backup) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(AppError::new(
                ErrorCode::FileNotFound,
                format!("Trash backup not found: {id}"),
            ));
        }
        Err(error) => return Err(error.into()),
    };
    if meta.file_type().is_symlink() || !meta.is_dir() {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            "Trash backup is not a valid directory",
        ));
    }
    let canonical = backup.canonicalize()?;
    if canonical == trash_root || !canonical.starts_with(&trash_root) {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            "Trash backup is outside the trash directory",
        ));
    }
    let mut files = Vec::new();
    collect_regular_files(&canonical, &mut files)?;
    if files.len() != 1 {
        return Err(AppError::new(
            ErrorCode::StateInvalid,
            "Trash backup is incomplete",
        ));
    }
    let payload = files[0].canonicalize()?;
    let relative = payload
        .strip_prefix(&canonical)
        .map_err(|_| {
            AppError::new(
                ErrorCode::FileEscape,
                "Trash backup path is outside the trash directory",
            )
        })?
        .to_string_lossy()
        .replace('\\', "/");
    let target = resolve_inside(root, &relative)?;
    if target.exists() {
        crate::fs_ops::move_to_trash(root, &relative)?;
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&payload, &target)?;
    if let Err(error) = crate::db::sync_path(root, &relative) {
        log::warn!(
            "回收站恢复后的笔记同步失败（将在下次启动对账修复）：{relative} {}",
            error.message
        );
    }
    let _ = fs::remove_dir_all(&canonical);
    log::info!("回收站恢复：id={id} 路径={relative}");
    Ok(TrashRestoreResult { path: relative })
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
    fn list_returns_newest_first_and_skips_stray_symlink_and_invalid() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        make_backup(root.path(), "20260101T010203004-aaaaaaaa", "library/old.md");
        make_backup(root.path(), "20261223T101112123-bbbbbbbb", "library/new.md");
        fs::write(trash_root(root.path()).join("stray.txt"), "x").unwrap();
        fs::create_dir_all(trash_root(root.path()).join("empty-dir")).unwrap();
        #[cfg(unix)]
        {
            let outside = tempdir().unwrap();
            fs::create_dir_all(outside.path().join("library")).unwrap();
            fs::write(outside.path().join("library/x.md"), "x").unwrap();
            std::os::unix::fs::symlink(
                outside.path(),
                trash_root(root.path()).join("20261224T000000000-cccccccc"),
            )
            .unwrap();
        }

        let entries = list(root.path()).unwrap();
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].id, "20261223T101112123-bbbbbbbb");
        assert_eq!(entries[0].original_path, "library/new.md");
        assert_eq!(entries[0].saved_at, "2026-12-23 10:11:12");
        assert_eq!(entries[1].original_path, "library/old.md");
    }

    #[test]
    fn restore_round_trips_and_moves_existing_target_to_trash() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        crate::fs_ops::write_atomic(root.path(), "library/a.md", "old-version").unwrap();
        crate::fs_ops::write_atomic(root.path(), "library/a.md", "current-version").unwrap();
        let entries = list(root.path()).unwrap();
        let old_entry = entries
            .iter()
            .find(|entry| entry.original_path == "library/a.md")
            .unwrap();
        let restored = restore(root.path(), &old_entry.id).unwrap();
        assert_eq!(restored.path, "library/a.md");
        assert_eq!(
            crate::fs_ops::read_text(root.path(), "library/a.md").unwrap(),
            "old-version"
        );
        let after = list(root.path()).unwrap();
        assert!(after
            .iter()
            .any(|entry| entry.original_path == "library/a.md"));
    }

    #[test]
    fn restore_rejects_escape_and_missing_ids() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        assert_eq!(
            restore(root.path(), "../outside").unwrap_err().code,
            "FILE_ESCAPE"
        );
        assert_eq!(restore(root.path(), "..").unwrap_err().code, "FILE_ESCAPE");
        assert_eq!(
            restore(root.path(), "no-such-backup").unwrap_err().code,
            "FILE_NOT_FOUND"
        );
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

    #[test]
    fn restore_rejects_empty_symlink_and_multi_file_backups() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        assert_eq!(restore(root.path(), "").unwrap_err().code, "FILE_ESCAPE");
        let backup = make_backup(root.path(), "20261223T000000-eeeeeeee", "library/a.md");
        fs::write(backup.join("library/b.md"), "x").unwrap();
        assert_eq!(
            restore(root.path(), "20261223T000000-eeeeeeee")
                .unwrap_err()
                .code,
            "STATE_INVALID"
        );
        #[cfg(unix)]
        {
            let outside = tempdir().unwrap();
            std::os::unix::fs::symlink(outside.path(), trash_root(root.path()).join("linked"))
                .unwrap();
            assert_eq!(
                restore(root.path(), "linked").unwrap_err().code,
                "FILE_ESCAPE"
            );
        }
    }

    #[test]
    fn clear_removes_all_backup_dirs_and_keeps_root_strays_and_symlinks() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let first = make_backup(root.path(), "20261223T000000-aaaaaaaa", "library/a.md");
        let second = make_backup(root.path(), "20261224T000000-bbbbbbbb", "library/b.md");
        let empty = trash_root(root.path()).join("empty-dir");
        fs::create_dir_all(&empty).unwrap();
        let stray = trash_root(root.path()).join("README.txt");
        fs::write(&stray, "manual").unwrap();
        #[cfg(unix)]
        let outside = {
            let outside = tempdir().unwrap();
            fs::write(outside.path().join("keep.md"), "keep").unwrap();
            std::os::unix::fs::symlink(outside.path(), trash_root(root.path()).join("escape"))
                .unwrap();
            outside
        };

        assert_eq!(clear(root.path()).unwrap(), 3);
        assert!(!first.exists());
        assert!(!second.exists());
        assert!(!empty.exists());
        assert!(stray.exists());
        assert!(trash_root(root.path()).is_dir());
        #[cfg(unix)]
        {
            assert!(outside.path().join("keep.md").exists(), "越界内容不得被删");
            assert!(
                trash_root(root.path()).join("escape").exists(),
                "链接本身不动"
            );
        }
        assert_eq!(clear(root.path()).unwrap(), 0);
    }

    #[test]
    fn list_falls_back_to_mtime_and_skips_nested_symlink() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let backup = make_backup(root.path(), "legacy-backup", "library/a.md");
        #[cfg(unix)]
        {
            let outside = tempdir().unwrap();
            let outside_file = outside.path().join("outside.md");
            fs::write(&outside_file, "outside").unwrap();
            std::os::unix::fs::symlink(&outside_file, backup.join("library/link.md")).unwrap();
        }
        let entries = list(root.path()).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].id, "legacy-backup");
        assert_eq!(entries[0].original_path, "library/a.md");
        assert!(!entries[0].saved_at.is_empty());
    }
}
