use crate::error::{AppError, ErrorCode};
use crate::workspace::{ensure_layout, resolve_inside};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

#[cfg(test)]
mod edge_tests;

#[derive(Debug, Serialize)]
pub struct WriteResult {
    pub hash: String,
    pub bytes: usize,
}

#[derive(Debug, Serialize)]
pub struct OriginalResult {
    pub path: String,
    pub sha256: String,
    pub created: bool,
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
            ErrorCode::FileNotFound,
            format!("文件不存在：{relative}"),
        ));
    }
    fs::read_to_string(path).map_err(|error| io_error(relative, error))
}

pub fn read_bytes(root: &Path, relative: &str) -> Result<Vec<u8>, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if !path.is_file() {
        return Err(AppError::new(
            ErrorCode::FileNotFound,
            format!("文件不存在：{relative}"),
        ));
    }
    fs::read(path).map_err(|error| io_error(relative, error))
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

    crate::atomic_file::write(&path, contents.as_bytes())?;

    let bytes = contents.len();
    let hash = sha256_bytes(contents.as_bytes());
    Ok(WriteResult { hash, bytes })
}

/// 二进制原子写。附件按内容寻址（`attachments/<sha256>.<ext>`），同路径即同字节，
/// 因此不保留旧版本备份，避免把每张图片都复制进 trash。
pub fn write_bytes(root: &Path, relative: &str, bytes: &[u8]) -> Result<WriteResult, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    crate::atomic_file::write(&path, bytes)?;

    Ok(WriteResult {
        hash: sha256_bytes(bytes),
        bytes: bytes.len(),
    })
}

/// 建目录走同一套路径守卫；导入临时目录与附件落盘都复用它。
pub fn ensure_dir(root: &Path, relative: &str) -> Result<(), AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    fs::create_dir_all(path)?;
    Ok(())
}

pub fn list(root: &Path, relative: &str) -> Result<Vec<Entry>, AppError> {
    ensure_layout(root)?;
    let directory = resolve_inside(root, relative)?;
    if !directory.is_dir() {
        return Err(AppError::new(
            ErrorCode::FileNotFound,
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
    match fs::metadata(&path) {
        Ok(metadata) => Ok(serde_json::json!({
            "exists": true,
            "isFile": metadata.is_file(),
            "isDir": metadata.is_dir(),
            "size": metadata.len(),
            "path": relative,
        })),
        // 新建笔记、首次落盘都先 stat：缺失是正常态，不是错误。
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(serde_json::json!({
            "exists": false,
            "isFile": false,
            "isDir": false,
            "size": 0,
            "path": relative,
        })),
        Err(error) => Err(io_error(relative, error)),
    }
}

/// 原子移动普通文件：目标已存在时先把旧目标备份进 trash，再用同一文件系统的 `rename`
/// 覆盖目标。发布链路的 temp → 正式文件走这里后，不再经 read/write 复制，也不会把
/// temp 再移入 trash 造成短时三份同内容副本。
pub fn move_file(root: &Path, from: &str, to: &str) -> Result<(), AppError> {
    ensure_layout(root)?;
    let source = resolve_inside(root, from)?;
    let destination = resolve_inside(root, to)?;
    if !source.is_file() {
        return Err(AppError::new(
            ErrorCode::FileNotFound,
            format!("文件不存在：{from}"),
        ));
    }
    if destination.is_dir() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("目标不是普通文件：{to}"),
        ));
    }
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)?;
    }
    if destination.exists() {
        let old = fs::read(&destination)?;
        backup(root, to, &old)?;
    }
    fs::rename(&source, &destination)?;
    Ok(())
}

