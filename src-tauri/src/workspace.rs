use crate::config;
use crate::error::{AppError, ErrorCode};
use std::fs;
use std::path::{Component, Path, PathBuf};

const LAYOUT: &[&str] = &[
    "inbox/originals",
    "inbox/imports",
    "staging",
    "library",
    "projects",
    "prompts",
    "attachments",
    "translations",
    ".touchstone/coverage",
    ".touchstone/publish-log",
    ".touchstone/jobs",
    ".touchstone/trash",
    ".touchstone/locks",
    ".touchstone/cache/translation",
    ".touchstone/generations",
];

/// 启动时解析一次工作区根（`AppState::init` 调用）；命令层不得直接调用。
/// 配置文件已存在但其中 workspace 目录不存在时拒绝启动，绝不自动造出空工作区掩盖"笔记被移走"。
pub(crate) fn resolve_root() -> Result<PathBuf, AppError> {
    let (source, path) = match std::env::var("TOUCHSTONE_WORKSPACE") {
        Ok(value) if !value.trim().is_empty() => ("TOUCHSTONE_WORKSPACE", PathBuf::from(value)),
        _ => {
            let config_existed = config::config_path()?.exists();
            let (app_config, _) = config::load_or_create()?;
            let path = PathBuf::from(app_config.workspace);
            if config_existed && !path.is_dir() {
                return Err(AppError::new(
                    ErrorCode::WorkspaceInvalid,
                    format!(
                        "Workspace directory does not exist (it may have been moved or renamed): {}",
                        path.display()
                    ),
                ));
            }
            ("config.toml", path)
        }
    };
    log::info!("工作区根解析：来源={source} 路径={}", path.display());
    Ok(path)
}

pub fn ensure_layout(root: &Path) -> Result<(), AppError> {
    fs::create_dir_all(root)?;
    for relative in LAYOUT {
        fs::create_dir_all(root.join(relative))?;
    }
    Ok(())
}

/// 启动时清掉上次进程异常退出遗留的临时目录（MinerU 转换与解压产物）。
/// 只删真实目录，不跟随符号链接；失败只影响磁盘占用，不阻断启动。
pub fn prune_tmp(root: &Path) -> Result<bool, AppError> {
    let tmp = root.join(".touchstone/tmp");
    let removed = match fs::symlink_metadata(&tmp) {
        Ok(meta) if meta.is_dir() => {
            fs::remove_dir_all(&tmp)?;
            true
        }
        Ok(_) => false,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        Err(error) => return Err(error.into()),
    };
    log::info!("启动清理临时目录：removed={removed}");
    Ok(removed)
}

fn path_error(relative: &str, error: std::io::Error) -> AppError {
    if crate::error::is_eloop_error(&error) {
        AppError::new(
            ErrorCode::FileEscape,
            format!("Symlink loop: cannot resolve path: {relative}"),
        )
        .with_detail(error.to_string())
    } else if crate::error::is_enametoolong_error(&error) {
        AppError::new(
            ErrorCode::InvalidInput,
            format!("Path too long: {relative}"),
        )
        .with_detail(error.to_string())
    } else {
        error.into()
    }
}

