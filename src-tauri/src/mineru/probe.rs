use super::{kill_tree, PROBE_TIMEOUT_MS, VERSION_ARGS};
use std::fs;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

pub(super) fn read_head(path: &Path) -> String {
    use std::io::Read;
    let mut buffer = Vec::new();
    let _ = fs::File::open(path).and_then(|file| file.take(4096).read_to_end(&mut buffer));
    String::from_utf8_lossy(&buffer).into_owned()
}

/// stdout/stderr 落临时文件而不是管道：管道写满缓冲区后子进程会阻塞，
/// 而父进程在等它退出，超过 64 KB 的版本输出就会拖到 10s 超时（与 jobs.rs 同口径）。
pub(super) fn run_version(path: &Path) -> Result<String, String> {
    let stamp = uuid::Uuid::new_v4();
    let out_path = std::env::temp_dir().join(format!("touchstone-mineru-{stamp}.out"));
    let err_path = std::env::temp_dir().join(format!("touchstone-mineru-{stamp}.err"));
    let stdout_file = fs::File::create(&out_path)
        .map_err(|error| format!("Failed to create temp file: {error}"))?;
    let stderr_file = fs::File::create(&err_path)
        .map_err(|error| format!("Failed to create temp file: {error}"))?;
    let mut child = Command::new(path)
        .args(VERSION_ARGS)
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout_file))
        .stderr(Stdio::from(stderr_file))
        .spawn()
        .map_err(|error| {
            let _ = fs::remove_file(&out_path);
            let _ = fs::remove_file(&err_path);
            format!("Failed to start: {error}")
        })?;

    let deadline = Instant::now() + Duration::from_millis(PROBE_TIMEOUT_MS);
    let outcome = loop {
        match child.try_wait() {
            Ok(Some(_)) => break Ok(()),
            Ok(None) => {
                if Instant::now() >= deadline {
                    kill_tree(&mut child);
                    break Err("Version probe timed out".to_string());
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
