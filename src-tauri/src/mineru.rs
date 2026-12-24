use crate::error::AppError;
use crate::secret_store;
use crate::workspace;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

/// 探测只跑这一个固定 argv，不接受调用方给参数。
pub const VERSION_ARGS: [&str; 1] = ["--version"];
pub const PROBE_TIMEOUT_MS: u64 = 10_000;
pub const MIN_TIMEOUT_MS: u64 = 1_000;
pub const MAX_TIMEOUT_MS: u64 = 1_800_000;
pub const TMP_PREFIX: &str = ".touchstone/tmp/mineru";
pub const ORIGINALS_PREFIX: &str = "inbox/originals";
pub const TELEMETRY_ENV: &str = "MINERU_TELEMETRY_DISABLED";
pub const BIN_ENV: &str = "TOUCHSTONE_MINERU_BIN";
pub const UNZIP_BIN: &str = "/usr/bin/unzip";
pub const EXTRACT_TIMEOUT_MS: u64 = 120_000;
pub const CANDIDATE_NAMES: [&str; 1] = ["mineru-kit"];
pub const ALLOWED_TIERS: [&str; 4] = ["flash", "basic", "standard", "advanced"];
pub const ALLOWED_OCR_MODES: [&str; 3] = ["auto", "txt", "ocr"];
pub const PID_FILE: &str = ".touchstone/locks/mineru.pid";

/// 导入本来就串行；这里再兜一层，避免 WebView 并发拉起多个外部进程。
static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Debug)]
pub struct CommandSpec {
    pub bin: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub timeout_ms: u64,
}

#[derive(Debug, PartialEq, Eq)]
pub struct ProbeOutcome {
    pub found: bool,
    pub bin: Option<String>,
    pub version_output: Option<String>,
    pub reason: Option<String>,
}

struct BusyGuard;

impl BusyGuard {
    fn acquire() -> Result<Self, AppError> {
        if BUSY.swap(true, Ordering::SeqCst) {
            return Err(AppError::new(
                "STATE_INVALID",
                "MinerU 正在解析另一个文件，请稍后再试",
            ));
        }
        Ok(Self)
    }
}

impl Drop for BusyGuard {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::SeqCst);
    }
}

pub fn clamp_timeout(timeout_ms: u64) -> u64 {
    timeout_ms.clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS)
}

/// 二进制必须是绝对路径、普通文件、带执行位；不做 PATH 搜索，探测已给出绝对路径。
pub fn validate_bin(bin: &str) -> Result<PathBuf, AppError> {
    let path = Path::new(bin);
    if !path.is_absolute() {
        return Err(AppError::new("STATE_INVALID", "MinerU 路径必须是绝对路径"));
    }
    let metadata = fs::metadata(path)
        .map_err(|_| AppError::new("STATE_INVALID", format!("MinerU 不存在或不可读：{bin}")))?;
    if !metadata.is_file() {
        return Err(AppError::new(
            "STATE_INVALID",
            format!("MinerU 不是普通文件：{bin}"),
        ));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o111 == 0 {
            return Err(AppError::new(
                "STATE_INVALID",
                format!("MinerU 没有执行权限：{bin}"),
            ));
        }
    }
    Ok(path.to_path_buf())
}

/// 经白名单解析后的 parse 参数；`--api-key`/`--remote-url` 永远不接受，Token 只走环境变量。
#[derive(Debug, PartialEq, Eq)]
pub struct ParsePlan {
    pub input: String,
    pub output: String,
    pub tier: Option<String>,
    pub ocr_mode: Option<String>,
    pub remote: bool,
}

fn invalid_args() -> AppError {
    AppError::new("STATE_INVALID", "MinerU 参数不符合固定 argv 约定")
}

/// argv 白名单：`parse <输入> --output <目录> --format zip`，可选
/// `--tier <档位>`、`--ocr-mode <模式>`、`--remote`，其余一律拒绝。
pub fn check_parse_args(args: &[String]) -> Result<ParsePlan, AppError> {
    if args.len() < 6 || args[0] != "parse" {
        return Err(invalid_args());
    }
    let input = args[1].clone();
    let mut output: Option<String> = None;
    let mut format: Option<String> = None;
    let mut tier: Option<String> = None;
    let mut ocr_mode: Option<String> = None;
    let mut remote = false;
    let mut index = 2;
    while index < args.len() {
        match args[index].as_str() {
            "--remote" => {
                if remote {
                    return Err(invalid_args());
                }
                remote = true;
                index += 1;
            }
            "--output" | "--format" | "--tier" | "--ocr-mode" => {
                let flag = args[index].as_str();
                let value = args.get(index + 1).ok_or_else(invalid_args)?.clone();
                match flag {
                    "--output" if output.is_none() => output = Some(value),
                    "--format" if format.is_none() && value == "zip" => format = Some(value),
                    "--tier" if tier.is_none() && ALLOWED_TIERS.contains(&value.as_str()) => {
                        tier = Some(value)
                    }
                    "--ocr-mode"
                        if ocr_mode.is_none() && ALLOWED_OCR_MODES.contains(&value.as_str()) =>
                    {
                        ocr_mode = Some(value)
                    }
                    _ => return Err(invalid_args()),
                }
                index += 2;
            }
            _ => return Err(invalid_args()),
        }
    }
    let output = output.ok_or_else(invalid_args)?;
    format.ok_or_else(invalid_args)?;
    Ok(ParsePlan {
        input,
        output,
        tier,
        ocr_mode,
        remote,
    })
}

