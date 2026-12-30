//! 内置检索引擎的索引存储与近邻查询（ADR 0045）。
//!
//! 目录契约：`.touchstone/index/{manifest.json,chunks.jsonl,vectors.bin}`；
//! 写入走 `.touchstone/index.staging/` → 原子换名，旧索引备份为 `.touchstone/index.prev/`。
//! 所有路径固定在工作区内，命令不接受路径参数或任意 argv。

use crate::error::{AppError, ErrorCode};
use crate::workspace;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Instant, UNIX_EPOCH};

pub const INDEX_DIR: &str = ".touchstone/index";
pub const STAGING_DIR: &str = ".touchstone/index.staging";
pub const PREV_DIR: &str = ".touchstone/index.prev";
pub const STRATEGY: &str = "builtin-bm25-vector-rrf";
const MAX_TOP_K: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexManifestDoc {
    pub doc_id: String,
    #[serde(default)]
    pub note_id: Option<String>,
    pub title: String,
    pub content_hash: String,
    pub chunks: usize,
    pub tombstone: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexManifest {
    pub version: u32,
    pub index_version: String,
    pub model: String,
    pub dim: usize,
    pub chunk_count: usize,
    pub doc_count: usize,
    pub built_at: String,
    pub fingerprint: String,
    /// 切块配置指纹由 TS 计算；Rust 只负责原样保留（重写 manifest 时不能丢）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chunk_config: Option<String>,
    pub docs: Vec<IndexManifestDoc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
struct ChunkRef {
    id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RagIndexStatus {
    pub chunks: usize,
    pub dim: usize,
    pub index_version: String,
    pub model: String,
    pub built_at: String,
    pub doc_count: usize,
    pub drift: bool,
    pub loaded_fp: String,
    pub chunks_file_fp: String,
    pub strategy: String,
    pub last_error: Option<String>,
    pub load_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VectorHit {
    pub chunk_id: String,
    pub score: f32,
}

struct LoadedIndex {
    disk_fp: String,
    manifest: IndexManifest,
    chunk_ids: Vec<String>,
    vectors: Vec<f32>,
    load_ms: u64,
    last_error: Option<String>,
}

impl LoadedIndex {
    fn status(&self, drift: bool) -> RagIndexStatus {
        RagIndexStatus {
            chunks: self.chunk_ids.len(),
            dim: self.manifest.dim,
            index_version: self.manifest.index_version.clone(),
            model: self.manifest.model.clone(),
            built_at: self.manifest.built_at.clone(),
            doc_count: self.manifest.doc_count,
            drift,
            loaded_fp: self.disk_fp.clone(),
            chunks_file_fp: self.disk_fp.clone(),
            strategy: STRATEGY.to_string(),
            last_error: self.last_error.clone(),
            load_ms: self.load_ms,
        }
    }
}

static STATE: OnceLock<Mutex<Option<LoadedIndex>>> = OnceLock::new();

fn state() -> &'static Mutex<Option<LoadedIndex>> {
    STATE.get_or_init(|| Mutex::new(None))
}

fn empty_status(last_error: Option<String>) -> RagIndexStatus {
    RagIndexStatus {
        chunks: 0,
        dim: 0,
        index_version: String::new(),
        model: String::new(),
        built_at: String::new(),
        doc_count: 0,
        drift: false,
        loaded_fp: String::new(),
        chunks_file_fp: String::new(),
        strategy: STRATEGY.to_string(),
        last_error,
        load_ms: 0,
    }
}

fn mtime_nanos(path: &Path) -> u64 {
    fs::metadata(path)
        .ok()
        .and_then(|meta| meta.modified().ok())
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_nanos() as u64)
        .unwrap_or(0)
}

/// 磁盘指纹：manifest 内容 + 三个文件的大小与修改时间；避免每次状态查询都重读几百 MB 向量。
pub fn disk_fingerprint(dir: &Path) -> Option<String> {
    let manifest_path = dir.join("manifest.json");
    let chunks_path = dir.join("chunks.jsonl");
    let vectors_path = dir.join("vectors.bin");
    let manifest = fs::read(&manifest_path).ok()?;
    let mut hasher = Sha256::new();
    hasher.update(&manifest);
    for path in [&chunks_path, &vectors_path] {
        let meta = fs::metadata(path).ok()?;
        hasher.update(meta.len().to_le_bytes());
        hasher.update(mtime_nanos(path).to_le_bytes());
    }
    let digest = hasher.finalize();
    Some(
        digest
            .iter()
            .take(8)
            .map(|byte| format!("{byte:02x}"))
            .collect(),
    )
}

fn index_dir(root: &Path) -> PathBuf {
    root.join(INDEX_DIR)
}

fn staging_dir(root: &Path) -> Result<PathBuf, AppError> {
    let resolved = workspace::resolve_inside(root, STAGING_DIR)?;
    if resolved.exists() && !resolved.is_dir() {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            "Index staging path is not a directory; refusing to write",
        ));
    }
    Ok(resolved)
}

