use crate::error::{AppError, ErrorCode};
use serde::Serialize;

const MAX_TIMEOUT_MS: u64 = 600_000;
const POLL_INTERVAL_MS: u64 = 20;

/// 终止任务进程及其派生进程：Unix 下子进程自成一个进程组，按负号 pid 整组终止，
/// 避免脚本超时后留下孙子进程；其他平台退回到只终止直接子进程。
fn kill_process_tree(child: &mut std::process::Child) {
    #[cfg(unix)]
    {
        // 只用 /bin/kill，不经 shell。
        let _ = std::process::Command::new("/bin/kill")
            .arg("-KILL")
            .arg(format!("-{}", child.id()))
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status();
    }
    let _ = child.kill();
}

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
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Job command must not be empty",
        ));
    }
    if timeout_ms == 0 || timeout_ms > MAX_TIMEOUT_MS {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Job timeout must be within 1..={MAX_TIMEOUT_MS} ms: {timeout_ms}"),
        ));
    }

    let stamp = uuid::Uuid::new_v4();
    let out_path = std::env::temp_dir().join(format!("touchstone-job-{stamp}.out"));
    let err_path = std::env::temp_dir().join(format!("touchstone-job-{stamp}.err"));
    let mut task = std::process::Command::new(command);
    task.args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::from(std::fs::File::create(&out_path)?))
        .stderr(std::process::Stdio::from(std::fs::File::create(&err_path)?));
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // 子进程自成一个进程组，超时才能整组杀掉，不留派生孤儿进程。
        task.process_group(0);
    }
    let spawned = task.spawn();
    let mut child = match spawned {
        Ok(child) => child,
        Err(error) => {
            let _ = std::fs::remove_file(&out_path);
            let _ = std::fs::remove_file(&err_path);
            return Err(AppError::new(
                ErrorCode::Internal,
                format!("Failed to start job command: {error}"),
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
                kill_process_tree(&mut child);
                let _ = child.wait();
                let _ = std::fs::remove_file(&out_path);
                let _ = std::fs::remove_file(&err_path);
                return Err(AppError::new(
                    ErrorCode::Internal,
                    format!("Failed to read job process status: {error}"),
                ));
            }
        }
        if std::time::Instant::now() >= deadline {
            timed_out = true;
            kill_process_tree(&mut child);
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
    use std::fs;
    use tempfile::tempdir;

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

    #[cfg(unix)]
    #[test]
    fn run_program_kills_grandchildren_on_timeout() {
        let dir = tempdir().unwrap();
        let pid_file = dir.path().join("grandchild.pid");
        let script = format!("sleep 30 & echo $! > '{}'; wait", pid_file.display());
        let output = run_program("/bin/sh", &args(&["-c", &script]), 300).unwrap();

        assert_eq!(output.exit_code, -1);
        let pid = fs::read_to_string(&pid_file).unwrap().trim().to_string();
        assert!(!pid.is_empty());
        // 孙进程随进程组被终止后由系统回收；若仍存活则 kill -0 返回成功。
        let mut alive = true;
        for _ in 0..40 {
            let status = std::process::Command::new("/bin/kill")
                .arg("-0")
                .arg(&pid)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status();
            match status {
                Ok(result) if result.success() => {
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                _ => {
                    alive = false;
                    break;
                }
            }
        }
        assert!(!alive, "孙进程 {pid} 在超时后仍存活");
    }

    #[test]
    fn run_program_rejects_empty_command_and_invalid_timeout() {
        assert_eq!(
            run_program("  ", &[], 1_000).unwrap_err().code,
            "INVALID_INPUT"
        );
        assert_eq!(
            run_program("/bin/sh", &[], 0).unwrap_err().code,
            "INVALID_INPUT"
        );
        assert_eq!(
            run_program("/bin/sh", &[], MAX_TIMEOUT_MS + 1)
                .unwrap_err()
                .code,
            "INVALID_INPUT"
        );
    }
}
