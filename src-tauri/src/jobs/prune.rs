use super::{connection, ensure_layout, resolve_inside};
use crate::error::AppError;
use rusqlite::{params, Connection};
use std::collections::HashSet;
use std::fs;
use std::path::Path;

pub const INTERRUPTED_ERROR: &str = "App restarted; job was interrupted";

/// 启动清理：先把上次进程异常退出遗留的 running 任务收尾为失败，再删除过期或超量记录与 jsonl。
/// 只删 `jobs` 表与 `.touchstone/jobs/*.jsonl`，不触碰其他工作区状态。
/// jsonl 删除失败不阻断启动，末尾按目录对账清掉所有不在 `jobs` 表里的孤儿日志。
pub fn prune(root: &Path, retention_days: i64, max_records: usize) -> Result<usize, AppError> {
    ensure_layout(root)?;
    let mut connection = connection(root)?;
    recover_interrupted(&connection)?;
    let cutoff = chrono::Utc::now() - chrono::Duration::days(retention_days.max(0));
    let mut statement = connection.prepare(
        "SELECT id, status, started_at, finished_at, error FROM jobs ORDER BY started_at DESC, rowid DESC",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, Option<String>>(3)?,
            row.get::<_, Option<String>>(4)?,
        ))
    })?;

    let mut doomed: Vec<String> = Vec::new();
    let mut kept = 0usize;
    for row in rows {
        let (id, status, started_at, finished_at, error) = row?;
        // 重启收尾的中断任务用原始开始时间计算保留期：不能被重启时刻刷新成再保 30 天。
        let interrupted = status == "failed" && error.as_deref() == Some(INTERRUPTED_ERROR);
        let reference = if interrupted {
            started_at.as_str()
        } else {
            finished_at.as_deref().unwrap_or(&started_at)
        };
        let timestamp = chrono::DateTime::parse_from_rfc3339(reference)
            .map(|value| value.with_timezone(&chrono::Utc))
            .ok();
        let expired = timestamp.is_none_or(|value| value < cutoff);
        if expired || kept >= max_records {
            doomed.push(id);
        } else {
            kept += 1;
        }
    }
    drop(statement);

    let mut deleted = HashSet::new();
    if !doomed.is_empty() {
        let transaction = connection.transaction()?;
        for id in doomed {
            let changed = transaction.execute("DELETE FROM jobs WHERE id = ?1", params![id])?;
            if changed > 0 {
                deleted.insert(id);
            }
        }
        transaction.commit()?;
        for id in &deleted {
            let path = resolve_inside(root, &format!(".touchstone/jobs/{id}.jsonl"))?;
            match fs::remove_file(path) {
                Ok(()) => {}
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                // 删失败不阻断启动，末尾的孤儿清扫会再试一次，下次启动也会继续清。
                Err(_) => {}
            }
        }
    }
    prune_orphan_logs(root, &connection)?;
    Ok(deleted.len())
}

/// 用户手动清理：删除所有已收尾（非 running）的任务记录与对应 jsonl，保留仍在跑的任务。
/// 与启动清理共用孤儿日志对账，删日志失败不会留下永远扫不掉的残片。
pub fn clear_finished(root: &Path) -> Result<usize, AppError> {
    ensure_layout(root)?;
    let mut connection = connection(root)?;
    let doomed: Vec<String> = {
        let mut statement = connection.prepare("SELECT id FROM jobs WHERE status != 'running'")?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    if doomed.is_empty() {
        prune_orphan_logs(root, &connection)?;
        return Ok(0);
    }
    let transaction = connection.transaction()?;
    let mut deleted = 0usize;
    for id in &doomed {
        deleted += transaction.execute("DELETE FROM jobs WHERE id = ?1", params![id])?;
    }
    transaction.commit()?;
    for id in &doomed {
        let path = resolve_inside(root, &format!(".touchstone/jobs/{id}.jsonl"))?;
        match fs::remove_file(path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => {}
        }
    }
    prune_orphan_logs(root, &connection)?;
    Ok(deleted)
}

fn recover_interrupted(connection: &Connection) -> Result<usize, AppError> {
    let now = chrono::Local::now().to_rfc3339();
    Ok(connection.execute(
        "UPDATE jobs SET status = 'failed', error = ?1, finished_at = ?2 WHERE status = 'running'",
        params![INTERRUPTED_ERROR, now],
    )?)
}

fn prune_orphan_logs(root: &Path, connection: &Connection) -> Result<(), AppError> {
    let mut statement = connection.prepare("SELECT id FROM jobs")?;
    let remaining: HashSet<String> = statement
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<Result<HashSet<_>, _>>()?;
    drop(statement);

    let directory = resolve_inside(root, ".touchstone/jobs")?;
    let entries = match fs::read_dir(&directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let Some(id) = name.strip_suffix(".jsonl") else {
            continue;
        };
        if remaining.contains(id) {
            continue;
        }
        match fs::remove_file(entry.path()) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => {}
        }
    }
    Ok(())
}
