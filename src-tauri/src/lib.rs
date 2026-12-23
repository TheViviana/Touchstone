mod commands;
mod config;
mod db;
mod error;
mod fs_ops;
mod jobs;
mod mineru;
mod publish_lock;
mod workspace;

pub use error::AppError;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|_app| {
            let root = workspace::workspace_root()?;
            workspace::ensure_layout(&root)?;
            db::migrate(&root)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_info,
            commands::app::config_load,
            commands::app::workspace_resolve,
            commands::fs::fs_read_text,
            commands::fs::fs_read_bytes,
            commands::fs::fs_write_atomic,
            commands::fs::fs_write_bytes,
            commands::fs::fs_list,
            commands::fs::fs_ensure_dir,
            commands::fs::fs_stat,
            commands::fs::fs_move_to_trash,
            commands::fs::hash_file,
            commands::fs::publish_lock_acquire,
            commands::fs::publish_lock_release,
            commands::imports::import_store_original,
            commands::jobs::job_enqueue,
            commands::jobs::job_finish,
            commands::jobs::job_status,
            commands::jobs::job_list,
            commands::jobs::run_job,
            commands::db::db_migrate,
            commands::db::db_stats,
            commands::mineru::mineru_probe,
            commands::mineru::mineru_run,
            commands::mineru::mineru_cleanup,
            commands::mineru::mineru_extract,
        ])
        .run(tauri::generate_context!())
        .expect("砚启动失败");
}