pub fn move_to_trash(root: &Path, relative: &str) -> Result<String, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if !path.exists() {
        return Err(AppError::new(
            ErrorCode::FileNotFound,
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
    Ok(hex_lower(&hasher.finalize()))
}

fn valid_extension(extension: &str) -> bool {
    !extension.is_empty()
        && extension.len() <= 8
        && extension.chars().all(|item| item.is_ascii_alphanumeric())
}

/// 把用户选中的源文件只增不改地复制进 `inbox/originals/<sha256>.<ext>`。
/// 源路径是显式导入动作的输入；除此外不提供任何工作区外读取能力。
pub fn store_original(
    root: &Path,
    source: &str,
    extension: &str,
) -> Result<OriginalResult, AppError> {
    ensure_layout(root)?;
    if !valid_extension(extension) {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("非法原件扩展名：{extension}"),
        ));
    }

    let source_path = Path::new(source);
    let metadata = fs::symlink_metadata(source_path).map_err(|error| io_error(source, error))?;
    if metadata.file_type().is_symlink() {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("拒绝符号链接原件：{source}"),
        ));
    }
    if !metadata.is_file() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("原件不是普通文件：{source}"),
        ));
    }

    let originals = resolve_inside(root, "inbox/originals")?;
    let temp_path = originals.join(format!(".import-{}.tmp", uuid::Uuid::new_v4()));
    let mut input = File::open(source_path).map_err(|error| io_error(source, error))?;
    let mut output = File::create(&temp_path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 8192];
    loop {
        let read = input.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        output.write_all(&buffer[..read])?;
    }
    output.sync_all()?;
    drop(output);

    let sha256 = hex_lower(&hasher.finalize());
    let relative = format!("inbox/originals/{sha256}.{extension}");
    let target = resolve_inside(root, &relative)?;
    let created = if target.exists() {
        fs::remove_file(&temp_path)?;
        false
    } else {
        fs::rename(&temp_path, &target)?;
        true
    };
    let bytes = metadata.len();
    log::info!("original_stored {relative} {created} {bytes}B");
    Ok(OriginalResult {
        path: relative,
        sha256,
        created,
    })
}

fn backup(root: &Path, relative: &str, contents: &[u8]) -> Result<(), AppError> {
    let target = trash_path(root, relative)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    crate::atomic_file::write(&target, contents)?;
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
    hex_lower(&hasher.finalize())
}

/// sha2 0.11 取消了摘要的 `LowerHex` 实现，改为显式编码；保持与本机记录一致的 64 位小写十六进制。
fn hex_lower(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(DIGITS[(byte >> 4) as usize] as char);
        out.push(DIGITS[(byte & 0x0f) as usize] as char);
    }
    out
}

