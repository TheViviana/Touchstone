use crate::error::{AppError, ErrorCode};
use crate::workspace::{ensure_layout, resolve_inside};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;

mod prune;
pub use prune::{clear_finished, prune};
mod run;
pub use run::{run_program, ProgramOutput};

#[cfg(test)]
mod edge_tests;

const KINDS: &[&str] = &["import", "rebuild", "publish", "translate", "panorama"];
const COLUMNS: &str = "id, kind, status, input_json, output_json, error, started_at, finished_at";
const DEFAULT_LIMIT: u32 = 20;
const MAX_LIMIT: u32 = 100;
/// 任务记录保留策略（ADR 0009 修订）：条数与天数双上限，启动时清掉超限行与对应 jsonl。
pub const RETENTION_DAYS: i64 = 30;
pub const MAX_RETAINED_JOBS: usize = 200;

/// 任务记录：id 与时间由 Rust 生成；`input`/`output` 在库里存 JSON 文本，对外是对象。
/// 没有 `queued`，状态机见 `docs/adr/0009-job-queue.md`。
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobRecord {
    pub id: String,
    pub kind: String,
    pub status: String,
    pub input: serde_json::Value,
    pub output: Option<serde_json::Value>,
    pub error: Option<String>,
    pub started_at: String,
    pub finished_at: Option<String>,
}

fn connection(root: &Path) -> Result<Connection, AppError> {
    let path = root.join(".touchstone/state.db");
    let connection = Connection::open(path)?;
    connection.busy_timeout(std::time::Duration::from_secs(5))?;
    Ok(connection)
}

fn row_to_record(row: &rusqlite::Row<'_>) -> rusqlite::Result<JobRecord> {
    let input: String = row.get(3)?;
    let output: Option<String> = row.get(4)?;
    Ok(JobRecord {
        id: row.get(0)?,
        kind: row.get(1)?,
        status: row.get(2)?,
        input: serde_json::from_str(&input).unwrap_or(serde_json::Value::Null),
        output: output.and_then(|text| serde_json::from_str(&text).ok()),
        error: row.get(5)?,
        started_at: row.get(6)?,
        finished_at: row.get(7)?,
    })
}

pub fn enqueue(root: &Path, kind: &str, input_json: &str) -> Result<JobRecord, AppError> {
    ensure_layout(root)?;
    if !KINDS.contains(&kind) {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Unknown job kind: {kind}"),
        ));
    }
    let input = serde_json::from_str::<serde_json::Value>(input_json).map_err(|error| {
        AppError::new(
            ErrorCode::InvalidInput,
            format!("Job input is not valid JSON: {error}"),
        )
    })?;
    if !input.is_object() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Job input must be a JSON object",
        ));
    }

    let record = JobRecord {
        id: format!("job-{}", uuid::Uuid::new_v4()),
        kind: kind.to_string(),
        status: "running".to_string(),
        input,
        output: None,
        error: None,
        started_at: chrono::Local::now().to_rfc3339(),
        finished_at: None,
    };

    let connection = connection(root)?;
    connection.execute(
        "INSERT INTO jobs (id, kind, status, input_json, output_json, error, started_at, finished_at)
         VALUES (?1, ?2, ?3, ?4, NULL, NULL, ?5, NULL)",
        params![
            record.id,
            record.kind,
            record.status,
            record.input.to_string(),
            record.started_at
        ],
    )?;
    append_log(root, &record)?;
    log::info!("任务入队：id={} kind={kind}", record.id);
    Ok(record)
}