fn parse_manifest(raw: &str) -> Result<IndexManifest, AppError> {
    let manifest: IndexManifest = serde_json::from_str(raw).map_err(|error| {
        AppError::new(
            ErrorCode::IndexStale,
            format!("manifest is not valid JSON: {error}"),
        )
    })?;
    validate_manifest(&manifest)?;
    Ok(manifest)
}

pub fn validate_manifest(manifest: &IndexManifest) -> Result<(), AppError> {
    if manifest.version != 1 {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            format!("Unsupported index format version: {}", manifest.version),
        ));
    }
    // 空索引（撤回最后一篇文档后）是合法状态：块数为 0 时维度必须为 0；
    // 只要还有块，维度就必须在有效范围内。
    if manifest.dim > 16384 || (manifest.chunk_count > 0 && manifest.dim == 0) {
        return Err(AppError::new(
            ErrorCode::IndexDimMismatch,
            format!("Invalid vector dimension: {}", manifest.dim),
        ));
    }
    let total: usize = manifest.docs.iter().map(|doc| doc.chunks).sum();
    if total != manifest.chunk_count {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            format!(
                "manifest chunk count mismatch: chunkCount={} docs total={}",
                manifest.chunk_count, total
            ),
        ));
    }
    let active = manifest.docs.iter().filter(|doc| !doc.tombstone).count();
    if active != manifest.doc_count {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            format!(
                "manifest document count mismatch: docCount={} active docs={}",
                manifest.doc_count, active
            ),
        ));
    }
    Ok(())
}

fn read_chunks(path: &Path, expected: usize) -> Result<Vec<String>, AppError> {
    let text = fs::read_to_string(path).map_err(|error| {
        AppError::new(
            ErrorCode::IndexStale,
            format!("Failed to read chunks file: {error}"),
        )
    })?;
    let mut ids = Vec::with_capacity(expected);
    let mut seen = HashSet::new();
    for (line_no, line) in text.lines().enumerate() {
        if line.trim().is_empty() {
            continue;
        }
        let chunk: ChunkRef = serde_json::from_str(line).map_err(|error| {
            AppError::new(
                ErrorCode::IndexStale,
                format!("Invalid chunks.jsonl line {}: {error}", line_no + 1),
            )
        })?;
        if chunk.id.trim().is_empty() || !seen.insert(chunk.id.clone()) {
            return Err(AppError::new(
                ErrorCode::IndexStale,
                format!(
                    "chunks.jsonl line {} is missing an id or has a duplicate id",
                    line_no + 1
                ),
            ));
        }
        ids.push(chunk.id);
    }
    if ids.len() != expected {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            format!(
                "Chunk count mismatch: manifest={expected} chunks.jsonl={}",
                ids.len()
            ),
        ));
    }
    Ok(ids)
}

fn read_vectors(path: &Path, dim: usize, count: usize) -> Result<Vec<f32>, AppError> {
    let bytes = fs::read(path).map_err(|error| {
        AppError::new(
            ErrorCode::IndexStale,
            format!("Failed to read vectors file: {error}"),
        )
    })?;
    let expected = count
        .checked_mul(dim)
        .and_then(|value| value.checked_mul(4))
        .ok_or_else(|| AppError::new(ErrorCode::IndexStale, "Vector size overflow"))?;
    if bytes.len() != expected {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            format!(
                "Vector byte size mismatch: expected {expected}, actual {}",
                bytes.len()
            ),
        ));
    }
    let mut vectors = Vec::with_capacity(count * dim);
    for chunk in bytes.as_chunks::<4>().0 {
        vectors.push(f32::from_le_bytes(*chunk));
    }
    Ok(vectors)
}

