use super::{connection, ensure_layout, resolve_inside};
use crate::error::AppError;
use rusqlite::{params, Connection};
use std::collections::HashSet;
use std::fs;
use std::path::Path;

/// 启动清理：删除早于保留期或超出最新 `max_records` 条的任务行，并同步移除对应 jsonl。
/// 只删 `jobs` 表与 `.touchstone/jobs/*.jsonl`，不触碰其他工作区状态。
/// jsonl 删除失败不阻断启动，末尾按目录对账清掉所有不在 `jobs` 表里的孤儿日志。
pub fn prune(root: &Path, retention_days: i64, max_records: usize) -> Result<usize, AppError> {
    ensure_layout(root)?;
    let mut connection = connection(root)?;
    let cutoff = chrono::Utc::now() - chrono::Duration::days(retention_days.max(0));
    let mut statement = connection.prepare(
        "SELECT id, started_at, finished_at FROM jobs ORDER BY started_at DESC, rowid DESC",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, Option<String>>(2)?,
        ))
    })?;

    let mut doomed: Vec<String> = Vec::new();
    let mut kept = 0usize;
    for row in rows {
        let (id, started_at, finished_at) = row?;
        let reference = finished_at.as_deref().unwrap_or(&started_at);
        let timestamp = chrono::DateTime::parse_from_rfc3339(reference)
            .map(|value| value.with_timezone(&chrono::Utc))
            .ok();
        let expired = timestamp.map_or(true, |value| value < cutoff);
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
