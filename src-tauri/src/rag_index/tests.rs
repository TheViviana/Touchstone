use super::*;
use std::sync::Mutex as TestMutex;
use tempfile::tempdir;

static SERIAL: TestMutex<()> = TestMutex::new(());

fn write_staging(root: &Path, ids: &[&str], vectors: &[f32], dim: usize) {
    let staging = root.join(STAGING_DIR);
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).unwrap();
    let docs = if ids.is_empty() {
        Vec::new()
    } else {
        vec![IndexManifestDoc {
            doc_id: "doc-1".into(),
            note_id: Some("note-1".into()),
            title: "笔记.md".into(),
            content_hash: "h1".into(),
            chunks: ids.len(),
            tombstone: false,
        }]
    };
    let manifest = IndexManifest {
        version: 1,
        index_version: "1".into(),
        model: "m".into(),
        dim,
        chunk_count: ids.len(),
        doc_count: docs.len(),
        built_at: "2026-12-24T00:00:00.000Z".into(),
        fingerprint: String::new(),
        chunk_config: None,
        docs,
    };
    fs::write(
        staging.join("manifest.json"),
        serde_json::to_string_pretty(&manifest).unwrap(),
    )
    .unwrap();
    let lines: Vec<String> = ids
        .iter()
        .map(|id| {
            serde_json::to_string(&ChunkRef {
                id: (*id).to_string(),
            })
            .unwrap()
        })
        .collect();
    fs::write(staging.join("chunks.jsonl"), lines.join("\n")).unwrap();
    let mut bytes = Vec::new();
    for value in vectors {
        bytes.extend_from_slice(&value.to_le_bytes());
    }
    fs::write(staging.join("vectors.bin"), bytes).unwrap();
}

#[test]
fn empty_index_commits_and_searches_empty() {
    // 撤回最后一篇文档后 TS 会提交 chunks=0/doc=0/dim=0 的空索引，Rust 必须接受。
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    write_staging(root.path(), &[], &[], 0);
    let status = commit_in(root.path()).unwrap();
    assert_eq!(status.chunks, 0);
    assert_eq!(status.dim, 0);
    assert_eq!(status.doc_count, 0);
    assert!(!status.drift);
    assert!(status.last_error.is_none());
    let hits = search_in(root.path(), &[1.0, 0.0], 2).unwrap();
    assert!(hits.is_empty());
}

#[test]
fn validate_manifest_rejects_zero_dim_only_when_chunks_exist() {
    let mut manifest = IndexManifest {
        version: 1,
        index_version: "1".into(),
        model: "m".into(),
        dim: 0,
        chunk_count: 0,
        doc_count: 0,
        built_at: "t".into(),
        fingerprint: "fp".into(),
        chunk_config: None,
        docs: Vec::new(),
    };
    assert!(validate_manifest(&manifest).is_ok());
    manifest.chunk_count = 1;
    manifest.doc_count = 1;
    manifest.docs.push(IndexManifestDoc {
        doc_id: "doc-1".into(),
        note_id: None,
        title: "t.md".into(),
        content_hash: "h".into(),
        chunks: 1,
        tombstone: false,
    });
    assert!(validate_manifest(&manifest).is_err());
}