fn load_from_dir(dir: &Path) -> Result<LoadedIndex, AppError> {
    let started = Instant::now();
    let manifest_raw = fs::read_to_string(dir.join("manifest.json")).map_err(|error| {
        AppError::new(
            ErrorCode::IndexStale,
            format!("Index missing or unreadable: {error}"),
        )
    })?;
    let manifest = parse_manifest(&manifest_raw)?;
    let chunk_ids = read_chunks(&dir.join("chunks.jsonl"), manifest.chunk_count)?;
    let vectors = read_vectors(&dir.join("vectors.bin"), manifest.dim, manifest.chunk_count)?;
    let disk_fp = disk_fingerprint(dir).ok_or_else(|| {
        AppError::new(
            ErrorCode::IndexStale,
            "Index fingerprint cannot be computed",
        )
    })?;
    if manifest.fingerprint.trim().is_empty() {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            "manifest is missing fingerprint",
        ));
    }
    Ok(LoadedIndex {
        disk_fp,
        manifest,
        chunk_ids,
        vectors,
        load_ms: started.elapsed().as_millis() as u64,
        last_error: None,
    })
}

/// 校验暂存目录并计算内容指纹（TS 不需要自己算指纹）。
fn validate_staging(staging: &Path) -> Result<IndexManifest, AppError> {
    let manifest_path = staging.join("manifest.json");
    let raw = fs::read_to_string(&manifest_path).map_err(|error| {
        AppError::new(
            ErrorCode::IndexStale,
            format!("Staged index is missing manifest: {error}"),
        )
    })?;
    let mut manifest = parse_manifest(&raw)?;
    let chunk_ids = read_chunks(&staging.join("chunks.jsonl"), manifest.chunk_count)?;
    let _vectors = read_vectors(
        &staging.join("vectors.bin"),
        manifest.dim,
        manifest.chunk_count,
    )?;
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    hasher.update(chunk_ids.join("\n").as_bytes());
    let vectors = fs::read(staging.join("vectors.bin"))?;
    hasher.update(&vectors);
    let digest = hasher.finalize();
    let fingerprint: String = digest
        .iter()
        .take(8)
        .map(|byte| format!("{byte:02x}"))
        .collect();
    if manifest.fingerprint.is_empty() {
        manifest.fingerprint = fingerprint.clone();
        let updated = serde_json::to_string_pretty(&manifest)
            .map_err(|error| AppError::new(ErrorCode::Internal, error.to_string()))?;
        crate::atomic_file::write(&manifest_path, updated.as_bytes())?;
    } else if manifest.fingerprint != fingerprint {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            format!(
                "manifest fingerprint does not match content: {} ≠ {}",
                manifest.fingerprint, fingerprint
            ),
        ));
    }
    Ok(manifest)
}

fn remove_dir_if_exists(path: &Path) -> Result<(), AppError> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_dir() => {
            fs::remove_dir_all(path)?;
            Ok(())
        }
        Ok(_) => Err(AppError::new(
            ErrorCode::IndexStale,
            format!("{} is not a directory; refusing to replace", path.display()),
        )),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.into()),
    }
}

/// 原子提交：校验暂存目录 → 旧索引改名备份 → 暂存改名为正式 → 加载；失败回滚旧索引。
pub fn commit_in(root: &Path) -> Result<RagIndexStatus, AppError> {
    let staging = staging_dir(root)?;
    if !staging.is_dir() {
        return Err(AppError::new(
            ErrorCode::IndexStale,
            "No staged index to commit (.touchstone/index.staging)",
        ));
    }
    validate_staging(&staging)?;
    let target = index_dir(root);
    let prev = root.join(PREV_DIR);
    remove_dir_if_exists(&prev)?;
    let had_old = target.is_dir();
    if had_old {
        fs::rename(&target, &prev)?;
    }
    if let Err(error) = fs::rename(&staging, &target) {
        if had_old {
            let _ = fs::rename(&prev, &target);
        }
        return Err(AppError::new(
            ErrorCode::Internal,
            format!("Index atomic swap failed: {error}"),
        ));
    }
    let started = Instant::now();
    match load_from_dir(&target) {
        Ok(loaded) => {
            let status = loaded.status(false);
            let (elapsed, chunks, dim, docs) = (
                started.elapsed().as_millis(),
                status.chunks,
                status.dim,
                status.doc_count,
            );
            log::info!("index_commit {chunks} {dim} {docs} {elapsed}ms");
            *state().lock().unwrap_or_else(|poison| poison.into_inner()) = Some(loaded);
            Ok(status)
        }
        Err(error) => {
            // 新索引加载失败：回滚旧索引，保证崩溃/坏索引后仍可用。
            let _ = remove_dir_if_exists(&target);
            if had_old {
                let _ = fs::rename(&prev, &target);
            }
            let _ = fs::rename(&target, &staging);
            log::warn!("索引提交失败已回滚：{}", error.code.as_str());
            Err(error)
        }
    }
}