pub fn finish(
    root: &Path,
    id: &str,
    status: &str,
    output_json: Option<&str>,
    error: Option<&str>,
) -> Result<JobRecord, AppError> {
    ensure_layout(root)?;
    if status != "succeeded" && status != "failed" {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Invalid job status: {status}"),
        ));
    }
    let current = status_of(root, id)?
        .ok_or_else(|| AppError::new(ErrorCode::FileNotFound, format!("Job not found: {id}")))?;
    if current.status != "running" {
        return Err(AppError::new(
            ErrorCode::StateInvalid,
            format!("Job is already finished: {id}"),
        ));
    }

    let output = match output_json {
        Some(text) => Some(
            serde_json::from_str::<serde_json::Value>(text).map_err(|failure| {
                AppError::new(
                    ErrorCode::InvalidInput,
                    format!("Job output is not valid JSON: {failure}"),
                )
            })?,
        ),
        None => None,
    };
    if status == "succeeded" && output.is_none() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Successful finish requires output: {id}"),
        ));
    }
    if status == "failed" && error.is_none() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Failed finish requires an error: {id}"),
        ));
    }

    let finished_at = chrono::Local::now().to_rfc3339();
    let connection = connection(root)?;
    connection.execute(
        "UPDATE jobs SET status = ?2, output_json = ?3, error = ?4, finished_at = ?5 WHERE id = ?1",
        params![
            id,
            status,
            output.as_ref().map(|value| value.to_string()),
            error,
            finished_at
        ],
    )?;

    let record = JobRecord {
        id: id.to_string(),
        kind: current.kind,
        status: status.to_string(),
        input: current.input,
        output,
        error: error.map(str::to_string),
        started_at: current.started_at,
        finished_at: Some(finished_at),
    };
    append_log(root, &record)?;
    let elapsed_ms = chrono::DateTime::parse_from_rfc3339(&record.started_at)
        .map(|started| {
            (chrono::Local::now() - started.with_timezone(&chrono::Local)).num_milliseconds()
        })
        .unwrap_or(-1);
    let (id, kind) = (&record.id, &record.kind);
    log::info!("job_finish {id} {kind} {status} {elapsed_ms}ms");
    Ok(record)
}

pub fn status_of(root: &Path, id: &str) -> Result<Option<JobRecord>, AppError> {
    ensure_layout(root)?;
    let connection = connection(root)?;
    let mut statement = connection.prepare(&format!("SELECT {COLUMNS} FROM jobs WHERE id = ?1"))?;
    let record = statement.query_row(params![id], row_to_record).optional()?;
    Ok(record)
}

pub fn list(root: &Path, limit: Option<u32>) -> Result<Vec<JobRecord>, AppError> {
    ensure_layout(root)?;
    let connection = connection(root)?;
    let capped = limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    let mut statement = connection.prepare(&format!(
        "SELECT {COLUMNS} FROM jobs ORDER BY started_at DESC, rowid DESC LIMIT ?1"
    ))?;
    let rows = statement.query_map(params![capped], row_to_record)?;
    let mut records = Vec::new();
    for row in rows {
        records.push(row?);
    }
    Ok(records)
}