/// 只读 `inbox/originals/` 下的原件；符号链接逃逸由 `resolve_inside` + 前缀复核拦住。
pub fn validate_input(root: &Path, input: &str) -> Result<PathBuf, AppError> {
    if !input.starts_with(ORIGINALS_PREFIX) {
        return Err(AppError::new("FILE_ESCAPE", "外部引擎只允许读取原件"));
    }
    let resolved = workspace::resolve_inside(root, input)?;
    let originals = root.canonicalize()?.join(ORIGINALS_PREFIX);
    let canonical = resolved
        .canonicalize()
        .map_err(|_| AppError::new("STATE_INVALID", format!("原件不存在：{input}")))?;
    if !canonical.starts_with(&originals) {
        return Err(AppError::new("FILE_ESCAPE", "原件路径逃逸 inbox/originals"));
    }
    Ok(canonical)
}

/// 只写 `.touchstone/tmp/mineru/<job>/`，且工作目录必须就是该目录。
pub fn validate_output(root: &Path, output: &str, cwd: &str) -> Result<PathBuf, AppError> {
    if !output.starts_with(TMP_PREFIX) {
        return Err(AppError::new(
            "FILE_ESCAPE",
            "外部引擎只允许写 .touchstone/tmp/mineru",
        ));
    }
    if cwd != output {
        return Err(AppError::new("STATE_INVALID", "工作目录必须是临时输出目录"));
    }
    let path = workspace::resolve_inside(root, output)?;
    Ok(path)
}

fn pid_file_path(root: &Path) -> PathBuf {
    root.join(PID_FILE)
}

fn write_pid_file(path: &Path, pid: u32) -> Result<(), AppError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, format!("{pid}\n"))?;
    Ok(())
}

/// 子进程正常退出/超时被杀时移除 pid 文件；父进程崩溃时留下，供下次启动回收。
struct PidGuard {
    path: PathBuf,
}

impl Drop for PidGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