pub fn resolve_inside(root: &Path, relative: &str) -> Result<PathBuf, AppError> {
    if relative.trim().is_empty() {
        return Err(AppError::new(ErrorCode::FileEscape, "Path is empty"));
    }

    let requested = Path::new(relative);
    if requested.is_absolute() {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            "Absolute paths are not allowed",
        ));
    }
    for component in requested.components() {
        match component {
            Component::Normal(_) | Component::CurDir => {}
            _ => {
                return Err(AppError::new(
                    ErrorCode::FileEscape,
                    "Path contains an out-of-bounds segment",
                ))
            }
        }
    }

    fs::create_dir_all(root)?;
    let root_canonical = root.canonicalize()?;
    let candidate = root_canonical.join(requested);

    match candidate.canonicalize() {
        Ok(resolved) => {
            if !resolved.starts_with(&root_canonical) {
                return Err(AppError::new(
                    ErrorCode::FileEscape,
                    "Symlink escapes the workspace",
                ));
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            let mut ancestor = candidate.as_path();
            loop {
                match ancestor.canonicalize() {
                    Ok(ancestor_canonical) => {
                        if !ancestor_canonical.starts_with(&root_canonical) {
                            return Err(AppError::new(
                                ErrorCode::FileEscape,
                                "Parent directory escapes the workspace",
                            ));
                        }
                        break;
                    }
                    Err(ancestor_error)
                        if ancestor_error.kind() == std::io::ErrorKind::NotFound =>
                    {
                        ancestor = ancestor.parent().ok_or_else(|| {
                            AppError::new(ErrorCode::FileEscape, "Cannot resolve parent directory")
                        })?;
                    }
                    Err(ancestor_error) => return Err(path_error(relative, ancestor_error)),
                }
            }
        }
        Err(error) => return Err(path_error(relative, error)),
    }

    Ok(candidate)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::Workspace;
    use std::os::unix::fs::symlink;
    use tempfile::tempdir;

    #[test]
    fn rejects_parent_segments() {
        let root = tempdir().unwrap();
        assert!(resolve_inside(root.path(), "../etc/passwd").is_err());
        let empty = resolve_inside(root.path(), "   ").unwrap_err();
        assert_eq!(empty.code, "FILE_ESCAPE");
        assert_eq!(empty.message, "Path is empty");
    }

    #[test]
    fn rejects_absolute_paths() {
        let root = tempdir().unwrap();
        assert!(resolve_inside(root.path(), "/etc/passwd").is_err());
    }

    #[test]
    fn rejects_symlink_escape() {
        let root = tempdir().unwrap();
        let outside = tempdir().unwrap();
        symlink(outside.path(), root.path().join("link")).unwrap();
        assert!(resolve_inside(root.path(), "link/passwd").is_err());
    }

    #[test]
    fn accepts_normal_paths() {
        let root = tempdir().unwrap();
        let resolved = resolve_inside(root.path(), "library/note.md").unwrap();
        assert!(resolved.starts_with(root.path().canonicalize().unwrap()));
    }

    #[test]
    fn ensure_layout_creates_directories() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        assert!(root.path().join("library").is_dir());
        assert!(root.path().join(".touchstone/trash").is_dir());
        assert!(root.path().join(".touchstone/generations").is_dir());
    }

    #[test]
    fn prune_tmp_removes_leftover_tmp_only() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let leftover = root.path().join(".touchstone/tmp/mineru/job-1");
        fs::create_dir_all(&leftover).unwrap();
        fs::write(leftover.join("out.md"), "partial").unwrap();
        fs::write(root.path().join("library/keep.md"), "keep").unwrap();

        assert!(prune_tmp(root.path()).unwrap());
        assert!(!root.path().join(".touchstone/tmp").exists());
        assert!(root.path().join("library/keep.md").is_file());
        assert!(!prune_tmp(root.path()).unwrap());
    }

    #[test]
    fn prune_tmp_does_not_follow_symlink() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let outside = tempdir().unwrap();
        fs::write(outside.path().join("keep.txt"), "keep").unwrap();
        symlink(outside.path(), root.path().join(".touchstone/tmp")).unwrap();

        assert!(!prune_tmp(root.path()).unwrap());
        assert!(outside.path().join("keep.txt").is_file());
    }

    #[test]
    fn resolve_root_env_and_config_fallback_plus_prune_variants() {
        let _guard = crate::TEST_CONFIG_ENV_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        std::env::set_var("TOUCHSTONE_WORKSPACE", root.path());
        assert_eq!(resolve_root().unwrap(), root.path());
        std::env::remove_var("TOUCHSTONE_WORKSPACE");
        let cfg_dir = tempdir().unwrap();
        std::env::set_var("TOUCHSTONE_CONFIG_DIR", cfg_dir.path());
        // 不依赖宿主真实文档目录（macOS 有默认 Vault、Linux CI 没有）：
        // 首次创建 config.toml 后把 workspace 指到已建好的临时工作区，验证无环境变量时走配置回退。
        let (mut cfg, cfg_path) = config::load_or_create().unwrap();
        cfg.workspace = root.path().to_string_lossy().to_string();
        fs::write(&cfg_path, config::default_config_text(&cfg).unwrap()).unwrap();
        assert_eq!(resolve_root().unwrap(), root.path());
        std::env::remove_var("TOUCHSTONE_CONFIG_DIR");

        fs::create_dir_all(root.path().join(".touchstone/tmp")).unwrap();
        assert!(prune_tmp(root.path()).unwrap());
        fs::write(root.path().join(".touchstone/tmp"), "not a dir").unwrap();
        assert!(!prune_tmp(root.path()).unwrap());
        fs::remove_file(root.path().join(".touchstone/tmp")).unwrap();
        assert!(!prune_tmp(root.path()).unwrap());

        let outside = tempdir().unwrap();
        fs::write(outside.path().join("secret.txt"), "x").unwrap();
        symlink(outside.path(), root.path().join("escape-link")).unwrap();
        assert_eq!(
            resolve_inside(root.path(), "escape-link/secret.txt")
                .unwrap_err()
                .code,
            "FILE_ESCAPE"
        );
    }

    #[test]
    fn config_workspace_moved_away_reports_workspace_invalid_without_recreating() {
        let _guard = crate::TEST_CONFIG_ENV_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let cfg_dir = tempdir().unwrap();
        let moved = tempdir().unwrap();
        let workspace_path = moved.path().join("vault");
        std::fs::create_dir_all(&workspace_path).unwrap();
        let cfg = crate::config::AppConfig {
            workspace: workspace_path.to_string_lossy().to_string(),
            ..Default::default()
        };
        std::fs::write(
            cfg_dir.path().join("config.toml"),
            crate::config::default_config_text(&cfg).unwrap(),
        )
        .unwrap();
        std::fs::remove_dir_all(&workspace_path).unwrap();
        std::env::remove_var("TOUCHSTONE_WORKSPACE");
        std::env::set_var("TOUCHSTONE_CONFIG_DIR", cfg_dir.path());

        let error = match Workspace::open() {
            Err(error) => error,
            Ok(_) => panic!("被移走的工作区必须拒绝启动"),
        };
        assert_eq!(error.code, "WORKSPACE_INVALID");
        assert!(error.message.contains("Workspace directory does not exist"));
        assert!(error.message.contains("vault"));
        assert!(!workspace_path.exists(), "不得自动重建被移走的工作区");

        std::env::remove_var("TOUCHSTONE_CONFIG_DIR");
    }

    #[test]
    fn env_workspace_override_still_creates_missing_directory() {
        let _guard = crate::TEST_CONFIG_ENV_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let parent = tempdir().unwrap();
        let workspace_path = parent.path().join("fresh-vault");
        std::env::set_var("TOUCHSTONE_WORKSPACE", &workspace_path);

        let workspace = Workspace::open().unwrap();
        assert_eq!(
            workspace.root(),
            workspace_path.canonicalize().unwrap().as_path()
        );
        assert!(workspace_path.is_dir());

        std::env::remove_var("TOUCHSTONE_WORKSPACE");
    }

    #[test]
    fn rejects_parent_segments_and_symlinks_with_file_escape_code() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        let outside = tempdir().unwrap();
        fs::write(outside.path().join("secret.txt"), "x").unwrap();
        symlink(outside.path(), root.path().join("link")).unwrap();

        for path in [
            "../outside.md",
            "library/../../escape.md",
            "link/secret.txt",
        ] {
            assert_eq!(
                resolve_inside(root.path(), path).unwrap_err().code,
                "FILE_ESCAPE",
                "应当拒绝越界路径 {path}"
            );
        }
    }
}
