use super::*;
use std::os::unix::fs::PermissionsExt;
use std::sync::{Mutex, MutexGuard};
use std::time::Instant;
use tempfile::tempdir;

/// 并发守卫是进程级的，测试之间必须串行跑 `run_spec`，否则会互相顶掉。
static RUN_LOCK: Mutex<()> = Mutex::new(());

fn run_lock() -> MutexGuard<'static, ()> {
    RUN_LOCK.lock().unwrap_or_else(|error| error.into_inner())
}

fn workspace_root() -> tempfile::TempDir {
    let root = tempdir().unwrap();
    workspace::ensure_layout(root.path()).unwrap();
    root
}

fn fake_bin(dir: &Path, body: &str) -> String {
    let path = dir.join("mineru-kit");
    fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
    let mut perms = fs::metadata(&path).unwrap().permissions();
    perms.set_mode(0o755);
    fs::set_permissions(&path, perms).unwrap();
    path.to_string_lossy().to_string()
}

fn parse_spec(bin: String, out: &str, timeout_ms: u64) -> CommandSpec {
    CommandSpec {
        bin,
        args: vec![
            "parse".to_string(),
            "inbox/originals/a.pdf".to_string(),
            "--output".to_string(),
            out.to_string(),
            "--format".to_string(),
            "zip".to_string(),
        ],
        cwd: out.to_string(),
        timeout_ms,
    }
}

fn seed_original(root: &Path) {
    fs::write(root.join("inbox/originals/a.pdf"), b"%PDF-1.4").unwrap();
}

#[test]
fn rejects_argv_outside_whitelist() {
    let _serial = run_lock();
    let root = workspace_root();
    let spec = CommandSpec {
        bin: fake_bin(root.path(), "exit 0"),
        args: vec!["rm".to_string(), "-rf".to_string(), "/".to_string()],
        cwd: ".touchstone/tmp/mineru/job".to_string(),
        timeout_ms: 1_000,
    };
    let error = run_spec(root.path(), &spec).unwrap_err();
    assert_eq!(error.code, "INVALID_INPUT");

    // 只换输出格式也不行：`markdown` 不含 Middle JSON，结构与 Markdown 无法交叉核对。
    let mut markdown = parse_spec(
        fake_bin(root.path(), "exit 0"),
        ".touchstone/tmp/mineru/job",
        1_000,
    );
    markdown.args[5] = "markdown".to_string();
    assert_eq!(
        run_spec(root.path(), &markdown).unwrap_err().code,
        "INVALID_INPUT"
    );
}

#[test]
fn rejects_inputs_outside_originals_and_outputs_outside_tmp() {
    let _serial = run_lock();
    let root = workspace_root();
    seed_original(root.path());
    let bin = fake_bin(root.path(), "exit 0");

    let mut outside_input = parse_spec(bin.clone(), ".touchstone/tmp/mineru/job", 1_000);
    outside_input.args[1] = "inbox/imports/a.json".to_string();
    assert_eq!(
        run_spec(root.path(), &outside_input).unwrap_err().code,
        "FILE_ESCAPE"
    );

    let mut outside_output = parse_spec(bin.clone(), "staging/job", 1_000);
    outside_output.cwd = "staging/job".to_string();
    assert_eq!(
        run_spec(root.path(), &outside_output).unwrap_err().code,
        "FILE_ESCAPE"
    );

    let mut mismatched_cwd = parse_spec(bin, ".touchstone/tmp/mineru/job", 1_000);
    mismatched_cwd.cwd = ".touchstone/tmp/mineru/other".to_string();
    assert_eq!(
        run_spec(root.path(), &mismatched_cwd).unwrap_err().code,
        "INVALID_INPUT"
    );
}

#[test]
fn runs_fixed_command_and_returns_exit_code() {
    let _serial = run_lock();
    let root = workspace_root();
    seed_original(root.path());
    let spec = parse_spec(
        fake_bin(root.path(), "exit 3"),
        ".touchstone/tmp/mineru/job-1",
        5_000,
    );

    assert_eq!(run_spec(root.path(), &spec).unwrap(), 3);
    assert!(root.path().join(".touchstone/tmp/mineru/job-1").is_dir());
    assert!(!pid_file_path(root.path()).exists());
}