/// 只认 argv 里带 `mineru-kit` 的进程，避免 pid 复用后误杀无关进程组。
fn is_mineru_process(pid: u32) -> bool {
    let output = Command::new("/bin/ps")
        .arg("-o")
        .arg("command=")
        .arg("-p")
        .arg(pid.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output();
    match output {
        Ok(result) if result.status.success() => {
            String::from_utf8_lossy(&result.stdout).contains("mineru-kit")
        }
        _ => false,
    }
}

fn kill_group(pid: u32) {
    let _ = Command::new("/bin/kill")
        .arg("-KILL")
        .arg(format!("-{pid}"))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

/// 启动时回收上次进程异常退出遗留的 MinerU 进程组，必须在 prune_tmp 之前调用。
/// 返回被终止的 pid；没有残留或 pid 已被其它进程复用时返回 None。
pub fn recover_orphan(root: &Path) -> Result<Option<u32>, AppError> {
    let path = pid_file_path(root);
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    let _ = fs::remove_file(&path);
    let Ok(pid) = text.trim().parse::<u32>() else {
        return Ok(None);
    };
    if pid == 0 || !is_mineru_process(pid) {
        return Ok(None);
    }
    kill_group(pid);
    Ok(Some(pid))
}

/// 解析：校验 → 串行守卫 → 固定 argv 子进程 → 超时杀进程组。
/// 远程模式把 Token 从本地凭据文件注入子进程环境变量，绝不出现在 argv 或错误信息里。
pub fn run_spec(root: &Path, spec: &CommandSpec) -> Result<i32, AppError> {
    run_spec_with_key(root, spec, secret_store::require_mineru_key)
}

fn run_spec_with_key(
    root: &Path,
    spec: &CommandSpec,
    resolve_key: impl Fn() -> Result<String, AppError>,
) -> Result<i32, AppError> {
    let bin = validate_bin(&spec.bin)?;
    let plan = check_parse_args(&spec.args)?;
    let input_path = validate_input(root, &plan.input)?;
    let out_dir = validate_output(root, &plan.output, &spec.cwd)?;
    let _busy = BusyGuard::acquire()?;
    let remote_key = if plan.remote {
        Some(resolve_key()?)
    } else {
        None
    };
    fs::create_dir_all(&out_dir)?;

    let mut command = Command::new(&bin);
    command
        .arg("parse")
        .arg(&input_path)
        .arg("--output")
        .arg(&out_dir)
        .arg("--format")
        .arg("zip")
        .env_remove("MINERU_API_KEY");
    if let Some(tier) = plan.tier {
        command.arg("--tier").arg(tier);
    }
    if let Some(ocr_mode) = plan.ocr_mode {
        command.arg("--ocr-mode").arg(ocr_mode);
    }
    if let Some(key) = remote_key {
        command.arg("--remote").env("MINERU_API_KEY", key);
    }
    command
        .current_dir(&out_dir)
        .env(TELEMETRY_ENV, "1")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // 子进程自成一个进程组，超时才能整组杀掉，不留 Python 孤儿。
        command.process_group(0);
    }

    let mut child = command.spawn().map_err(|error| {
        AppError::new("IMPORT_PARSE_FAILED", format!("无法启动 MinerU：{error}"))
    })?;
    let pid_path = pid_file_path(root);
    if let Err(error) = write_pid_file(&pid_path, child.id()) {
        kill_tree(&mut child);
        let _ = child.wait();
        return Err(error);
    }
    let _pid_guard = PidGuard { path: pid_path };
    wait_with_timeout(
        &mut child,
        Duration::from_millis(clamp_timeout(spec.timeout_ms)),
    )
}

fn wait_with_timeout(child: &mut Child, timeout: Duration) -> Result<i32, AppError> {
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status.code().unwrap_or(-1)),
            Ok(None) => {
                if Instant::now() >= deadline {
                    kill_tree(child);
                    let _ = child.wait();
                    return Err(AppError::new(
                        "IMPORT_PARSE_FAILED",
                        format!("MinerU 解析超时（{} 秒），已终止子进程", timeout.as_secs()),
                    ));
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(error) => {
                return Err(AppError::new("IMPORT_PARSE_FAILED", error.to_string()));
            }
        }
    }
}

