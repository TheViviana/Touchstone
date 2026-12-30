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

fn placeholder_path(path: &Path) -> Option<PathBuf> {
    let name = path.file_name().and_then(|value| value.to_str())?;
    let candidate = path.with_file_name(format!(".{name}.icloud"));
    candidate.is_file().then_some(candidate)
}

fn placeholder_error(relative: &str) -> AppError {
    AppError::new(
        ErrorCode::FilePlaceholder,
        format!(
            "File has not been downloaded from iCloud. Download it in Finder and try again: {relative}"
        ),
    )
}

fn decode_utf8_text(relative: &str, bytes: Vec<u8>) -> Result<String, AppError> {
    let text = String::from_utf8(bytes).map_err(|_| {
        AppError::new(
            ErrorCode::InvalidInput,
            format!("File is not UTF-8 text. Convert the encoding and try again: {relative}"),
        )
    })?;
    Ok(match text.strip_prefix('\u{feff}') {
        Some(rest) => rest.to_string(),
        None => text,
    })
}

pub fn read_text(root: &Path, relative: &str) -> Result<String, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if !path.is_file() {
        if placeholder_path(&path).is_some() {
            return Err(placeholder_error(relative));
        }
        return Err(AppError::new(
            ErrorCode::FileNotFound,
            format!("File not found: {relative}"),
        ));
    }
    let bytes = fs::read(&path).map_err(|error| io_error(relative, error))?;
    decode_utf8_text(relative, bytes)
}

pub fn read_bytes(root: &Path, relative: &str) -> Result<Vec<u8>, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if !path.is_file() {
        if placeholder_path(&path).is_some() {
            return Err(placeholder_error(relative));
        }
        return Err(AppError::new(
            ErrorCode::FileNotFound,
            format!("File not found: {relative}"),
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
    sync_note_derived(root, relative);

    let bytes = contents.len();
    let hash = sha256_bytes(contents.as_bytes());
    Ok(WriteResult { hash, bytes })
}

/// 笔记落盘/移动/删除后按单文件增量收敛 `notes` 与 `note_versions`（ADR 0074）。
/// 同步失败只告警，不阻断写入；下次启动自动对账会兜底修复。
fn sync_note_derived(root: &Path, relative: &str) {
    if let Err(error) = crate::db::sync_path(root, relative) {
        log::warn!(
            "笔记派生库同步失败（将在下次启动对账修复）：{relative} {}",
            error.message
        );
    }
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
            format!("Directory not found: {relative}"),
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
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            if placeholder_path(&path).is_some() {
                return Err(placeholder_error(relative));
            }
            Ok(serde_json::json!({
                "exists": false,
                "isFile": false,
                "isDir": false,
                "size": 0,
                "path": relative,
            }))
        }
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
            format!("File not found: {from}"),
        ));
    }
    if destination.is_dir() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Target is not a regular file: {to}"),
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
    sync_note_derived(root, from);
    sync_note_derived(root, to);
    Ok(())
}

pub fn move_to_trash(root: &Path, relative: &str) -> Result<String, AppError> {
    ensure_layout(root)?;
    let path = resolve_inside(root, relative)?;
    if !path.exists() {
        return Err(AppError::new(
            ErrorCode::FileNotFound,
            format!("File not found: {relative}"),
        ));
    }
    let target = trash_path(root, relative)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&path, &target)?;
    sync_note_derived(root, relative);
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
            format!("Invalid original file extension: {extension}"),
        ));
    }

    let source_path = Path::new(source);
    let metadata = fs::symlink_metadata(source_path).map_err(|error| io_error(source, error))?;
    if metadata.file_type().is_symlink() {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("Refusing symlinked original file: {source}"),
        ));
    }
    if !metadata.is_file() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Original is not a regular file: {source}"),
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
        AppError::new(
            ErrorCode::FileNotFound,
            format!("File not found: {relative}"),
        )
        .with_detail(error.to_string())
    } else if crate::error::is_eloop_error(&error) {
        AppError::new(
            ErrorCode::FileEscape,
            format!("Symlink loop; cannot resolve path: {relative}"),
        )
        .with_detail(error.to_string())
    } else if crate::error::is_enametoolong_error(&error) {
        AppError::new(
            ErrorCode::InvalidInput,
            format!("Path too long: {relative}"),
        )
        .with_detail(error.to_string())
    } else if crate::error::is_enospc_error(&error) {
        AppError::new(
            ErrorCode::DiskFull,
            format!("Insufficient disk space: {relative}"),
        )
        .with_detail(error.to_string())
    } else {
        error.into()
    }
}

#[cfg(test)]
#[cfg(test)]
mod tests;
