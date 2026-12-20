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
    }
}