fn kill_tree(child: &mut Child) {
    #[cfg(unix)]
    {
        // 负号 pid 表示整组；只用 /bin/kill，不经 shell。
        let _ = Command::new("/bin/kill")
            .arg("-KILL")
            .arg(format!("-{}", child.id()))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
}

/// 候选顺序：显式配置 → 环境变量 → PATH 上的 mineru-kit/mineru，去重保序。
pub fn candidate_bins(
    configured: Option<&str>,
    from_env: Option<String>,
    path_var: Option<String>,
) -> Vec<String> {
    let mut bins: Vec<String> = Vec::new();
    let mut push = |value: &str| {
        let trimmed = value.trim();
        if !trimmed.is_empty() && !bins.iter().any(|item| item == trimmed) {
            bins.push(trimmed.to_string());
        }
    };

    if let Some(value) = configured {
        push(value);
    }
    if let Some(value) = from_env.as_deref() {
        push(value);
    }
    if let Some(path) = path_var {
        for dir in path.split(':').filter(|dir| !dir.trim().is_empty()) {
            for name in CANDIDATE_NAMES {
                push(&format!("{}/{}", dir.trim_end_matches('/'), name));
            }
        }
    }
    bins
}

fn read_head(path: &Path) -> String {
    use std::io::Read;
    let mut buffer = Vec::new();
    let _ = fs::File::open(path).and_then(|file| file.take(4096).read_to_end(&mut buffer));
    String::from_utf8_lossy(&buffer).into_owned()
}

/// stdout/stderr 落临时文件而不是管道：管道写满缓冲区后子进程会阻塞，
/// 而父进程在等它退出，超过 64 KB 的版本输出就会拖到 10s 超时（与 jobs.rs 同口径）。
fn run_version(path: &Path) -> Result<String, String> {
    let stamp = uuid::Uuid::new_v4();
    let out_path = std::env::temp_dir().join(format!("touchstone-mineru-{stamp}.out"));
    let err_path = std::env::temp_dir().join(format!("touchstone-mineru-{stamp}.err"));
    let stdout_file =
        fs::File::create(&out_path).map_err(|error| format!("无法创建临时文件：{error}"))?;
    let stderr_file =
        fs::File::create(&err_path).map_err(|error| format!("无法创建临时文件：{error}"))?;
    let mut child = Command::new(path)
        .args(VERSION_ARGS)
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout_file))
        .stderr(Stdio::from(stderr_file))
        .spawn()
        .map_err(|error| {
            let _ = fs::remove_file(&out_path);
            let _ = fs::remove_file(&err_path);
            format!("无法启动：{error}")
        })?;

    let deadline = Instant::now() + Duration::from_millis(PROBE_TIMEOUT_MS);
    let outcome = loop {
        match child.try_wait() {
            Ok(Some(_)) => break Ok(()),
            Ok(None) => {
                if Instant::now() >= deadline {
                    kill_tree(&mut child);
                    break Err("探测版本超时".to_string());
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(error) => {
                kill_tree(&mut child);
                break Err(error.to_string());
            }
        }
    };

    let text = format!("{}\n{}", read_head(&out_path), read_head(&err_path));
    let _ = fs::remove_file(&out_path);
    let _ = fs::remove_file(&err_path);
    outcome?;
    // 版本输出只留前 200 字：探测结果不需要更多，也不把引擎日志带回界面。
    Ok(text.trim().chars().take(200).collect())
}

pub fn probe_bins(bins: &[String]) -> ProbeOutcome {
    let mut failure: Option<ProbeOutcome> = None;
    for bin in bins {
        if !Path::new(bin).is_file() {
            continue;
        }
        match run_version(Path::new(bin)) {
            Ok(output) => {
                return ProbeOutcome {
                    found: true,
                    bin: Some(bin.clone()),
                    version_output: Some(output),
                    reason: None,
                };
            }
            Err(reason) => {
                failure.get_or_insert(ProbeOutcome {
                    found: false,
                    bin: Some(bin.clone()),
                    version_output: None,
                    reason: Some(reason),
                });
            }
        }
    }
    failure.unwrap_or_else(|| ProbeOutcome {
        found: false,
        bin: None,
        version_output: None,
        reason: Some(format!(
            "未找到 {}：可用 {} 指定绝对路径",
            CANDIDATE_NAMES.join(" / "),
            BIN_ENV
        )),
    })
}

/// 清理只允许动临时根目录下的子目录，不删根、不越界。
pub fn cleanup(root: &Path, dir: &str) -> Result<bool, AppError> {
    let trimmed = dir.trim_end_matches('/');
    if !trimmed.starts_with(TMP_PREFIX) || trimmed == TMP_PREFIX {
        return Err(AppError::new(
            "FILE_ESCAPE",
            "只允许清理 .touchstone/tmp/mineru 下的子目录",
        ));
    }
    let path = workspace::resolve_inside(root, trimmed)?;
    if !path.exists() {
        return Ok(false);
    }
    fs::remove_dir_all(&path)?;
    Ok(true)
}

/// 解 zip 产物：只接受临时目录内的 `.zip`，解到临时目录内，并复核产物没有越界。
pub fn extract_archive(root: &Path, archive: &str, dest: &str) -> Result<bool, AppError> {
    extract_archive_with(root, archive, dest, UNZIP_BIN)
}

pub fn extract_archive_with(
    root: &Path,
    archive: &str,
    dest: &str,
    bin: &str,
) -> Result<bool, AppError> {
    if !archive.starts_with(TMP_PREFIX) || !dest.starts_with(TMP_PREFIX) {
        return Err(AppError::new(
            "FILE_ESCAPE",
            "只允许在 .touchstone/tmp/mineru 下解压产物",
        ));
    }
    if !archive.ends_with(".zip") {
        return Err(AppError::new("STATE_INVALID", "只接受 .zip 产物"));
    }
    let archive_path = workspace::resolve_inside(root, archive)?;
    let dest_path = workspace::resolve_inside(root, dest)?;
    fs::create_dir_all(&dest_path)?;

    let mut child = Command::new(bin)
        .arg("-o")
        .arg("-q")
        .arg(&archive_path)
        .arg("-d")
        .arg(&dest_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| AppError::new("IMPORT_PARSE_FAILED", format!("无法启动解压：{error}")))?;
    let code = wait_with_timeout(&mut child, Duration::from_millis(EXTRACT_TIMEOUT_MS))?;
    if code != 0 {
        return Err(AppError::new(
            "IMPORT_PARSE_FAILED",
            format!("解压产物失败（退出码 {code}）"),
        ));
    }
    ensure_within(&dest_path)?;
    Ok(true)
}

/// 解压后复核：产物必须留在目标目录内，且不允许出现符号链接。
fn ensure_within(dest: &Path) -> Result<(), AppError> {
    let base = dest.canonicalize()?;
    let mut stack = vec![dest.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let metadata = fs::symlink_metadata(entry.path())?;
            if metadata.file_type().is_symlink() {
                return Err(AppError::new("FILE_ESCAPE", "解压产物包含符号链接"));
            }
            if metadata.is_dir() {
                stack.push(entry.path());
                continue;
            }
            let canonical = entry.path().canonicalize()?;
            if !canonical.starts_with(&base) {
                return Err(AppError::new("FILE_ESCAPE", "解压产物跳出临时目录"));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod edge_tests;
#[cfg(test)]
mod tests;
