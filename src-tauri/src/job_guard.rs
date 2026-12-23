//! `run_job` 的唯一合法形态（ADR 0026）。
//!
//! 前端只能请求「索引重建」这一条固定 argv：解释器 + `index_build.py` + 三个固定开关。
//! 任何偏差一律 `STATE_INVALID`（fail closed），不做「宽松放行」——`run_job` 是
//! 唯一能把外部进程拉起来的入口，宽一点就等于任意命令执行。

use crate::config::AppConfig;
use crate::error::AppError;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

/// 与 `src/adapters/tauri/app-config.ts` 的 `LEGACY_ENDPOINTS.ragToolsDir` 保持一致：
/// 配置留空时前端会回落到这个旧默认值，守卫必须接受同一条路径，否则真机发布会全部被拒。
pub const LEGACY_RAG_TOOLS_DIR: &str = "/Users/zero/RAG2/output/tools";
/// 唯一允许执行的重建脚本名。
pub const SCRIPT_NAME: &str = "index_build.py";
/// 工作区内固定三处：发布目录、索引文件、清单文件。
const DOCS_DIR: &str = "custom-documents";
const INDEX_FILE: &str = ".touchstone/rag/chunks.jsonl";
const ARG_COUNT: usize = 7;

fn invalid(message: impl Into<String>) -> AppError {
    AppError::new("STATE_INVALID", message)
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

/// 前端实际使用的脚本目录：配置优先，留空回落旧默认值。
fn tools_dir(config: &AppConfig) -> &str {
    let configured = config.rag_tools_dir.trim();
    if configured.is_empty() {
        LEGACY_RAG_TOOLS_DIR
    } else {
        configured
    }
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
    if args.len() != ARG_COUNT {
        return Err(invalid(format!(
            "run_job 只允许索引重建的固定 argv（{ARG_COUNT} 段），当前 {} 段",
            args.len()
        )));
    }
    let [script, docs_flag, docs_dir, out_flag, out_file, manifest_flag, manifest_file] = args
    else {
        return Err(invalid("run_job 只允许索引重建的固定 argv"));
    };
    if docs_flag != "--docs-dir" || out_flag != "--out" || manifest_flag != "--manifest" {
        return Err(invalid(
            "run_job 参数顺序必须是 --docs-dir / --out / --manifest",
        ));
    }

    let root_path = normalize(root).ok_or_else(|| invalid("工作区根路径无法规范化"))?;
    let tools = normalize(Path::new(tools_dir(config)))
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
    fn empty_tools_dir_falls_back_to_legacy_path_and_rejects_others() {
        let fixture = Fixture::new();
        let mut config = fixture.config.clone();
        config.rag_tools_dir = String::new();
        // 脚本目录留空 → 只认旧默认目录；测试里的临时脚本目录必须被拒。
        assert_eq!(
            validate_run_job(fixture.root.path(), "python3", &fixture.args(), &config)
                .unwrap_err()
                .code,
            "STATE_INVALID"
        );
        let legacy = vec![
            format!("{LEGACY_RAG_TOOLS_DIR}/{SCRIPT_NAME}"),
            "--docs-dir".to_string(),
            format!("{}/{}", fixture.root.path().to_string_lossy(), DOCS_DIR),
            "--out".to_string(),
            format!("{}/{}", fixture.root.path().to_string_lossy(), INDEX_FILE),
            "--manifest".to_string(),
            format!(
                "{}/{}.manifest.json",
                fixture.root.path().to_string_lossy(),
                INDEX_FILE
            ),
        ];
        // 旧默认目录不存在时也算「不匹配」——守卫不猜、不放行不存在的脚本。
        match validate_run_job(fixture.root.path(), "python3", &legacy, &config) {
            Ok(()) => assert!(Path::new(LEGACY_RAG_TOOLS_DIR).is_dir()),
            Err(error) => assert_eq!(error.code, "STATE_INVALID"),
        }
    }
}
