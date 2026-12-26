//! `run_job` 的唯一合法形态（ADR 0026）。
//!
//! 前端只能请求「索引重建」这一条固定 argv：解释器 + `index_build.py` + 三个固定开关。
//! 任何偏差一律 `STATE_INVALID`（fail closed），不做「宽松放行」——`run_job` 是
//! 唯一能把外部进程拉起来的入口，宽一点就等于任意命令执行。

use crate::config::AppConfig;
use crate::error::{AppError, ErrorCode};
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

/// 唯一允许执行的重建脚本名。
pub const SCRIPT_NAME: &str = "index_build.py";
/// 工作区内固定三处：发布目录、索引文件、清单文件。
const DOCS_DIR: &str = "custom-documents";
const INDEX_FILE: &str = ".touchstone/rag/chunks.jsonl";
const ARG_COUNT: usize = 7;
/// 可选索引参数固定 5 组（10 段），顺序固定、越界拒绝。
const INDEX_ARG_COUNT: usize = 10;

fn invalid(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::StateInvalid, message)
}

/// 规范化：绝对路径 + 最长已存在祖先 canonicalize 后拼回缺失部分。
/// 不 `create_dir_all`——守卫只读，不因校验改动磁盘。
fn normalize(path: &Path) -> Option<PathBuf> {
    if !path.is_absolute() {
        return None;
    }
    let mut missing: Vec<&OsStr> = Vec::new();
    let mut current = path;
    loop {
        if current.exists() {
            let mut resolved = current.canonicalize().ok()?;
            for part in missing.iter().rev() {
                resolved.push(part);
            }
            return Some(resolved);
        }
        missing.push(current.file_name()?);
        current = current.parent()?;
    }
}

/// 允许的解释器：配置里的 `rag_python`，以及 `python3`（默认值兜底）。
fn allowed_interpreters(config: &AppConfig) -> [&str; 2] {
    let configured = config.rag_python.trim();
    if configured.is_empty() {
        ["python3", "python3"]
    } else {
        [configured, "python3"]
    }
}

/// 前端实际使用的脚本目录：只认配置（可被运行时 `TOUCHSTONE_RAG_TOOLS` 覆盖）；留空即未配置，守卫直接拒绝。
fn tools_dir(config: &AppConfig) -> Option<&str> {
    let configured = config.rag_tools_dir.trim();
    (!configured.is_empty()).then_some(configured)
}

/// 校验「索引重建」固定形态；通过则调用方可以放心 `jobs::run_program`。
pub fn validate_run_job(
    root: &Path,
    command: &str,
    args: &[String],
    config: &AppConfig,
) -> Result<(), AppError> {
    let executable = command.trim();
    if !allowed_interpreters(config).contains(&executable) {
        return Err(invalid(format!(
            "run_job 只允许索引重建的解释器（{} / python3），当前为 {executable}",
            config.rag_python.trim()
        )));
    }
    if args.len() != ARG_COUNT && args.len() != ARG_COUNT + INDEX_ARG_COUNT {
        return Err(invalid(format!(
            "run_job 只允许索引重建的固定 argv（{ARG_COUNT} 或 {} 段），当前 {} 段",
            ARG_COUNT + INDEX_ARG_COUNT,
            args.len()
        )));
    }
    let (core, tail) = args.split_at(ARG_COUNT);
    let [script, docs_flag, docs_dir, out_flag, out_file, manifest_flag, manifest_file] = core
    else {
        return Err(invalid("run_job 只允许索引重建的固定 argv"));
    };
    if docs_flag != "--docs-dir" || out_flag != "--out" || manifest_flag != "--manifest" {
        return Err(invalid(
            "run_job 参数顺序必须是 --docs-dir / --out / --manifest",
        ));
    }

    let root_path = normalize(root).ok_or_else(|| invalid("工作区根路径无法规范化"))?;
    let configured_tools = tools_dir(config).ok_or_else(|| {
        invalid(
            "未配置 RAG2 工具目录：请在 config.toml 设置 rag_tools_dir，或设置环境变量 TOUCHSTONE_RAG_TOOLS",
        )
    })?;
    let tools = normalize(Path::new(configured_tools))
        .ok_or_else(|| invalid("索引重建脚本目录无法规范化"))?;

    let script_path = normalize(Path::new(script))
        .ok_or_else(|| invalid("索引重建脚本必须是绝对路径且可解析"))?;
    if script_path != tools.join(SCRIPT_NAME) {
        return Err(invalid(format!(
            "run_job 只允许执行 {SCRIPT_NAME}（{}）",
            tools.join(SCRIPT_NAME).display()
        )));
    }

    let expected_docs = root_path.join(DOCS_DIR);
    if normalize(Path::new(docs_dir)) != Some(expected_docs.clone()) {
        return Err(invalid(format!(
            "run_job 的 --docs-dir 只能是工作区内的 {}",
            expected_docs.display()
        )));
    }

    let index = root_path.join(INDEX_FILE);
    let expected_out = normalize(&index).ok_or_else(|| invalid("索引文件路径无法规范化"))?;
    let expected_manifest = PathBuf::from(format!("{}.manifest.json", expected_out.display()));
    if normalize(Path::new(out_file)) != Some(expected_out.clone()) {
        return Err(invalid(format!(
            "run_job 的 --out 只能是工作区内的 {}",
            expected_out.display()
        )));
    }
    if normalize(Path::new(manifest_file)) != Some(expected_manifest.clone()) {
        return Err(invalid(format!(
            "run_job 的 --manifest 只能是工作区内的 {}",
            expected_manifest.display()
        )));
    }
    if !tail.is_empty() {
        validate_index_tail(tail)?;
    }
    Ok(())
}