#[test]
fn recovers_and_kills_orphan_mineru_process_group() {
    let _serial = run_lock();
    let root = workspace_root();
    let bin = fake_bin(root.path(), "sleep 30");
    let mut command = Command::new(&bin);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command.spawn().unwrap();
    let pid = child.id();
    let path = pid_file_path(root.path());
    write_pid_file(&path, pid).unwrap();

    assert_eq!(recover_orphan(root.path()).unwrap(), Some(pid));

    let status = child.wait().unwrap();
    assert!(!status.success());
    assert!(!path.exists());
    assert_eq!(recover_orphan(root.path()).unwrap(), None);
}

#[test]
fn recover_orphan_ignores_invalid_missing_and_unrelated_pid() {
    let _serial = run_lock();
    let root = workspace_root();
    let path = pid_file_path(root.path());
    assert_eq!(recover_orphan(root.path()).unwrap(), None);

    write_pid_file(&path, u32::MAX).unwrap();
    assert_eq!(recover_orphan(root.path()).unwrap(), None);
    assert!(!path.exists());

    fs::write(&path, "not-a-pid\n").unwrap();
    assert_eq!(recover_orphan(root.path()).unwrap(), None);
    assert!(!path.exists());

    write_pid_file(&path, std::process::id()).unwrap();
    assert_eq!(recover_orphan(root.path()).unwrap(), None);
    assert!(!path.exists());
}

#[test]
fn kills_process_group_on_timeout() {
    let _serial = run_lock();
    let root = workspace_root();
    seed_original(root.path());
    let spec = parse_spec(
        fake_bin(root.path(), "sleep 30"),
        ".touchstone/tmp/mineru/job-2",
        1_000,
    );

    let started = Instant::now();
    let error = run_spec(root.path(), &spec).unwrap_err();

    assert_eq!(error.code, "IMPORT_PARSE_FAILED");
    assert!(error.message.contains("timed out"));
    assert!(started.elapsed() < Duration::from_secs(10));
}

#[test]
fn rejects_relative_or_non_executable_bin() {
    let root = workspace_root();
    assert_eq!(
        validate_bin("mineru-kit").unwrap_err().code,
        "INVALID_INPUT"
    );

    let plain = root.path().join("plain.txt");
    fs::write(&plain, "not a program").unwrap();
    let error = validate_bin(&plain.to_string_lossy()).unwrap_err();
    assert!(error.message.contains("not executable"));
}

#[test]
fn candidate_bins_are_ordered_and_deduped() {
    let bins = candidate_bins(
        Some("/opt/mineru-kit"),
        Some("/env/mineru".to_string()),
        Some("/usr/bin:/opt/homebrew/bin".to_string()),
    );
    assert_eq!(bins[0], "/opt/mineru-kit");
    assert_eq!(bins[1], "/env/mineru");
    assert_eq!(bins.len(), 4);
    assert!(bins.contains(&"/usr/bin/mineru-kit".to_string()));

    let dup = candidate_bins(
        Some("/opt/mineru-kit"),
        Some("/opt/mineru-kit".to_string()),
        None,
    );
    assert_eq!(dup, vec!["/opt/mineru-kit".to_string()]);
}

#[test]
fn probe_reports_version_or_reason() {
    let root = workspace_root();
    let bin = fake_bin(root.path(), "echo 'mineru-kit 2.1.0'");

    let found = probe_bins(&[bin.clone(), "/nope/mineru".to_string()]);
    assert!(found.found);
    assert_eq!(found.bin, Some(bin));
    assert!(found.version_output.unwrap().contains("2.1.0"));

    let missing = probe_bins(&[]);
    assert!(!missing.found);
    assert!(missing.reason.unwrap().contains(BIN_ENV));
}

#[test]
fn cleanup_only_touches_tmp_subdirectories() {
    let root = workspace_root();
    let job = root.path().join(".touchstone/tmp/mineru/job-3");
    fs::create_dir_all(&job).unwrap();
    fs::write(job.join("a.md"), "# 报告").unwrap();

    assert_eq!(
        cleanup(root.path(), TMP_PREFIX).unwrap_err().code,
        "FILE_ESCAPE"
    );
    assert!(cleanup(root.path(), ".touchstone/tmp/mineru/job-3").unwrap());
    assert!(!cleanup(root.path(), ".touchstone/tmp/mineru/job-3").unwrap());
    assert!(!job.exists());
}