#[test]
fn manifest_rewrite_preserves_chunk_config() {
    // Rust 在补指纹时会重写 manifest.json；切块配置指纹由 TS 计算，重写不能丢。
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    write_staging(root.path(), &["a"], &[1.0, 0.0], 2);
    let staging_manifest = root.path().join(STAGING_DIR).join("manifest.json");
    let raw = fs::read_to_string(&staging_manifest).unwrap();
    let mut value: serde_json::Value = serde_json::from_str(&raw).unwrap();
    value["chunkConfig"] = serde_json::json!("cfg-1");
    fs::write(
        &staging_manifest,
        serde_json::to_string_pretty(&value).unwrap(),
    )
    .unwrap();

    commit_in(root.path()).unwrap();

    let saved: serde_json::Value = serde_json::from_str(
        &fs::read_to_string(root.path().join(INDEX_DIR).join("manifest.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(saved["chunkConfig"], serde_json::json!("cfg-1"));
}

#[test]
fn empty_index_status_is_zero() {
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    let status = status_in(root.path());
    assert_eq!(status.chunks, 0);
    assert_eq!(status.dim, 0);
    assert!(!status.drift);
    assert!(status.last_error.is_none());
    assert_eq!(status.strategy, STRATEGY);
}

#[test]
fn commit_loads_index_and_search_returns_nearest() {
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    write_staging(root.path(), &["a", "b"], &[1.0, 0.0, 0.0, 1.0], 2);
    let status = commit_in(root.path()).unwrap();
    assert_eq!(status.chunks, 2);
    assert_eq!(status.dim, 2);
    assert!(!status.drift);
    let index_dir = root.path().join(INDEX_DIR);
    assert!(index_dir.is_dir());
    let leftovers: Vec<String> = fs::read_dir(&index_dir)
        .unwrap()
        .filter_map(Result::ok)
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| name.contains(".tmp-"))
        .collect();
    assert!(
        leftovers.is_empty(),
        "manifest 不应残留临时文件：{leftovers:?}"
    );
    let manifest: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(index_dir.join("manifest.json")).unwrap())
            .unwrap();
    assert!(!manifest["fingerprint"]
        .as_str()
        .unwrap_or_default()
        .is_empty());
    let hits = search_in(root.path(), &[0.0, 1.0], 2).unwrap();
    assert_eq!(hits.len(), 2);
    assert_eq!(hits[0].chunk_id, "b");
    assert!((hits[0].score - 1.0).abs() < 1e-5);
}

#[test]
fn commit_rejects_bad_staging_and_keeps_old_index() {
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    write_staging(root.path(), &["a"], &[1.0, 0.0], 2);
    commit_in(root.path()).unwrap();
    let old_fp = status_in(root.path()).loaded_fp;

    // 坏暂存：向量字节数与 manifest 不符
    write_staging(root.path(), &["a", "b"], &[1.0, 0.0], 2);
    let error = commit_in(root.path()).unwrap_err();
    assert_eq!(error.code, "INDEX_STALE");
    let status = status_in(root.path());
    assert_eq!(status.loaded_fp, old_fp);
    assert_eq!(status.chunks, 1);

    // 没有暂存目录同样拒绝
    fs::remove_dir_all(root.path().join(STAGING_DIR)).unwrap();
    assert!(commit_in(root.path()).is_err());
}

#[test]
fn manifest_validation_rejects_inconsistent_counts() {
    let mut manifest = IndexManifest {
        version: 1,
        index_version: "1".into(),
        model: "m".into(),
        dim: 4,
        chunk_count: 2,
        doc_count: 1,
        built_at: "t".into(),
        fingerprint: "fp".into(),
        chunk_config: None,
        docs: vec![IndexManifestDoc {
            doc_id: "d".into(),
            note_id: None,
            title: "t".into(),
            content_hash: "h".into(),
            chunks: 1,
            tombstone: false,
        }],
    };
    assert!(validate_manifest(&manifest).is_err());
    manifest.chunk_count = 1;
    manifest.doc_count = 2;
    assert!(validate_manifest(&manifest).is_err());
    manifest.doc_count = 1;
    manifest.version = 2;
    assert!(validate_manifest(&manifest).is_err());
    manifest.version = 1;
    manifest.dim = 0;
    assert!(validate_manifest(&manifest).is_err());
    manifest.dim = 4;
    assert!(validate_manifest(&manifest).is_ok());
}

#[test]
fn chunks_validation_rejects_duplicate_or_short() {
    let dir = tempdir().unwrap();
    fs::write(
        dir.path().join("chunks.jsonl"),
        "{\"id\":\"a\"}\n{\"id\":\"a\"}\n",
    )
    .unwrap();
    assert!(read_chunks(&dir.path().join("chunks.jsonl"), 2).is_err());
    fs::write(dir.path().join("chunks.jsonl"), "{\"id\":\"a\"}\n").unwrap();
    assert!(read_chunks(&dir.path().join("chunks.jsonl"), 2).is_err());
    fs::write(dir.path().join("chunks.jsonl"), "not-json\n").unwrap();
    assert!(read_chunks(&dir.path().join("chunks.jsonl"), 1).is_err());
    fs::write(dir.path().join("chunks.jsonl"), "{\"id\":\"a\"}\n\n").unwrap();
    assert_eq!(
        read_chunks(&dir.path().join("chunks.jsonl"), 1).unwrap(),
        vec!["a"]
    );
}

#[test]
fn drift_detected_and_reload_clears_it() {
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    write_staging(root.path(), &["a"], &[1.0, 0.0], 2);
    commit_in(root.path()).unwrap();
    // 修改磁盘上的向量文件（大小变化）→ 漂移
    let vectors = root.path().join(INDEX_DIR).join("vectors.bin");
    let mut bytes = fs::read(&vectors).unwrap();
    bytes.extend_from_slice(&0.5f32.to_le_bytes());
    fs::write(&vectors, bytes).unwrap();
    assert!(status_in(root.path()).drift);
    // reload 读取坏文件失败，旧内存索引保留且记录 last_error/drift
    assert!(reload_in(root.path()).is_err());
    let after = status_in(root.path());
    assert!(after.last_error.is_some());
    // 恢复文件后 reload 成功
    write_staging(root.path(), &["a"], &[0.0, 1.0], 2);
    commit_in(root.path()).unwrap();
    let reloaded = reload_in(root.path()).unwrap();
    assert!(!reloaded.drift);
}

#[test]
fn search_validates_topk_and_dimension() {
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    assert!(search_in(root.path(), &[1.0], 0).is_err());
    assert!(search_in(root.path(), &[1.0], 201).is_err());
    assert!(search_in(root.path(), &[1.0], 5).unwrap().is_empty());
    write_staging(root.path(), &["a"], &[1.0, 0.0], 2);
    commit_in(root.path()).unwrap();
    let error = search_in(root.path(), &[1.0], 5).unwrap_err();
    assert!(error.message.contains("dimension mismatch"));
    assert_eq!(search_in(root.path(), &[1.0, 0.0], 5).unwrap().len(), 1);
}

#[test]
fn commit_without_fingerprint_computes_one_and_custom_fingerprint_must_match() {
    let _lock = SERIAL.lock().unwrap();
    clear_state();
    let root = tempdir().unwrap();
    write_staging(root.path(), &["a"], &[1.0, 0.0], 2);
    let status = commit_in(root.path()).unwrap();
    assert_eq!(status.chunks, 1);
    let manifest_raw =
        fs::read_to_string(root.path().join(INDEX_DIR).join("manifest.json")).unwrap();
    assert!(!manifest_raw.contains("\"fingerprint\": \"\""));

    write_staging(root.path(), &["a"], &[1.0, 0.0], 2);
    let manifest_path = root.path().join(STAGING_DIR).join("manifest.json");
    let mut manifest: IndexManifest =
        serde_json::from_str(&fs::read_to_string(&manifest_path).unwrap()).unwrap();
    manifest.fingerprint = "deadbeefdeadbeef".into();
    fs::write(&manifest_path, serde_json::to_string(&manifest).unwrap()).unwrap();
    let error = commit_in(root.path()).unwrap_err();
    assert!(error.message.contains("fingerprint"));
}

#[test]
fn disk_fingerprint_returns_none_when_missing() {
    let dir = tempdir().unwrap();
    assert!(disk_fingerprint(dir.path()).is_none());
}

#[test]
fn staging_and_manifest_error_paths_are_reported() {
    let root = tempdir().unwrap();
    fs::create_dir_all(root.path().join(".touchstone")).unwrap();
    // 暂存路径是普通文件而不是目录时拒绝提交。
    fs::write(root.path().join(STAGING_DIR), b"not-a-dir").unwrap();
    let error = commit_in(root.path()).unwrap_err();
    assert_eq!(error.code, "INDEX_STALE");
    fs::remove_file(root.path().join(STAGING_DIR)).unwrap();

    // 暂存目录缺少 manifest。
    fs::create_dir_all(root.path().join(STAGING_DIR)).unwrap();
    assert!(validate_staging(&root.path().join(STAGING_DIR)).is_err());

    // manifest 不是合法 JSON。
    fs::write(root.path().join(STAGING_DIR).join("manifest.json"), "{oops").unwrap();
    assert!(parse_manifest("{oops").is_err());
    assert!(validate_staging(&root.path().join(STAGING_DIR)).is_err());

    // 索引目录缺少 fingerprint 或文件不可读时返回 INDEX_STALE。
    let missing = tempdir().unwrap();
    assert!(load_from_dir(&missing.path().join("nope")).is_err());
    fs::create_dir_all(missing.path().join("idx")).unwrap();
    let manifest = IndexManifest {
        version: 1,
        index_version: "1".into(),
        model: "m".into(),
        dim: 2,
        chunk_count: 1,
        doc_count: 1,
        built_at: "t".into(),
        fingerprint: String::new(),
        chunk_config: None,
        docs: vec![IndexManifestDoc {
            doc_id: "d".into(),
            note_id: None,
            title: "t".into(),
            content_hash: "h".into(),
            chunks: 1,
            tombstone: false,
        }],
    };
    fs::write(
        missing.path().join("idx").join("manifest.json"),
        serde_json::to_string(&manifest).unwrap(),
    )
    .unwrap();
    assert!(load_from_dir(&missing.path().join("idx")).is_err());
    assert!(remove_dir_if_exists(&missing.path().join("idx")).is_ok());
    fs::write(missing.path().join("file"), b"x").unwrap();
    assert!(remove_dir_if_exists(&missing.path().join("file")).is_err());
}
