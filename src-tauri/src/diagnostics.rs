use std::fmt::Write as _;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;

use crate::config::AppConfig;
use crate::error::{AppError, ErrorCode};

const APP_IDENTIFIER: &str = "com.touchstone.app";
const KEEP_BUNDLES: usize = 20;
const KEEP_CRASHES: usize = 20;
static CRASH_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

struct CrashContext {
    workspace: String,
    schema_version: String,
}

static CONTEXT: RwLock<Option<CrashContext>> = RwLock::new(None);

/// 启动完成后由 `AppState::init` 写入，供崩溃日志带上上下文。
pub fn set_context(workspace: String, schema_version: String) {
    if let Ok(mut guard) = CONTEXT.write() {
        *guard = Some(CrashContext {
            workspace,
            schema_version,
        });
    }
}

fn context_snapshot() -> Option<(String, String)> {
    CONTEXT.read().ok().and_then(|guard| {
        guard
            .as_ref()
            .map(|context| (context.workspace.clone(), context.schema_version.clone()))
    })
}

/// 与 tauri-plugin-log 的 `TargetKind::LogDir` 对齐；测试可用 `TOUCHSTONE_LOG_DIR` 隔离。
pub fn log_dir() -> Result<PathBuf, AppError> {
    if let Ok(value) = std::env::var("TOUCHSTONE_LOG_DIR") {
        if !value.trim().is_empty() {
            return Ok(PathBuf::from(value));
        }
    }
    let dir = if cfg!(target_os = "macos") {
        dirs::home_dir().map(|home| home.join("Library/Logs").join(APP_IDENTIFIER))
    } else {
        dirs::data_local_dir().map(|base| base.join(APP_IDENTIFIER).join("logs"))
    };
    dir.ok_or_else(|| AppError::new(ErrorCode::Internal, "Cannot locate log directory"))
}

fn key_state(status: Result<bool, AppError>) -> &'static str {
    match status {
        Ok(true) => "set",
        _ => "unset",
    }
}

/// 只保留 scheme://host/path，丢掉 query 与 fragment，避免 `?key=` 这类凭据漏进诊断包。
pub fn strip_query(url: &str) -> String {
    let without_fragment = url.split('#').next().unwrap_or(url);
    match without_fragment.split_once('?') {
        Some((head, _)) => head.to_string(),
        None => without_fragment.to_string(),
    }
}

/// 只保留最近 N 个同前缀文件，按文件名倒序（时间戳命名天然有序）。
fn prune_dir(dir: &Path, prefix: &str, suffix: &str, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with(prefix) && name.ends_with(suffix))
        })
        .collect();
    files.sort();
    if files.len() > keep {
        // 长度守卫：只有超出 keep 才切片，len - keep 恒为正。
        for path in &files[..files.len() - keep] {
            let _ = fs::remove_file(path);
        }
    }
}

/// 诊断配置只输出白名单字段与密钥的 set/unset 状态，绝不输出密钥原文与 URL 查询串。
pub fn redact_config(config: &AppConfig) -> serde_json::Value {
    serde_json::json!({
        "workspace": config.workspace,
        "rag_url": strip_query(&config.rag_url),
        "llm_url": strip_query(&config.llm_url),
        "anythingllm_url": strip_query(&config.anythingllm_url),
        "rag_workspace": config.rag_workspace,
        "rag_engine": config.rag_engine,
        "rag_embed_model": config.rag_embed_model,
        "rag_contextual": config.rag_contextual,
        "rag_rerank": config.rag_rerank,
        "rag_rerank_model": config.rag_rerank_model,
        "rag_cross_lingual": config.rag_cross_lingual,
        "llm_model": config.llm_model,
        "pdf_engine": config.pdf_engine,
        "mineru_mode": config.mineru_mode,
        "mineru_tier": config.mineru_tier,
        "mineru_ocr_mode": config.mineru_ocr_mode,
        "mineru_bin": config.mineru_bin,
        "rag_python": config.rag_python,
        "rag_tools_dir": config.rag_tools_dir,
        "image_url": strip_query(&config.image_url),
        "image_model": config.image_model,
        "tts_url": strip_query(&config.tts_url),
        "tts_model": config.tts_model,
        "stt_url": strip_query(&config.stt_url),
        "stt_model": config.stt_model,
        "privacy_redact": config.privacy_redact,
        "assistant_memory": config.assistant_memory,
        "rag_self_check": config.rag_self_check,
        "agent_tools": config.agent_tools,
        "keys": {
            "llm": key_state(crate::secret_store::llm_key_status()),
            "image": key_state(crate::secret_store::image_key_status()),
            "tts": key_state(crate::secret_store::tts_key_status()),
            "stt": key_state(crate::secret_store::stt_key_status()),
            "mineru": key_state(crate::secret_store::mineru_key_status()),
        },
    })
}

