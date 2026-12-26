use super::*;
use crate::workspace::ensure_layout;
use tempfile::tempdir;

#[test]
fn helpers_cover_missing_paths_nested_dirs_and_error_mapping() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();

    assert_eq!(
        read_text(root.path(), "library/missing.md")
            .unwrap_err()
            .code,
        "FILE_NOT_FOUND"
    );
    assert_eq!(
        read_bytes(root.path(), "library/missing.bin")
            .unwrap_err()
            .code,
        "FILE_NOT_FOUND"
    );
    ensure_dir(root.path(), "notes/sub").unwrap();
    assert!(root.path().join("notes/sub").is_dir());
    assert_eq!(
        list(root.path(), "no-such-dir").unwrap_err().code,
        "FILE_NOT_FOUND"
    );

    write_atomic(root.path(), "notes/deep/a.md", "x").unwrap();
    assert_eq!(
        stat(root.path(), "notes/deep/a.md").unwrap()["isFile"],
        true
    );
    write_bytes(root.path(), "attachments/deep/p.bin", &[1, 2]).unwrap();
    assert!(root.path().join("attachments/deep/p.bin").is_file());

    fs::create_dir(root.path().join("library/dir-target.md")).unwrap();
    assert_eq!(
        move_file(
            root.path(),
            "library/dir-target.md",
            "library/dir-target.md"
        )
        .unwrap_err()
        .code,
        "FILE_NOT_FOUND"
    );
    write_atomic(root.path(), "library/source.md", "s").unwrap();
    let dir_error =
        move_file(root.path(), "library/source.md", "library/dir-target.md").unwrap_err();
    assert_eq!(dir_error.code, "INVALID_INPUT");
    move_file(root.path(), "library/source.md", "archive/new/source.md").unwrap();
    assert!(root.path().join("archive/new/source.md").is_file());
    assert_eq!(
        move_to_trash(root.path(), "library/missing.md")
            .unwrap_err()
            .code,
        "FILE_NOT_FOUND"
    );

    let source_dir = tempdir().unwrap();
    let folder = source_dir.path().join("folder.md");
    fs::create_dir(&folder).unwrap();
    assert_eq!(
        store_original(root.path(), folder.to_str().unwrap(), "md")
            .unwrap_err()
            .code,
        "INVALID_INPUT"
    );
    assert!(hash_file(root.path(), "library/dir-target.md").is_err());
}

#[test]
fn reads_empty_file_as_empty_string() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    write_atomic(root.path(), "library/empty.md", "").unwrap();
    assert_eq!(read_text(root.path(), "library/empty.md").unwrap(), "");
    assert!(read_bytes(root.path(), "library/empty.md")
        .unwrap()
        .is_empty());
}

#[cfg(unix)]
#[test]
fn read_only_directory_write_maps_to_file_read_only() {
    use std::os::unix::fs::PermissionsExt;
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let read_only = root.path().join("library/read-only");
    fs::create_dir_all(&read_only).unwrap();
    fs::set_permissions(&read_only, fs::Permissions::from_mode(0o555)).unwrap();

    let error = write_atomic(root.path(), "library/read-only/new.md", "x").unwrap_err();
    assert_eq!(error.code, "FILE_READ_ONLY");

    fs::set_permissions(&read_only, fs::Permissions::from_mode(0o755)).unwrap();
}