/// 每次状态变化向 `.touchstone/jobs/<job-id>.jsonl` 追加快照；只追加，不重写。
fn append_log(root: &Path, record: &JobRecord) -> Result<(), AppError> {
    let path = resolve_inside(root, &format!(".touchstone/jobs/{}.jsonl", record.id))?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let line = serde_json::json!({
        "ts": record.finished_at.clone().unwrap_or_else(|| record.started_at.clone()),
        "id": record.id,
        "kind": record.kind,
        "status": record.status,
        "output": record.output,
        "error": record.error,
    });
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    file.write_all(format!("{line}\n").as_bytes())?;
    file.sync_all()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrate;
    use std::fs;
    use tempfile::tempdir;
    fn setup() -> tempfile::TempDir {
        let root = tempdir().unwrap();
        migrate(root.path()).unwrap();
        root
    }

    fn log_path(root: &std::path::Path, id: &str) -> std::path::PathBuf {
        root.join(format!(".touchstone/jobs/{id}.jsonl"))
    }

    #[test]
    fn enqueue_writes_row_and_one_log_line() {
        let root = setup();

        let record = enqueue(root.path(), "import", r#"{"sourcePath":"/tmp/a.md"}"#).unwrap();

        assert!(record.id.starts_with("job-"));
        assert_eq!(record.kind, "import");
        assert_eq!(record.status, "running");
        assert_eq!(record.input["sourcePath"], "/tmp/a.md");
        assert!(record.output.is_none());
        assert!(record.error.is_none());
        assert!(record.finished_at.is_none());
        assert_eq!(status_of(root.path(), &record.id).unwrap().unwrap(), record);

        let log = fs::read_to_string(log_path(root.path(), &record.id)).unwrap();
        assert_eq!(log.lines().count(), 1);
        assert!(log.contains("\"status\":\"running\""));
        assert!(log.contains("\"kind\":\"import\""));
    }

    #[test]
    fn finish_updates_row_and_appends_second_log_line() {
        let root = setup();
        let record = enqueue(root.path(), "import", "{}").unwrap();

        let finished = finish(
            root.path(),
            &record.id,
            "succeeded",
            Some(r#"{"noteIds":["note-1"],"deduped":false}"#),
            None,
        )
        .unwrap();

        assert_eq!(finished.status, "succeeded");
        assert_eq!(finished.output.as_ref().unwrap()["noteIds"][0], "note-1");
        assert!(finished.finished_at.is_some());
        assert_eq!(
            status_of(root.path(), &record.id).unwrap().unwrap(),
            finished
        );

        let log = fs::read_to_string(log_path(root.path(), &record.id)).unwrap();
        assert_eq!(log.lines().count(), 2);
        assert!(log
            .lines()
            .last()
            .unwrap()
            .contains("\"status\":\"succeeded\""));
    }

    #[test]
    fn failed_finish_keeps_error_without_output() {
        let root = setup();
        let record = enqueue(root.path(), "import", "{}").unwrap();

        let finished = finish(
            root.path(),
            &record.id,
            "failed",
            None,
            Some("Scanned document has no text layer"),
        )
        .unwrap();

        assert_eq!(finished.status, "failed");
        assert!(finished.output.is_none());
        assert_eq!(
            finished.error.as_deref(),
            Some("Scanned document has no text layer")
        );
    }

    #[test]
    fn unknown_job_maps_to_file_not_found() {
        let root = setup();

        assert!(status_of(root.path(), "job-missing").unwrap().is_none());
        let error = finish(root.path(), "job-missing", "succeeded", Some("{}"), None).unwrap_err();
        assert_eq!(error.code, "FILE_NOT_FOUND");
    }

    #[test]
    fn finishing_twice_is_rejected_and_keeps_first_result() {
        let root = setup();
        let record = enqueue(root.path(), "import", "{}").unwrap();
        finish(root.path(), &record.id, "succeeded", Some("{}"), None).unwrap();

        let error = finish(root.path(), &record.id, "failed", None, Some("try again")).unwrap_err();

        assert_eq!(error.code, "STATE_INVALID");
        assert_eq!(
            status_of(root.path(), &record.id).unwrap().unwrap().status,
            "succeeded"
        );
    }

    #[test]
    fn success_requires_output_and_failure_requires_error() {
        let root = setup();
        let first = enqueue(root.path(), "import", "{}").unwrap();
        let second = enqueue(root.path(), "publish", "{}").unwrap();

        assert_eq!(
            finish(root.path(), &first.id, "succeeded", None, None)
                .unwrap_err()
                .code,
            "INVALID_INPUT"
        );
        assert_eq!(
            finish(root.path(), &second.id, "failed", None, None)
                .unwrap_err()
                .code,
            "INVALID_INPUT"
        );
        assert_eq!(
            status_of(root.path(), &first.id).unwrap().unwrap().status,
            "running"
        );
    }

    #[test]
    fn list_returns_newest_first_and_respects_limit() {
        let root = setup();
        let first = enqueue(root.path(), "import", r#"{"index":1}"#).unwrap();
        let second = enqueue(root.path(), "rebuild", r#"{"index":2}"#).unwrap();
        let third = enqueue(root.path(), "publish", r#"{"index":3}"#).unwrap();

        let all = list(root.path(), None).unwrap();
        assert_eq!(all.len(), 3);
        assert_eq!(all[0].id, third.id);
        assert_eq!(all[2].id, first.id);
        assert_eq!(all[1].id, second.id);

        let capped = list(root.path(), Some(2)).unwrap();
        assert_eq!(capped.len(), 2);
        assert_eq!(capped[0].id, third.id);
        assert_eq!(list(root.path(), Some(0)).unwrap().len(), 1);
    }

    #[test]
    fn rejects_unknown_kind_and_malformed_input() {
        let root = setup();

        assert_eq!(
            enqueue(root.path(), "clean", "{}").unwrap_err().code,
            "INVALID_INPUT"
        );
        assert_eq!(
            enqueue(root.path(), "import", "not-json").unwrap_err().code,
            "INVALID_INPUT"
        );
        assert_eq!(
            finish(root.path(), "job-missing", "running", None, None)
                .unwrap_err()
                .code,
            "INVALID_INPUT"
        );
    }

    #[test]
    fn prune_removes_expired_and_over_limit_rows_and_logs() {
        let root = setup();
        let expired = enqueue(root.path(), "import", "{}").unwrap();
        finish(root.path(), &expired.id, "succeeded", Some("{}"), None).unwrap();
        {
            let connection = connection(root.path()).unwrap();
            connection
                .execute(
                    "UPDATE jobs SET started_at = '2020-01-01T00:00:00+08:00', finished_at = '2020-01-01T00:00:00+08:00' WHERE id = ?1",
                    params![expired.id],
                )
                .unwrap();
        }
        let first = enqueue(root.path(), "import", "{}").unwrap();
        let second = enqueue(root.path(), "rebuild", "{}").unwrap();
        let third = enqueue(root.path(), "publish", "{}").unwrap();

        let removed = prune(root.path(), RETENTION_DAYS, 2).unwrap();

        assert_eq!(removed, 2);
        assert!(status_of(root.path(), &expired.id).unwrap().is_none());
        assert!(status_of(root.path(), &first.id).unwrap().is_none());
        assert!(!log_path(root.path(), &expired.id).exists());
        assert!(!log_path(root.path(), &first.id).exists());
        assert!(status_of(root.path(), &second.id).unwrap().is_some());
        assert!(status_of(root.path(), &third.id).unwrap().is_some());
        assert!(log_path(root.path(), &third.id).exists());
        assert_eq!(list(root.path(), None).unwrap().len(), 2);
        assert_eq!(prune(root.path(), RETENTION_DAYS, 2).unwrap(), 0);
    }

    #[test]
    fn prune_marks_leftover_running_jobs_failed_on_startup() {
        let root = setup();
        let leftover = enqueue(root.path(), "import", "{}").unwrap();
        let done = enqueue(root.path(), "import", "{}").unwrap();
        finish(root.path(), &done.id, "succeeded", Some("{}"), None).unwrap();

        prune(root.path(), RETENTION_DAYS, MAX_RETAINED_JOBS).unwrap();

        let record = status_of(root.path(), &leftover.id).unwrap().unwrap();
        assert_eq!(record.status, "failed");
        assert_eq!(
            record.error.as_deref(),
            Some(crate::jobs::prune::INTERRUPTED_ERROR)
        );
        assert!(record.finished_at.is_some());
        assert_eq!(
            status_of(root.path(), &done.id).unwrap().unwrap().status,
            "succeeded"
        );
    }

    #[test]
    fn prune_removes_orphan_jsonl_files_without_touching_active_logs() {
        let root = setup();
        let active = enqueue(root.path(), "import", "{}").unwrap();
        let orphan = log_path(root.path(), "job-orphan");
        fs::write(&orphan, "{}\n").unwrap();

        assert_eq!(
            prune(root.path(), RETENTION_DAYS, MAX_RETAINED_JOBS).unwrap(),
            0
        );

        assert!(!orphan.exists());
        assert!(log_path(root.path(), &active.id).exists());
        assert!(status_of(root.path(), &active.id).unwrap().is_some());
    }

    #[test]
    fn interrupted_jobs_age_from_start_time_and_clear_discards_them_directly() {
        let root = setup();
        let old = enqueue(root.path(), "import", "{}").unwrap();
        let recent = enqueue(root.path(), "rebuild", "{}").unwrap();
        let old_started = (chrono::Utc::now() - chrono::Duration::days(40)).to_rfc3339();
        {
            let connection = connection(root.path()).unwrap();
            connection
                .execute(
                    "UPDATE jobs SET started_at = ?1 WHERE id = ?2",
                    params![old_started, old.id],
                )
                .unwrap();
        }

        let removed = prune(root.path(), RETENTION_DAYS, MAX_RETAINED_JOBS).unwrap();

        // 超过 30 天的中断任务按开始时间直接清掉；未过期的中断任务保留为失败记录。
        assert_eq!(removed, 1);
        assert!(status_of(root.path(), &old.id).unwrap().is_none());
        assert!(!log_path(root.path(), &old.id).exists());
        let kept = status_of(root.path(), &recent.id).unwrap().unwrap();
        assert_eq!(kept.status, "failed");
        assert_eq!(
            kept.error.as_deref(),
            Some(crate::jobs::prune::INTERRUPTED_ERROR)
        );
        assert!(log_path(root.path(), &recent.id).exists());

        // 点击「清空记录」直接把中断记录（SQLite 行与 jsonl）丢弃，不是只清界面。
        assert_eq!(clear_finished(root.path()).unwrap(), 1);
        assert!(status_of(root.path(), &recent.id).unwrap().is_none());
        assert!(!log_path(root.path(), &recent.id).exists());
    }

    #[test]
    fn clear_finished_removes_done_jobs_and_keeps_running() {
        let root = setup();
        let done = enqueue(root.path(), "import", "{}").unwrap();
        finish(root.path(), &done.id, "failed", None, Some("boom")).unwrap();
        let running = enqueue(root.path(), "publish", "{}").unwrap();

        assert_eq!(clear_finished(root.path()).unwrap(), 1);
        assert!(status_of(root.path(), &done.id).unwrap().is_none());
        assert!(!log_path(root.path(), &done.id).exists());
        assert!(status_of(root.path(), &running.id).unwrap().is_some());
        assert!(log_path(root.path(), &running.id).exists());
        assert_eq!(clear_finished(root.path()).unwrap(), 0);
    }
}