#[test]
fn extract_requires_tmp_paths_and_zip_suffix() {
    let root = workspace_root();
    assert_eq!(
        extract_archive(root.path(), "staging/a.zip", ".touchstone/tmp/mineru/job")
            .unwrap_err()
            .code,
        "FILE_ESCAPE"
    );
    assert_eq!(
        extract_archive(
            root.path(),
            ".touchstone/tmp/mineru/a.txt",
            ".touchstone/tmp/mineru/job"
        )
        .unwrap_err()
        .code,
        "INVALID_INPUT"
    );
}

#[test]
fn extract_writes_into_job_dir_and_rejects_symlink_escape() {
    let root = workspace_root();
    let job = root.path().join(".touchstone/tmp/mineru/job-x");
    fs::create_dir_all(&job).unwrap();
    fs::write(job.join("report.zip"), b"zip").unwrap();
    let archive = ".touchstone/tmp/mineru/job-x/report.zip";

    let ok = fake_bin(root.path(), "printf '# 报告' > \"$5/markdown.md\"");
    assert!(extract_archive_with(
        root.path(),
        archive,
        ".touchstone/tmp/mineru/job-x/out",
        &ok
    )
    .unwrap());
    assert!(job.join("out/markdown.md").is_file());

    // 产物里出现符号链接即视为越界，直接拒绝。
    let sneaky = fake_bin(root.path(), "ln -s /etc/passwd \"$5/link\"");
    let error = extract_archive_with(
        root.path(),
        archive,
        ".touchstone/tmp/mineru/job-x/out2",
        &sneaky,
    )
    .unwrap_err();
    assert_eq!(error.code, "FILE_ESCAPE");
}

