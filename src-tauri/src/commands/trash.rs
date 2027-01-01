use crate::error::{AppError, ErrorCode};
use crate::state::AppState;
use crate::trash::{self, TrashEntry, TrashRestoreResult};
use std::path::PathBuf;
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

async fn list_for_root(root: PathBuf) -> Result<Vec<TrashEntry>, AppError> {
    tauri::async_runtime::spawn_blocking(move || trash::list(&root))
        .await
        .map_err(join_error)?
}

async fn restore_for_root(root: PathBuf, id: String) -> Result<TrashRestoreResult, AppError> {
    tauri::async_runtime::spawn_blocking(move || trash::restore(&root, &id))
        .await
        .map_err(join_error)?
}

async fn clear_for_root(root: PathBuf) -> Result<u32, AppError> {
    let removed = tauri::async_runtime::spawn_blocking(move || trash::clear(&root))
        .await
        .map_err(join_error)??;
    Ok(u32::try_from(removed).unwrap_or(u32::MAX))
}

/// 列出回收站备份（最新在前，最多 100 条）。
#[tauri::command(async)]
pub async fn trash_list(state: State<'_, AppState>) -> Result<Vec<TrashEntry>, AppError> {
    list_for_root(state.workspace().root().to_path_buf()).await
}

/// 把指定回收站备份恢复到原路径；目标已存在时先原子移入回收站。
#[tauri::command(async)]
pub async fn trash_restore(
    state: State<'_, AppState>,
    id: String,
) -> Result<TrashRestoreResult, AppError> {
    restore_for_root(state.workspace().root().to_path_buf(), id).await
}

/// 一键清空回收站全部备份，返回删除的备份目录数。
#[tauri::command(async)]
pub async fn trash_clear(state: State<'_, AppState>) -> Result<u32, AppError> {
    clear_for_root(state.workspace().root().to_path_buf()).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fs_ops;
    use crate::workspace::ensure_layout;
    use tempfile::tempdir;

    #[test]
    fn root_helpers_list_and_restore_backups() {
        let root = tempdir().unwrap();
        ensure_layout(root.path()).unwrap();
        fs_ops::write_atomic(root.path(), "library/a.md", "old").unwrap();
        fs_ops::write_atomic(root.path(), "library/a.md", "new").unwrap();
        let entries =
            tauri::async_runtime::block_on(list_for_root(root.path().to_path_buf())).unwrap();
        assert_eq!(entries.len(), 1);
        let restored = tauri::async_runtime::block_on(restore_for_root(
            root.path().to_path_buf(),
            entries[0].id.clone(),
        ))
        .unwrap();
        assert_eq!(restored.path, "library/a.md");
        assert_eq!(
            fs_ops::read_text(root.path(), "library/a.md").unwrap(),
            "old"
        );
        let error = tauri::async_runtime::block_on(restore_for_root(
            root.path().to_path_buf(),
            "..".into(),
        ))
        .unwrap_err();
        assert_eq!(error.code, "FILE_ESCAPE");
        let cleared =
            tauri::async_runtime::block_on(clear_for_root(root.path().to_path_buf())).unwrap();
        assert_eq!(cleared, 1);
        let after =
            tauri::async_runtime::block_on(list_for_root(root.path().to_path_buf())).unwrap();
        assert!(after.is_empty());
    }
}
