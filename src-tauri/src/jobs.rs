use crate::error::AppError;
use crate::workspace::{ensure_layout, resolve_inside};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;

const KINDS: &[&str] = &["import", "rebuild", "publish", "translate", "panorama"];
const COLUMNS: &str = "id, kind, status, input_json, output_json, error, started_at, finished_at";
const DEFAULT_LIMIT: u32 = 20;
const MAX_LIMIT: u32 = 100;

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
    Ok(Connection::open(path)?)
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
            "STATE_INVALID",
            format!("未知任务类型：{kind}"),
        ));
    }
    let input = serde_json::from_str::<serde_json::Value>(input_json).map_err(|error| {
        AppError::new("STATE_INVALID", format!("任务输入不是合法 JSON：{error}"))
    })?;
    if !input.is_object() {
        return Err(AppError::new("STATE_INVALID", "任务输入必须是 JSON 对象"));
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
            "STATE_INVALID",
            format!("非法任务状态：{status}"),
        ));
    }
    let current = status_of(root, id)?
        .ok_or_else(|| AppError::new("STATE_INVALID", format!("任务不存在：{id}")))?;
    if current.status != "running" {
        return Err(AppError::new("STATE_INVALID", format!("任务已收尾：{id}")));
    }

    let output = match output_json {
        Some(text) => Some(
            serde_json::from_str::<serde_json::Value>(text).map_err(|failure| {
                AppError::new("STATE_INVALID", format!("任务输出不是合法 JSON：{failure}"))
            })?,
        ),
        None => None,
    };
    if status == "succeeded" && output.is_none() {
        return Err(AppError::new(
            "STATE_INVALID",
            format!("成功收尾必须带 output：{id}"),
        ));
    }
    if status == "failed" && error.is_none() {
        return Err(AppError::new(
            "STATE_INVALID",
            format!("失败收尾必须带 error：{id}"),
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
            Some("扫描件没有文本层"),
        )
        .unwrap();

        assert_eq!(finished.status, "failed");
        assert!(finished.output.is_none());
        assert_eq!(finished.error.as_deref(), Some("扫描件没有文本层"));
    }

    #[test]
    fn unknown_job_maps_to_state_invalid() {
        let root = setup();

        assert!(status_of(root.path(), "job-missing").unwrap().is_none());
        let error = finish(root.path(), "job-missing", "succeeded", Some("{}"), None).unwrap_err();
        assert_eq!(error.code, "STATE_INVALID");
    }

    #[test]
    fn finishing_twice_is_rejected_and_keeps_first_result() {
        let root = setup();
        let record = enqueue(root.path(), "import", "{}").unwrap();
        finish(root.path(), &record.id, "succeeded", Some("{}"), None).unwrap();

        let error = finish(root.path(), &record.id, "failed", None, Some("再来一次")).unwrap_err();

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
            "STATE_INVALID"
        );
        assert_eq!(
            finish(root.path(), &second.id, "failed", None, None)
                .unwrap_err()
                .code,
            "STATE_INVALID"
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
            "STATE_INVALID"
        );
        assert_eq!(
            enqueue(root.path(), "import", "not-json").unwrap_err().code,
            "STATE_INVALID"
        );
        assert_eq!(
            finish(root.path(), "job-missing", "running", None, None)
                .unwrap_err()
                .code,
            "STATE_INVALID"
        );
    }
}
