use crate::error::AppError;
use crate::workspace::{ensure_layout, resolve_inside};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;

mod prune;
pub use prune::prune;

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

const MAX_TIMEOUT_MS: u64 = 600_000;
const POLL_INTERVAL_MS: u64 = 20;

/// 一次外部维护进程（索引重建）的输出；`exit_code = -1` 表示超时被杀。
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgramOutput {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// 跑一次外部维护进程：stdout/stderr 落临时文件、按超时轮询、超时即杀。
/// 不用管道是为了避免子进程写满管道缓冲区后被阻塞，而父进程还在等它自己退出。
pub fn run_program(
    command: &str,
    args: &[String],
    timeout_ms: u64,
) -> Result<ProgramOutput, AppError> {
    if command.trim().is_empty() {
        return Err(AppError::new("STATE_INVALID", "任务命令不能为空"));
    }
    if timeout_ms == 0 || timeout_ms > MAX_TIMEOUT_MS {
        return Err(AppError::new(
            "STATE_INVALID",
            format!("任务超时必须在 1..={MAX_TIMEOUT_MS} 毫秒内：{timeout_ms}"),
        ));
    }

    let stamp = uuid::Uuid::new_v4();
    let out_path = std::env::temp_dir().join(format!("touchstone-job-{stamp}.out"));
    let err_path = std::env::temp_dir().join(format!("touchstone-job-{stamp}.err"));
    let spawned = std::process::Command::new(command)
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::from(std::fs::File::create(&out_path)?))
        .stderr(std::process::Stdio::from(std::fs::File::create(&err_path)?))
        .spawn();
    let mut child = match spawned {
        Ok(child) => child,
        Err(error) => {
            let _ = std::fs::remove_file(&out_path);
            let _ = std::fs::remove_file(&err_path);
            return Err(AppError::new(
                "STATE_INVALID",
                format!("无法启动任务命令：{error}"),
            ));
        }
    };

    let deadline = std::time::Instant::now() + std::time::Duration::from_millis(timeout_ms);
    let mut timed_out = false;
    let mut exit_code: Option<i32> = None;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                exit_code = status.code();
                break;
            }
            Ok(None) => {}
            Err(error) => {
                let _ = child.kill();
                let _ = std::fs::remove_file(&out_path);
                let _ = std::fs::remove_file(&err_path);
                return Err(AppError::new(
                    "STATE_INVALID",
                    format!("任务进程状态读取失败：{error}"),
                ));
            }
        }
        if std::time::Instant::now() >= deadline {
            timed_out = true;
            let _ = child.kill();
            let _ = child.wait();
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(POLL_INTERVAL_MS));
    }

    let stdout = std::fs::read_to_string(&out_path).unwrap_or_default();
    let stderr = std::fs::read_to_string(&err_path).unwrap_or_default();
    let _ = std::fs::remove_file(&out_path);
    let _ = std::fs::remove_file(&err_path);
    Ok(ProgramOutput {
        exit_code: if timed_out {
            -1
        } else {
            exit_code.unwrap_or(-1)
        },
        stdout,
        stderr,
    })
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

    fn args(items: &[&str]) -> Vec<String> {
        items.iter().map(|item| (*item).to_string()).collect()
    }

    #[test]
    fn run_program_captures_stdout_stderr_and_exit_code() {
        let output = run_program(
            "/bin/sh",
            &args(&["-c", "printf hi; printf err >&2"]),
            5_000,
        )
        .unwrap();

        assert_eq!(output.exit_code, 0);
        assert_eq!(output.stdout, "hi");
        assert_eq!(output.stderr, "err");
    }

    #[test]
    fn run_program_keeps_nonzero_exit_code_for_caller_to_map() {
        let output = run_program("/bin/sh", &args(&["-c", "exit 3"]), 5_000).unwrap();

        assert_eq!(output.exit_code, 3);
    }

    #[test]
    fn run_program_kills_child_on_timeout() {
        let output = run_program("/bin/sh", &args(&["-c", "sleep 3"]), 100).unwrap();

        assert_eq!(output.exit_code, -1);
    }

    #[test]
    fn run_program_rejects_empty_command_and_invalid_timeout() {
        assert_eq!(
            run_program("  ", &[], 1_000).unwrap_err().code,
            "STATE_INVALID"
        );
        assert_eq!(
            run_program("/bin/sh", &[], 0).unwrap_err().code,
            "STATE_INVALID"
        );
        assert_eq!(
            run_program("/bin/sh", &[], MAX_TIMEOUT_MS + 1)
                .unwrap_err()
                .code,
            "STATE_INVALID"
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
}