#[test]
fn probe_does_not_hang_on_large_output() {
    let root = workspace_root();
    let bin = fake_bin(
        root.path(),
        "awk 'BEGIN { for (i = 0; i < 20000; i++) print \"mineru-kit 2.1.0 padding padding padding\" }'",
    );
    let started = Instant::now();

    let found = probe_bins(&[bin]);

    assert!(found.found);
    assert!(found.version_output.unwrap().contains("2.1.0"));
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[test]
fn check_parse_args_accepts_tier_ocr_and_remote_only() {
    let base = vec![
        "parse".to_string(),
        "inbox/originals/a.pdf".to_string(),
        "--output".to_string(),
        ".touchstone/tmp/mineru/job".to_string(),
        "--format".to_string(),
        "zip".to_string(),
        "--tier".to_string(),
        "standard".to_string(),
        "--ocr-mode".to_string(),
        "ocr".to_string(),
    ];
    let plan = check_parse_args(&base).unwrap();
    assert_eq!(plan.input, "inbox/originals/a.pdf");
    assert_eq!(plan.output, ".touchstone/tmp/mineru/job");
    assert_eq!(plan.tier.as_deref(), Some("standard"));
    assert_eq!(plan.ocr_mode.as_deref(), Some("ocr"));
    assert!(!plan.remote);

    let mut remote = base.clone();
    remote.push("--remote".to_string());
    assert!(check_parse_args(&remote).unwrap().remote);

    for bad in [
        vec![
            "parse",
            "inbox/originals/a.pdf",
            "--output",
            ".touchstone/tmp/mineru/job",
            "--format",
            "zip",
            "--api-key",
            "leak",
        ],
        vec![
            "parse",
            "inbox/originals/a.pdf",
            "--output",
            ".touchstone/tmp/mineru/job",
            "--format",
            "zip",
            "--remote-url",
            "https://evil.example",
        ],
        vec![
            "parse",
            "inbox/originals/a.pdf",
            "--output",
            ".touchstone/tmp/mineru/job",
            "--format",
            "zip",
            "--tier",
            "ultra",
        ],
        vec![
            "parse",
            "inbox/originals/a.pdf",
            "--output",
            ".touchstone/tmp/mineru/job",
            "--format",
            "zip",
            "--ocr-mode",
            "force",
        ],
        vec![
            "parse",
            "inbox/originals/a.pdf",
            "--output",
            ".touchstone/tmp/mineru/job",
            "--format",
            "zip",
            "--remote",
            "--remote",
        ],
        vec![
            "parse",
            "inbox/originals/a.pdf",
            "--output",
            ".touchstone/tmp/mineru/job",
            "--format",
        ],
    ] {
        let args: Vec<String> = bad.into_iter().map(String::from).collect();
        assert_eq!(check_parse_args(&args).unwrap_err().code, "INVALID_INPUT");
    }

    let mut no_format = base.clone();
    no_format.truncate(4);
    assert_eq!(
        check_parse_args(&no_format).unwrap_err().code,
        "INVALID_INPUT"
    );
}

#[test]
fn remote_mode_injects_key_via_env_never_argv() {
    let _serial = run_lock();
    let root = workspace_root();
    seed_original(root.path());
    let bin = fake_bin(
        root.path(),
        "printf '%s' \"${MINERU_API_KEY:-none}\" > \"$4/key.txt\"; printf '%s' \"$*\" > \"$4/args.txt\"",
    );
    let mut spec = parse_spec(bin, ".touchstone/tmp/mineru/job-remote", 5_000);
    spec.args.push("--remote".to_string());

    let code = run_spec_with_key(root.path(), &spec, || Ok("mu-secret".to_string())).unwrap();
    assert_eq!(code, 0);
    let out = root.path().join(".touchstone/tmp/mineru/job-remote");
    assert_eq!(
        fs::read_to_string(out.join("key.txt")).unwrap(),
        "mu-secret"
    );
    let args = fs::read_to_string(out.join("args.txt")).unwrap();
    assert!(args.contains("--remote"));
    assert!(!args.contains("mu-secret"));
}

#[test]
fn remote_mode_fails_before_spawn_when_key_missing() {
    let _serial = run_lock();
    let root = workspace_root();
    seed_original(root.path());
    let bin = fake_bin(root.path(), "exit 0");
    let mut spec = parse_spec(bin, ".touchstone/tmp/mineru/job-nokey", 5_000);
    spec.args.push("--remote".to_string());

    let error = run_spec_with_key(root.path(), &spec, || {
        Err(AppError::new(
            ErrorCode::LlmAuthFailed,
            "尚未配置 MinerU API Key",
        ))
    })
    .unwrap_err();
    assert_eq!(error.code, "LLM_AUTH_FAILED");
    assert!(error.message.contains("MinerU API Key"));
    assert!(!root
        .path()
        .join(".touchstone/tmp/mineru/job-nokey")
        .exists());
}

#[test]
fn local_mode_removes_inherited_remote_key() {
    let _serial = run_lock();
    let root = workspace_root();
    seed_original(root.path());
    let bin = fake_bin(
        root.path(),
        "printf '%s' \"${MINERU_API_KEY:-none}\" > \"$4/key.txt\"",
    );
    let spec = parse_spec(bin, ".touchstone/tmp/mineru/job-local", 5_000);
    std::env::set_var("MINERU_API_KEY", "should-not-leak");
    let code = run_spec_with_key(root.path(), &spec, || {
        Err(AppError::new(ErrorCode::StateInvalid, "不应调用"))
    });
    std::env::remove_var("MINERU_API_KEY");
    assert_eq!(code.unwrap(), 0);
    let key =
        fs::read_to_string(root.path().join(".touchstone/tmp/mineru/job-local/key.txt")).unwrap();
    assert_eq!(key, "none");
}

#[test]
fn parse_version_output_handles_common_shapes() {
    assert_eq!(
        crate::mineru::parse_version_output("mineru-kit 2.1.0"),
        Some("2.1.0".to_string())
    );
    assert_eq!(
        crate::mineru::parse_version_output("mineru-kit version 4.4.6\nbuild abc"),
        Some("4.4.6".to_string())
    );
    assert_eq!(
        crate::mineru::parse_version_output("v1.2"),
        Some("1.2.0".to_string())
    );
    assert_eq!(crate::mineru::parse_version_output("1.2.3.4"), None);
    assert_eq!(crate::mineru::parse_version_output("build 12"), None);
    assert_eq!(crate::mineru::parse_version_output(""), None);
}

#[test]
fn probe_bins_exposes_parsed_version() {
    let root = workspace_root();
    let bin = fake_bin(root.path(), "echo 'mineru-kit 2.1.0'");
    let found = probe_bins(&[bin]);
    assert_eq!(found.version.as_deref(), Some("2.1.0"));
    let missing = probe_bins(&[]);
    assert_eq!(missing.version, None);
}