pub fn tail_lines(text: &str, limit: usize) -> Vec<String> {
    if limit == 0 {
        return Vec::new();
    }
    let mut lines: Vec<String> = text
        .lines()
        .map(|line| line.trim_end_matches('\r').to_string())
        .collect();
    if lines.len() > limit {
        lines.drain(..lines.len() - limit);
    }
    lines
}

fn single_line(value: &str, limit: usize) -> String {
    let cleaned = value.replace(['\r', '\n'], " ");
    let mut chars: String = cleaned.chars().take(limit).collect();
    if cleaned.chars().count() > limit {
        chars.push('…');
    }
    chars
}

fn build_time() -> String {
    let modified = std::env::current_exe()
        .ok()
        .and_then(|path| fs::metadata(path).ok())
        .and_then(|metadata| metadata.modified().ok());
    match modified {
        Some(time) => {
            let stamp: chrono::DateTime<chrono::Local> = time.into();
            stamp.to_rfc3339()
        }
        None => "未知".to_string(),
    }
}

fn render_database(root: &Path) -> String {
    match crate::db::stats(root) {
        Ok(stats) => {
            let mut out = String::new();
            let _ = writeln!(
                out,
                "- schema_migrations：{}",
                if stats.migrations.is_empty() {
                    "（无）".to_string()
                } else {
                    stats.migrations.join(", ")
                }
            );
            for (table, count) in &stats.tables {
                let _ = writeln!(out, "- 表 {table}：{count}");
            }
            out
        }
        Err(error) => format!(
            "数据库状态读取失败：{} {}\n",
            error.code.as_str(),
            error.message
        ),
    }
}

fn render_index(root: &Path) -> String {
    let status = crate::rag_index::status_in(root);
    let mut out = String::new();
    let _ = writeln!(out, "- chunks：{}", status.chunks);
    let _ = writeln!(out, "- dim：{}", status.dim);
    let _ = writeln!(out, "- index_version：{}", status.index_version);
    let _ = writeln!(out, "- model：{}", status.model);
    let _ = writeln!(out, "- built_at：{}", status.built_at);
    let _ = writeln!(out, "- doc_count：{}", status.doc_count);
    let _ = writeln!(out, "- drift：{}", status.drift);
    let _ = writeln!(out, "- strategy：{}", status.strategy);
    let _ = writeln!(out, "- load_ms：{}", status.load_ms);
    let _ = writeln!(
        out,
        "- last_error：{}",
        status.last_error.unwrap_or_else(|| "（无）".to_string())
    );
    out
}

fn render_jobs(root: &Path) -> String {
    match crate::jobs::list(root, Some(20)) {
        Ok(items) => {
            if items.is_empty() {
                return "（暂无任务记录）\n".to_string();
            }
            items
                .iter()
                .map(|job| {
                    format!(
                        "- {} {} id={} started={} finished={} error={}",
                        job.kind,
                        job.status,
                        job.id,
                        job.started_at,
                        job.finished_at.as_deref().unwrap_or("-"),
                        job.error
                            .as_deref()
                            .map(|value| single_line(value, 200))
                            .unwrap_or_else(|| "-".to_string())
                    )
                })
                .collect::<Vec<_>>()
                .join("\n")
                + "\n"
        }
        Err(error) => format!(
            "任务记录读取失败：{} {}\n",
            error.code.as_str(),
            error.message
        ),
    }
}

/// 日志插件轮转后的历史文件：`touchstone_<时间戳>.log`，文件名按时间戳可直接排序取最新。
fn latest_rotated_log(dir: &Path) -> Option<PathBuf> {
    let entries = fs::read_dir(dir).ok()?;
    let mut rotated: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("touchstone_") && name.ends_with(".log"))
        })
        .collect();
    rotated.sort();
    rotated.pop()
}

fn collect_log_lines(dir: &Path) -> Vec<String> {
    let mut sources: Vec<PathBuf> = Vec::new();
    if let Some(rotated) = latest_rotated_log(dir) {
        sources.push(rotated);
    }
    sources.push(dir.join("touchstone.log"));
    let mut lines: Vec<String> = Vec::new();
    for path in sources {
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };
        let name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("touchstone.log");
        for line in content.lines() {
            lines.push(format!("[{name}] {}", line.trim_end_matches('\r')));
        }
    }
    lines
}

fn render_logs(dir: &Path) -> String {
    let lines = tail_lines(&collect_log_lines(dir).join("\n"), 200);
    if lines.is_empty() {
        return "（日志文件不存在或为空）\n".to_string();
    }
    format!("```\n{}\n```\n", lines.join("\n"))
}

fn render_recent_errors(dir: &Path) -> String {
    let lines: Vec<String> = collect_log_lines(dir)
        .into_iter()
        .filter(|line| line.contains("ERROR") || line.contains("WARN"))
        .collect();
    let lines = tail_lines(&lines.join("\n"), 20);
    if lines.is_empty() {
        return "（暂无 ERROR/WARN 日志）\n".to_string();
    }
    format!("```\n{}\n```\n", lines.join("\n"))
}

