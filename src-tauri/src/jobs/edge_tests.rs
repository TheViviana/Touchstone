use super::*;
use crate::db::migrate;
use tempfile::tempdir;

fn setup() -> tempfile::TempDir {
    let root = tempdir().unwrap();
    migrate(root.path()).unwrap();
    root
}

#[test]
fn jobs_reject_bad_input_output_and_spawn_failures() {
    let root = setup();
    assert_eq!(
        enqueue(root.path(), "import", "[]").unwrap_err().code,
        "STATE_INVALID"
    );
    assert_eq!(
        enqueue(root.path(), "import", "{bad").unwrap_err().code,
        "STATE_INVALID"
    );
    assert_eq!(
        enqueue(root.path(), "unknown", "{}").unwrap_err().code,
        "STATE_INVALID"
    );
    let record = enqueue(root.path(), "import", "{}").unwrap();
    assert_eq!(
        finish(root.path(), &record.id, "succeeded", Some("{bad"), None)
            .unwrap_err()
            .code,
        "STATE_INVALID"
    );
    let missing = run_program("/definitely/missing-touchstone-command", &[], 500).unwrap_err();
    assert_eq!(missing.code, "STATE_INVALID");
    assert_eq!(
        run_program("  ", &[], 500).unwrap_err().code,
        "STATE_INVALID"
    );
    assert_eq!(run_program("sh", &[], 0).unwrap_err().code, "STATE_INVALID");
    let failed = finish(root.path(), &record.id, "failed", None, Some("boom")).unwrap();
    assert_eq!(failed.error.as_deref(), Some("boom"));
    let finished = run_program("/definitely/missing-touchstone-command", &[], 500);
    assert_eq!(finished.unwrap_err().code, "STATE_INVALID");
}