fn parse_bounded(flag: &str, raw: &str, min: u32, max: u32) -> Result<u32, AppError> {
    let value: u32 = raw
        .parse()
        .map_err(|_| invalid(format!("{flag} 必须是整数，当前为 {raw}")))?;
    if value < min || value > max {
        return Err(invalid(format!("{flag} 必须在 {min}–{max} 之间")));
    }
    Ok(value)
}

/// 索引参数：只允许 `--model/--max-chars/--min-chars/--overlap/--section-max-chars` 固定顺序。
fn validate_index_tail(tail: &[String]) -> Result<(), AppError> {
    let [model_flag, model, max_flag, max_raw, min_flag, min_raw, overlap_flag, overlap_raw, section_flag, section_raw] =
        tail
    else {
        return Err(invalid("run_job 索引参数必须是固定 5 组"));
    };
    if model_flag != "--model"
        || max_flag != "--max-chars"
        || min_flag != "--min-chars"
        || overlap_flag != "--overlap"
        || section_flag != "--section-max-chars"
    {
        return Err(invalid(
            "run_job 索引参数顺序必须是 --model / --max-chars / --min-chars / --overlap / --section-max-chars",
        ));
    }
    let trimmed = model.trim();
    if trimmed.is_empty()
        || trimmed != model
        || trimmed.len() > 200
        || trimmed.starts_with('-')
        || trimmed.chars().any(char::is_control)
    {
        return Err(invalid("run_job 的 --model 不合法"));
    }
    let max_chars = parse_bounded("--max-chars", max_raw, 200, 4000)?;
    let min_chars = parse_bounded("--min-chars", min_raw, 20, 2000)?;
    let overlap = parse_bounded("--overlap", overlap_raw, 0, 1000)?;
    let section_max = parse_bounded("--section-max-chars", section_raw, 400, 8000)?;
    if min_chars > max_chars || overlap > max_chars || section_max < max_chars {
        return Err(invalid(
            "run_job 索引参数关系不合法：需满足 min≤max、overlap≤max、section≥max",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    struct Fixture {
        root: tempfile::TempDir,
        tools: tempfile::TempDir,
        config: AppConfig,
    }

    impl Fixture {
        fn new() -> Self {
            let root = tempdir().unwrap();
            let tools = tempdir().unwrap();
            fs::create_dir_all(root.path().join(".touchstone/rag")).unwrap();
            fs::write(tools.path().join(SCRIPT_NAME), "print('ok')\n").unwrap();
            let config = AppConfig {
                rag_tools_dir: tools.path().to_string_lossy().to_string(),
                rag_python: "python3".to_string(),
                ..AppConfig::default()
            };
            Self {
                root,
                tools,
                config,
            }
        }

        fn args(&self) -> Vec<String> {
            let root = self.root.path().to_string_lossy();
            vec![
                format!("{}/{}", self.tools.path().to_string_lossy(), SCRIPT_NAME),
                "--docs-dir".to_string(),
                format!("{root}/{DOCS_DIR}"),
                "--out".to_string(),
                format!("{root}/{INDEX_FILE}"),
                "--manifest".to_string(),
                format!("{root}/{INDEX_FILE}.manifest.json"),
            ]
        }

        fn validate(&self, command: &str, args: &[String]) -> Result<(), AppError> {
            validate_run_job(self.root.path(), command, args, &self.config)
        }
    }

    #[test]
    fn accepts_index_build_shape() {
        let fixture = Fixture::new();
        fixture.validate("python3", &fixture.args()).unwrap();
    }

    #[test]
    fn accepts_configured_interpreter_alongside_python3() {
        let mut fixture = Fixture::new();
        fixture.config.rag_python = "/opt/venv/bin/python".to_string();
        fixture
            .validate("/opt/venv/bin/python", &fixture.args())
            .unwrap();
        fixture.validate("python3", &fixture.args()).unwrap();
    }

    #[test]
    fn rejects_any_other_executable() {
        let fixture = Fixture::new();
        for command in ["/bin/sh", "/bin/zsh", "python", "/usr/bin/python3", ""] {
            assert_eq!(
                fixture.validate(command, &fixture.args()).unwrap_err().code,
                "STATE_INVALID",
                "命令 {command} 必须被拒"
            );
        }
    }

    #[test]
    fn rejects_python_dash_c_and_other_scripts() {
        let fixture = Fixture::new();
        assert_eq!(
            fixture
                .validate("python3", &["-c".to_string(), "print(1)".to_string()])
                .unwrap_err()
                .code,
            "STATE_INVALID"
        );
        let foreign = tempdir().unwrap();
        fs::write(foreign.path().join(SCRIPT_NAME), "print('evil')\n").unwrap();
        let mut args = fixture.args();
        args[0] = format!("{}/{}", foreign.path().to_string_lossy(), SCRIPT_NAME);
        assert_eq!(
            fixture.validate("python3", &args).unwrap_err().code,
            "STATE_INVALID"
        );
    }

    #[test]
    fn rejects_paths_outside_workspace() {
        let fixture = Fixture::new();
        let outside = tempdir().unwrap();
        let mut escaped_out = fixture.args();
        escaped_out[4] = format!("{}/chunks.jsonl", outside.path().to_string_lossy());
        assert_eq!(
            fixture.validate("python3", &escaped_out).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut escaped_docs = fixture.args();
        escaped_docs[2] = format!("{}/docs", outside.path().to_string_lossy());
        assert_eq!(
            fixture.validate("python3", &escaped_docs).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut traversed = fixture.args();
        traversed[4] = format!(
            "{}/{INDEX_FILE}",
            fixture.root.path().join("..").to_string_lossy()
        );
        assert_eq!(
            fixture.validate("python3", &traversed).unwrap_err().code,
            "STATE_INVALID"
        );
    }

    #[test]
    fn rejects_relative_and_malformed_argv() {
        let fixture = Fixture::new();
        let mut relative = fixture.args();
        relative[0] = SCRIPT_NAME.to_string();
        assert_eq!(
            fixture.validate("python3", &relative).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut short = fixture.args();
        short.pop();
        assert_eq!(
            fixture.validate("python3", &short).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut long = fixture.args();
        long.push("--extra".to_string());
        assert_eq!(
            fixture.validate("python3", &long).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut swapped = fixture.args();
        swapped[1] = "--out".to_string();
        swapped[3] = "--docs-dir".to_string();
        assert_eq!(
            fixture.validate("python3", &swapped).unwrap_err().code,
            "STATE_INVALID"
        );
    }

    #[test]
    fn empty_tools_dir_is_rejected_without_any_fallback_path() {
        let fixture = Fixture::new();
        let mut config = fixture.config.clone();
        config.rag_tools_dir = String::new();
        let error =
            validate_run_job(fixture.root.path(), "python3", &fixture.args(), &config).unwrap_err();
        assert_eq!(error.code, "STATE_INVALID");
        assert!(error.message.contains("rag_tools_dir"));
        assert!(error.message.contains("TOUCHSTONE_RAG_TOOLS"));
    }

    fn with_index_tail(fixture: &Fixture) -> Vec<String> {
        let mut args = fixture.args();
        args.extend(
            [
                "--model",
                "bge-m3-mlx-4bit",
                "--max-chars",
                "700",
                "--min-chars",
                "150",
                "--overlap",
                "110",
                "--section-max-chars",
                "1800",
            ]
            .map(str::to_string),
        );
        args
    }

    #[test]
    fn accepts_fixed_index_parameter_tail() {
        let fixture = Fixture::new();
        fixture
            .validate("python3", &with_index_tail(&fixture))
            .unwrap();
    }

    #[test]
    fn rejects_extra_or_invalid_index_parameters() {
        let fixture = Fixture::new();
        let base = with_index_tail(&fixture);

        let mut wrong_order = base.clone();
        wrong_order[7] = "--min-chars".to_string();
        wrong_order[9] = "--max-chars".to_string();
        assert_eq!(
            fixture.validate("python3", &wrong_order).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut bad_model = base.clone();
        bad_model[8] = "--api-key".to_string();
        assert_eq!(
            fixture.validate("python3", &bad_model).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut bad_max = base.clone();
        bad_max[10] = "99999".to_string();
        assert_eq!(
            fixture.validate("python3", &bad_max).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut bad_relation = base.clone();
        bad_relation[14] = "800".to_string();
        assert_eq!(
            fixture.validate("python3", &bad_relation).unwrap_err().code,
            "STATE_INVALID"
        );

        let mut missing_value = base;
        missing_value.pop();
        assert_eq!(
            fixture
                .validate("python3", &missing_value)
                .unwrap_err()
                .code,
            "STATE_INVALID"
        );
    }

    #[test]
    fn rejects_empty_tools_dir_with_actionable_message() {
        let mut fixture = Fixture::new();
        fixture.config.rag_tools_dir = "   ".to_string();
        let error = fixture.validate("python3", &fixture.args()).unwrap_err();
        assert_eq!(error.code, "STATE_INVALID");
        assert!(error.message.contains("rag_tools_dir"));
        assert!(error.message.contains("TOUCHSTONE_RAG_TOOLS"));
    }
}