/// 导出诊断包到日志目录，返回文件路径。内容不含密钥、prompt 全文与笔记正文。
pub fn export_bundle(root: &Path, config: &AppConfig) -> Result<PathBuf, AppError> {
    let dir = log_dir()?;
    fs::create_dir_all(&dir).map_err(|error| AppError::io(ErrorCode::Internal, &dir, error))?;
    let now = chrono::Local::now();
    let stamp = now.format("%Y%m%d-%H%M%S").to_string();
    let file = dir.join(format!("diagnostics-{stamp}.md"));

    let mut out = String::new();
    out.push_str("# 砚 · 诊断包\n\n");
    let _ = writeln!(out, "- 版本：{}", env!("CARGO_PKG_VERSION"));
    let _ = writeln!(out, "- 构建时间：{}", build_time());
    let _ = writeln!(out, "- 导出时间：{}", now.to_rfc3339());
    let _ = writeln!(out, "- 工作区：{}", root.display());
    let _ = writeln!(out, "- 日志目录：{}", dir.display());

    out.push_str("\n## 数据库\n\n");
    out.push_str(&render_database(root));

    out.push_str("\n## 索引\n\n");
    out.push_str(&render_index(root));

    out.push_str("\n## 配置（已脱敏）\n\n```json\n");
    let config_json =
        serde_json::to_string_pretty(&redact_config(config)).unwrap_or_else(|_| "{}".to_string());
    out.push_str(&config_json);
    out.push_str("\n```\n");

    out.push_str("\n## 最近任务（最多 20 条）\n\n");
    out.push_str(&render_jobs(root));

    out.push_str("\n## 最近错误（最多 20 条）\n\n");
    out.push_str(&render_recent_errors(&dir));

    out.push_str("\n## 最近日志（最多 200 行）\n\n");
    out.push_str(&render_logs(&dir));

    crate::atomic_file::write(&file, out.as_bytes())
        .map_err(|error| AppError::io(ErrorCode::Internal, &file, error))?;
    prune_dir(&dir, "diagnostics-", ".md", KEEP_BUNDLES);
    log::info!("诊断包已导出：{}", file.display());
    Ok(file)
}

fn panic_message(payload: &(dyn std::any::Any + Send)) -> String {
    if let Some(text) = payload.downcast_ref::<&str>() {
        return (*text).to_string();
    }
    if let Some(text) = payload.downcast_ref::<String>() {
        return text.clone();
    }
    "非字符串 panic".to_string()
}

fn render_crash_report(
    context: Option<&CrashContext>,
    payload: &str,
    location: &str,
    backtrace: &str,
) -> String {
    let mut out = String::new();
    out.push_str("# 砚 · 崩溃日志\n\n");
    let _ = writeln!(out, "- 版本：{}", env!("CARGO_PKG_VERSION"));
    let _ = writeln!(out, "- 构建时间：{}", build_time());
    let _ = writeln!(out, "- 时间：{}", chrono::Local::now().to_rfc3339());
    let _ = writeln!(
        out,
        "- workspace：{}",
        context
            .map(|item| item.workspace.as_str())
            .unwrap_or("（未知）")
    );
    let _ = writeln!(
        out,
        "- schema_version：{}",
        context
            .map(|item| item.schema_version.as_str())
            .unwrap_or("（未知）")
    );
    let _ = writeln!(out, "- panic：{}", payload);
    let _ = writeln!(out, "- location：{}", location);
    out.push_str("\n## Backtrace\n\n```\n");
    out.push_str(backtrace);
    out.push_str("\n```\n");
    out
}

fn write_crash_log(payload: &str, location: &str, backtrace: &str) -> Option<PathBuf> {
    let dir = log_dir().ok()?;
    fs::create_dir_all(&dir).ok()?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let seq = CRASH_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let file = dir.join(format!("crash-{stamp}-{seq:04}.log"));
    let context = context_snapshot().map(|(workspace, schema_version)| CrashContext {
        workspace,
        schema_version,
    });
    let report = render_crash_report(context.as_ref(), payload, location, backtrace);
    crate::atomic_file::write(&file, report.as_bytes()).ok()?;
    prune_dir(&dir, "crash-", ".log", KEEP_CRASHES);
    Some(file)
}

/// 安装 panic 钩子：先把崩溃信息落盘到日志目录，再交回原钩子。
pub fn install_panic_hook() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let payload = panic_message(info.payload());
        let location = info
            .location()
            .map(|loc| format!("{}:{}:{}", loc.file(), loc.line(), loc.column()))
            .unwrap_or_else(|| "未知".to_string());
        let backtrace = std::backtrace::Backtrace::force_capture().to_string();
        let _ = write_crash_log(&payload, &location, &backtrace);
        previous(info);
    }));
}

#[cfg(test)]
mod tests;
