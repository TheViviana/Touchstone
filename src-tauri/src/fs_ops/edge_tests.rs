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
        "STATE_INVALID"
    );
    assert_eq!(
        read_bytes(root.path(), "library/missing.bin")
            .unwrap_err()
            .code,
        "STATE_INVALID"
    );
    ensure_dir(root.path(), "notes/sub").unwrap();
    assert!(root.path().join("notes/sub").is_dir());
    assert_eq!(
        list(root.path(), "no-such-dir").unwrap_err().code,
        "STATE_INVALID"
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
        "STATE_INVALID"
    );
    write_atomic(root.path(), "library/source.md", "s").unwrap();
    let dir_error =
        move_file(root.path(), "library/source.md", "library/dir-target.md").unwrap_err();
    assert_eq!(dir_error.code, "STATE_INVALID");
    move_file(root.path(), "library/source.md", "archive/new/source.md").unwrap();
    assert!(root.path().join("archive/new/source.md").is_file());
    assert_eq!(
        move_to_trash(root.path(), "library/missing.md")
            .unwrap_err()
            .code,
        "STATE_INVALID"
    );

    let source_dir = tempdir().unwrap();
    let folder = source_dir.path().join("folder.md");
    fs::create_dir(&folder).unwrap();
    assert_eq!(
        store_original(root.path(), folder.to_str().unwrap(), "md")
            .unwrap_err()
            .code,
        "STATE_INVALID"
    );
    assert!(hash_file(root.path(), "library/dir-target.md").is_err());
}
