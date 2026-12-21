use crate::error::AppError;
use crate::workspace::{ensure_layout, resolve_inside};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

#[derive(Debug, Serialize)]
pub struct WriteResult {
    pub hash: String,
    pub bytes: usize,
}

#[derive(Debug, Serialize)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub kind: String,
    pub size: u64,
}

pub fn read_text(root: &Path, relative: &str) -> Result<String, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if !path.is_file() {
        return Err(AppError::new(
            "STATE_INVALID",
            format!("文件不存在：{relative}"),
        ));
    }
    fs::read_to_string(path).map_err(|error| io_error(relative, error))
}

pub fn write_atomic(root: &Path, relative: &str, contents: &str) -> Result<WriteResult, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    if path.exists() {
        let old = fs::read(&path)?;
        backup(root, relative, &old)?;
    }

    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| AppError::new("FILE_ESCAPE", "非法文件名"))?;
    let temp_name = format!(".{}.tmp-{}", file_name, uuid::Uuid::new_v4());
    let temp_path = path.with_file_name(temp_name);

    fs::write(&temp_path, contents.as_bytes())?;
    File::open(&temp_path)?.sync_all()?;
    fs::rename(&temp_path, &path)?;

    let bytes = contents.len();
    let hash = sha256_bytes(contents.as_bytes());
    Ok(WriteResult { hash, bytes })
}

pub fn list(root: &Path, relative: &str) -> Result<Vec<Entry>, AppError> {
    ensure_layout(root)?;
    let directory = resolve_inside(root, relative)?;
    if !directory.is_dir() {
        return Err(AppError::new(
            "STATE_INVALID",
            format!("目录不存在：{relative}"),
        ));
    }

    let root_canonical = root.canonicalize()?;
    let mut entries = Vec::new();
    for item in fs::read_dir(directory)? {
        let item = item?;
        let metadata = item.metadata()?;
        let name = item.file_name().to_string_lossy().to_string();
        let full = item.path();
        let path = full
            .strip_prefix(&root_canonical)
            .unwrap_or(full.as_path())
            .to_string_lossy()
            .replace('\\', "/");

        entries.push(Entry {
            name,
            path,
            kind: if metadata.is_dir() { "dir" } else { "file" }.to_string(),
            size: metadata.len(),
        });
    }
    entries.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(entries)
}

pub fn stat(root: &Path, relative: &str) -> Result<serde_json::Value, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    let metadata = fs::metadata(&path).map_err(|error| io_error(relative, error))?;
    Ok(serde_json::json!({
        "exists": true,
        "isFile": metadata.is_file(),
        "isDir": metadata.is_dir(),
        "size": metadata.len(),
        "path": relative,
    }))
}

pub fn move_to_trash(root: &Path, relative: &str) -> Result<String, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if !path.exists() {
        return Err(AppError::new(
            "STATE_INVALID",
            format!("文件不存在：{relative}"),
        ));
    }
    let target = trash_path(root, relative)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&path, &target)?;
    Ok(target.to_string_lossy().to_string())
}

pub fn hash_file(root: &Path, relative: &str) -> Result<String, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    let mut file = File::open(path).map_err(|error| io_error(relative, error))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 8192];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn backup(root: &Path, relative: &str, contents: &[u8]) -> Result<(), AppError> {
    let target = trash_path(root, relative)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(target, contents)?;
    Ok(())
}

fn trash_path(root: &Path, relative: &str) -> Result<PathBuf, AppError> {
    let stamp = chrono::Local::now().format("%Y%m%dT%H%M%S%3f");
    let unique = &uuid::Uuid::new_v4().to_string()[..8];
    Ok(root
        .join(".touchstone/trash")
        .join(format!("{stamp}-{unique}"))
        .join(relative))
}

fn sha256_bytes(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    format!("{:x}", hasher.finalize())
}

fn io_error(relative: &str, error: std::io::Error) -> AppError {
    if error.kind() == std::io::ErrorKind::NotFound {
        AppError::new("STATE_INVALID", format!("文件不存在：{relative}"))
    } else {
        error.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::ensure_layout;
    use tempfile::tempdir;

    #[test]
    fn atomic_write_keeps_previous_content_in_trash() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        write_atomic(root.path(), "library/a.md", "old").unwrap();
        write_atomic(root.path(), "library/a.md", "new").unwrap();

        assert_eq!(read_text(root.path(), "library/a.md").unwrap(), "new");
        let trash_root = root.path().join(".touchstone/trash");
        let mut found = false;
        for entry in fs::read_dir(trash_root).unwrap() {
            let entry = entry.unwrap();
            if entry.path().join("library/a.md").exists() {
                found = true;
            }
        }
        assert!(found, "旧版本必须进入 trash");
    }

    #[test]
    fn hash_matches_content() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let result = write_atomic(root.path(), "library/a.md", "abc").unwrap();
        assert_eq!(result.hash, hash_file(root.path(), "library/a.md").unwrap());
        assert_eq!(result.bytes, 3);
    }

    #[test]
    fn list_is_sorted() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        write_atomic(root.path(), "library/b.md", "b").unwrap();
        write_atomic(root.path(), "library/a.md", "a").unwrap();
        let entries = list(root.path(), "library").unwrap();
        assert_eq!(entries.first().unwrap().name, "a.md");
    }

    #[test]
    fn path_escape_is_rejected() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        assert_eq!(
            read_text(root.path(), "../escape.md").unwrap_err().code,
            "FILE_ESCAPE"
        );
        assert_eq!(
            write_atomic(root.path(), "../escape.md", "x")
                .unwrap_err()
                .code,
            "FILE_ESCAPE"
        );
    }

    #[test]
    fn move_to_trash_removes_file_and_keeps_copy() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        write_atomic(root.path(), "library/a.md", "old").unwrap();

        let target = move_to_trash(root.path(), "library/a.md").unwrap();
        assert!(!root.path().join("library/a.md").exists());
        assert!(root.path().join(target).exists());
    }

    #[test]
    fn stat_reports_missing_file_as_error() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        assert_eq!(
            stat(root.path(), "library/missing.md").unwrap_err().code,
            "STATE_INVALID"
        );
    }

    #[test]
    fn missing_file_maps_to_state_invalid() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let error = hash_file(root.path(), "library/missing.md").unwrap_err();
        assert_eq!(error.code, "STATE_INVALID");
    }
}