fn io_error(relative: &str, error: std::io::Error) -> AppError {
    if error.kind() == std::io::ErrorKind::NotFound {
        AppError::new(ErrorCode::FileNotFound, format!("文件不存在：{relative}"))
            .with_detail(error.to_string())
    } else {
        error.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::ensure_layout;
    use tempfile::tempdir;

    fn has_tmp_residue(dir: &Path) -> bool {
        let Ok(entries) = fs::read_dir(dir) else {
            return false;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                if has_tmp_residue(&path) {
                    return true;
                }
            } else if entry.file_name().to_string_lossy().contains(".tmp-") {
                return true;
            }
        }
        false
    }

    #[test]
    fn atomic_write_keeps_previous_content_in_trash() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        write_atomic(root.path(), "library/a.md", "old").unwrap();
        write_atomic(root.path(), "library/a.md", "new").unwrap();

        assert_eq!(read_text(root.path(), "library/a.md").unwrap(), "new");
        let trash_root = root.path().join(".touchstone/trash");
        let mut found = false;
        for entry in fs::read_dir(&trash_root).unwrap() {
            let entry = entry.unwrap();
            if entry.path().join("library/a.md").exists() {
                found = true;
            }
        }
        assert!(found, "旧版本必须进入 trash");
        assert!(
            !has_tmp_residue(root.path()),
            "原子写不得留下 .tmp- 临时文件"
        );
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
    fn read_bytes_returns_binary_content() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let bytes = [0_u8, 159, 146, 150];
        fs::write(root.path().join("library/bin.dat"), bytes).unwrap();
        assert_eq!(read_bytes(root.path(), "library/bin.dat").unwrap(), bytes);
        assert_eq!(
            read_bytes(root.path(), "library/missing.dat")
                .unwrap_err()
                .code,
            "FILE_NOT_FOUND"
        );
    }

    #[test]
    fn write_bytes_round_trips_binary_attachment() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let bytes = [0_u8, 159, 146, 150];

        let result = write_bytes(root.path(), "attachments/pic.png", &bytes).unwrap();

        assert_eq!(result.bytes, 4);
        assert_eq!(result.hash, sha256_bytes(&bytes));
        assert_eq!(
            read_bytes(root.path(), "attachments/pic.png").unwrap(),
            bytes
        );
        assert_eq!(
            write_bytes(root.path(), "attachments/../escape.png", &bytes)
                .unwrap_err()
                .code,
            "FILE_ESCAPE"
        );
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
    fn stat_reports_missing_file_as_absent() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let value = stat(root.path(), "library/missing.md").unwrap();
        assert_eq!(value["exists"], serde_json::json!(false));
        assert_eq!(value["size"], serde_json::json!(0));
    }

    #[test]
    fn missing_file_maps_to_file_not_found() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let error = hash_file(root.path(), "library/missing.md").unwrap_err();
        assert_eq!(error.code, "FILE_NOT_FOUND");
    }

    #[test]
    fn store_original_is_idempotent_and_hashes_content() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let source_dir = tempdir().unwrap();
        let source = source_dir.path().join("note.md");
        fs::write(&source, "Backup Notes\n").unwrap();

        let first = store_original(root.path(), source.to_str().unwrap(), "md").unwrap();
        let second = store_original(root.path(), source.to_str().unwrap(), "md").unwrap();

        assert!(first.created);
        assert!(!second.created);
        assert_eq!(first.path, second.path);
        assert_eq!(first.sha256, hash_file(root.path(), &first.path).unwrap());
        assert_eq!(
            read_text(root.path(), &first.path).unwrap(),
            "Backup Notes\n"
        );
        assert_eq!(
            fs::read_dir(root.path().join("inbox/originals"))
                .unwrap()
                .count(),
            1
        );
    }

    #[test]
    fn store_original_rejects_symlink_and_bad_extension() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let outside = tempdir().unwrap();
        let target = outside.path().join("note.md");
        fs::write(&target, "x").unwrap();
        let link = outside.path().join("link.md");
        std::os::unix::fs::symlink(&target, &link).unwrap();

        assert_eq!(
            store_original(root.path(), link.to_str().unwrap(), "md")
                .unwrap_err()
                .code,
            "FILE_ESCAPE"
        );
        assert_eq!(
            store_original(root.path(), target.to_str().unwrap(), "../md")
                .unwrap_err()
                .code,
            "FILE_ESCAPE"
        );
    }

    #[test]
    fn store_original_reports_missing_source() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let error = store_original(root.path(), "/missing/note.md", "md").unwrap_err();
        assert_eq!(error.code, "FILE_NOT_FOUND");
    }
    #[test]
    fn move_file_replaces_target_and_backs_up_old_content_once() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        write_atomic(root.path(), "custom-documents/a.json", "old").unwrap();
        write_atomic(root.path(), "custom-documents/a.json.tmp-1", "new").unwrap();

        move_file(
            root.path(),
            "custom-documents/a.json.tmp-1",
            "custom-documents/a.json",
        )
        .unwrap();

        assert_eq!(
            read_text(root.path(), "custom-documents/a.json").unwrap(),
            "new"
        );
        assert!(!root.path().join("custom-documents/a.json.tmp-1").exists());
        let trash_root = root.path().join(".touchstone/trash");
        let mut backups = 0;
        for entry in fs::read_dir(trash_root).unwrap() {
            if entry
                .unwrap()
                .path()
                .join("custom-documents/a.json")
                .exists()
            {
                backups += 1;
            }
        }
        assert_eq!(backups, 1);
        assert_eq!(
            move_file(
                root.path(),
                "custom-documents/missing.json",
                "custom-documents/b.json"
            )
            .unwrap_err()
            .code,
            "FILE_NOT_FOUND"
        );
    }
}
