use super::*;
use std::os::unix::fs::PermissionsExt;
use tempfile::{tempdir, NamedTempFile};

#[test]
fn mineru_validation_and_probe_cover_error_paths() {
    let root = tempdir().unwrap();
    crate::workspace::ensure_layout(root.path()).unwrap();

    assert_eq!(
        validate_bin("/definitely/missing/mineru").unwrap_err().code,
        "FILE_NOT_FOUND"
    );
    let dir = tempdir().unwrap();
    let dir_text = dir.path().to_str().unwrap();
    assert_eq!(validate_bin(dir_text).unwrap_err().code, "INVALID_INPUT");
    let non_exec = NamedTempFile::new().unwrap();
    let non_exec_path = non_exec.path().to_str().unwrap();
    assert_eq!(
        validate_bin(non_exec_path).unwrap_err().code,
        "FILE_READ_ONLY"
    );

    assert_eq!(
        validate_input(root.path(), "inbox/originals/missing.md")
            .unwrap_err()
            .code,
        "FILE_NOT_FOUND"
    );
    let nested_pid = root.path().join("nested/pid");
    write_pid_file(&nested_pid, 1234).unwrap();
    assert_eq!(fs::read_to_string(&nested_pid).unwrap(), "1234\n");

    let bins = candidate_bins(
        Some("/bin/tool"),
        Some("/bin/tool".to_string()),
        Some("/opt/mineru:/opt/mineru/".to_string()),
    );
    assert_eq!(bins[0], "/bin/tool");
    assert!(bins.len() >= 2);
    assert_eq!(
        probe_bins(&["/definitely/missing/mineru".to_string()]).reason,
        Some("mineru-kit not found; set TOUCHSTONE_MINERU_BIN to an absolute path".to_string())
    );

    let failing = NamedTempFile::new().unwrap();
    fs::write(failing.path(), "#!/definitely/missing/interpreter\n").unwrap();
    fs::set_permissions(failing.path(), fs::Permissions::from_mode(0o755)).unwrap();
    let outcome = probe_bins(&[failing.path().to_str().unwrap().to_string()]);
    assert!(!outcome.found);
    assert!(outcome.reason.is_some());
    let missing_output = run_version(failing.path());
    assert!(missing_output.is_err());

    let guard = BusyGuard::acquire().unwrap();
    assert_eq!(BusyGuard::acquire().err().unwrap().code, "STATE_INVALID");
    drop(guard);
    assert!(BusyGuard::acquire().is_ok());
}
