use crate::config;
use crate::error::AppError;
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

pub fn workspace_root() -> Result<PathBuf, AppError> {
    if let Ok(value) = std::env::var("TOUCHSTONE_WORKSPACE") {
        if !value.trim().is_empty() {
            return Ok(PathBuf::from(value));
        }
    }
    let (app_config, _) = config::load_or_create()?;
    Ok(PathBuf::from(app_config.workspace))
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
    match fs::symlink_metadata(&tmp) {
        Ok(meta) if meta.is_dir() => {
            fs::remove_dir_all(&tmp)?;
            Ok(true)
        }
        Ok(_) => Ok(false),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.into()),
    }
}

pub fn resolve_inside(root: &Path, relative: &str) -> Result<PathBuf, AppError> {
    if relative.trim().is_empty() {
        return Err(AppError::new("FILE_ESCAPE", "路径为空"));
    }

    let requested = Path::new(relative);
    if requested.is_absolute() {
        return Err(AppError::new("FILE_ESCAPE", "不允许绝对路径"));
    }
    for component in requested.components() {
        match component {
            Component::Normal(_) | Component::CurDir => {}
            _ => return Err(AppError::new("FILE_ESCAPE", "路径包含越界片段")),
        }
    }

    fs::create_dir_all(root)?;
    let root_canonical = root.canonicalize()?;
    let candidate = root_canonical.join(requested);

    if candidate.exists() {
        let resolved = candidate.canonicalize()?;
        if !resolved.starts_with(&root_canonical) {
            return Err(AppError::new("FILE_ESCAPE", "符号链接逃逸工作区"));
        }
    }

    let mut ancestor = candidate.as_path();
    while !ancestor.exists() {
        ancestor = ancestor
            .parent()
            .ok_or_else(|| AppError::new("FILE_ESCAPE", "无法解析父目录"))?;
    }
    let ancestor_canonical = ancestor.canonicalize()?;
    if !ancestor_canonical.starts_with(&root_canonical) {
        return Err(AppError::new("FILE_ESCAPE", "父目录逃逸工作区"));
    }

    Ok(candidate)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;
    use tempfile::tempdir;

    #[test]
    fn rejects_parent_segments() {
        let root = tempdir().unwrap();
        assert!(resolve_inside(root.path(), "../etc/passwd").is_err());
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
    fn workspace_root_env_and_config_fallback_plus_prune_variants() {
        let _guard = crate::TEST_CONFIG_ENV_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        std::env::set_var("TOUCHSTONE_WORKSPACE", root.path());
        assert_eq!(workspace_root().unwrap(), root.path());
        std::env::remove_var("TOUCHSTONE_WORKSPACE");
        let cfg_dir = tempdir().unwrap();
        std::env::set_var("TOUCHSTONE_CONFIG_DIR", cfg_dir.path());
        let expected = config::load_or_create().unwrap().0.workspace;
        assert_eq!(workspace_root().unwrap(), PathBuf::from(expected));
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
}
