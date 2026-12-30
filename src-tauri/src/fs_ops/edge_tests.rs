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

#[test]
fn utf8_bom_is_stripped_and_gbk_is_rejected_with_human_message() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let bom_content = "\u{feff}---\ntitle: BOM\n---\n正文";
    write_bytes(root.path(), "library/bom.md", bom_content.as_bytes()).unwrap();
    let text = read_text(root.path(), "library/bom.md").unwrap();
    assert!(!text.starts_with('\u{feff}'));
    assert!(text.starts_with("---\ntitle: BOM\n---"));

    write_bytes(root.path(), "library/gbk.md", &[0xc4, 0xe3, 0xba, 0xc3]).unwrap();
    let error = read_text(root.path(), "library/gbk.md").unwrap_err();
    assert_eq!(error.code, "INVALID_INPUT");
    assert!(error
        .message
        .contains("File is not UTF-8 text. Convert the encoding and try again"));
    assert!(!error.message.contains("stream did not contain"));
}

#[cfg(unix)]
#[test]
fn symlink_loop_maps_to_file_escape_without_hanging() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let loop_path = root.path().join("library/loop");
    std::os::unix::fs::symlink("loop", &loop_path).unwrap();

    assert_eq!(
        read_text(root.path(), "library/loop").unwrap_err().code,
        "FILE_ESCAPE"
    );
    assert_eq!(
        stat(root.path(), "library/loop").unwrap_err().code,
        "FILE_ESCAPE"
    );
    assert_eq!(
        crate::workspace::resolve_inside(root.path(), "library/loop")
            .unwrap_err()
            .code,
        "FILE_ESCAPE"
    );
}

#[cfg(unix)]
#[test]
fn overlong_path_segment_reports_path_too_long() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let long_name = format!("{}.md", "a".repeat(300));
    let relative = format!("library/{long_name}");
    let write_error = write_atomic(root.path(), &relative, "x").unwrap_err();
    assert_eq!(write_error.code, "INVALID_INPUT");
    assert!(write_error.message.contains("Path too long"));
    let read_error = read_text(root.path(), &relative).unwrap_err();
    assert_eq!(read_error.code, "INVALID_INPUT");
    assert!(read_error.message.contains("Path too long"));
}

#[test]
fn write_atomic_maps_injected_enospc_to_disk_full_and_keeps_old_content() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    write_atomic(root.path(), "library/disk.md", "old").unwrap();
    let error =
        crate::atomic_file::with_failure(Some(crate::atomic_file::FailStage::Write), || {
            write_atomic(root.path(), "library/disk.md", "new")
        })
        .unwrap_err();
    assert_eq!(error.code, "DISK_FULL");
    assert!(error.message.contains("Not enough disk space"));
    assert_eq!(read_text(root.path(), "library/disk.md").unwrap(), "old");
    assert!(!has_tmp_residue(root.path()));
}

#[test]
fn icloud_placeholder_reports_file_placeholder_for_read_and_stat() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let placeholder = root.path().join("library/.note.md.icloud");
    fs::write(&placeholder, b"").unwrap();

    let text_error = read_text(root.path(), "library/note.md").unwrap_err();
    assert_eq!(text_error.code, "FILE_PLACEHOLDER");
    assert!(text_error.message.contains("iCloud"));
    let bytes_error = read_bytes(root.path(), "library/note.md").unwrap_err();
    assert_eq!(bytes_error.code, "FILE_PLACEHOLDER");
    let stat_error = stat(root.path(), "library/note.md").unwrap_err();
    assert_eq!(stat_error.code, "FILE_PLACEHOLDER");
}

#[test]
fn leftover_tmp_file_does_not_affect_reading_formal_file() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    write_atomic(root.path(), "library/note.md", "formal-content").unwrap();
    fs::write(
        root.path().join("library/.note.md.tmp-42-7"),
        "half-written",
    )
    .unwrap();
    fs::write(
        root.path().join("library/.other.md.tmp-9-1"),
        "half-written",
    )
    .unwrap();
    assert_eq!(
        read_text(root.path(), "library/note.md").unwrap(),
        "formal-content"
    );
    assert_eq!(
        read_bytes(root.path(), "library/note.md").unwrap(),
        b"formal-content"
    );
}

fn has_tmp_residue(dir: &std::path::Path) -> bool {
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