fn current_status(root: &Path) -> RagIndexStatus {
    let dir = index_dir(root);
    let disk_fp = disk_fingerprint(&dir);
    let mut guard = state().lock().unwrap_or_else(|poison| poison.into_inner());
    match (&*guard, disk_fp) {
        (Some(loaded), Some(fp)) => loaded.status(fp != loaded.disk_fp),
        (Some(loaded), None) => {
            let mut status = loaded.status(true);
            status.last_error = Some("Index files are missing on disk".to_string());
            status
        }
        (None, None) => empty_status(None),
        (None, Some(_)) => match load_from_dir(&dir) {
            Ok(loaded) => {
                let status = loaded.status(false);
                *guard = Some(loaded);
                status
            }
            Err(error) => empty_status(Some(error.message)),
        },
    }
}

pub fn status_in(root: &Path) -> RagIndexStatus {
    current_status(root)
}

pub fn reload_in(root: &Path) -> Result<RagIndexStatus, AppError> {
    let dir = index_dir(root);
    match load_from_dir(&dir) {
        Ok(loaded) => {
            let status = loaded.status(false);
            let (loaded_ms, chunks, dim) = (loaded.load_ms, status.chunks, status.dim);
            log::info!("index_reload {chunks} {dim} {loaded_ms}ms");
            *state().lock().unwrap_or_else(|poison| poison.into_inner()) = Some(loaded);
            Ok(status)
        }
        Err(error) => {
            log::warn!("索引重载失败：{}", error.code.as_str());
            let mut guard = state().lock().unwrap_or_else(|poison| poison.into_inner());
            if let Some(loaded) = guard.as_mut() {
                loaded.last_error = Some(error.message.clone());
            }
            Err(error)
        }
    }
}

fn cosine_dot(vectors: &[f32], base: usize, query: &[f32], dim: usize) -> f32 {
    let mut sum = 0.0f32;
    for index in 0..dim {
        sum += vectors[base + index] * query[index];
    }
    sum
}

/// 平坦余弦近邻：向量写入前已归一化，查询向量同样归一化，因此点积即余弦相似度。
pub fn search_in(root: &Path, query: &[f32], top_k: usize) -> Result<Vec<VectorHit>, AppError> {
    if top_k == 0 || top_k > MAX_TOP_K {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("top_k must be between 1 and {MAX_TOP_K}"),
        ));
    }
    let status = current_status(root);
    if status.chunks == 0 {
        return Ok(Vec::new());
    }
    let guard = state().lock().unwrap_or_else(|poison| poison.into_inner());
    let loaded = guard
        .as_ref()
        .ok_or_else(|| AppError::new(ErrorCode::IndexNotLoaded, "Index is not loaded"))?;
    if loaded.manifest.dim != query.len() {
        return Err(AppError::new(
            ErrorCode::IndexDimMismatch,
            format!(
                "Query dimension mismatch: index has {} dims, query has {} dims",
                loaded.manifest.dim,
                query.len()
            ),
        ));
    }
    let started = Instant::now();
    let dim = loaded.manifest.dim;
    let mut scored: Vec<(usize, f32)> = Vec::with_capacity(loaded.chunk_ids.len());
    for position in 0..loaded.chunk_ids.len() {
        let score = cosine_dot(&loaded.vectors, position * dim, query, dim);
        scored.push((position, score));
    }
    scored.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let hits: Vec<VectorHit> = scored
        .into_iter()
        .take(top_k)
        .map(|(position, score)| VectorHit {
            chunk_id: loaded.chunk_ids[position].clone(),
            score,
        })
        .collect();
    let (elapsed, hit_count) = (started.elapsed().as_millis(), hits.len());
    log::info!("index_search top_k={top_k} hits={hit_count} {elapsed}ms");
    Ok(hits)
}

#[cfg(test)]
pub fn clear_state() {
    *state().lock().unwrap_or_else(|poison| poison.into_inner()) = None;
}

#[cfg(test)]
mod tests;
