mod commands;
mod config;
mod config_save;
mod db;
mod error;
mod fs_ops;
mod http_egress;
mod job_guard;
mod jobs;
mod mineru;
mod publish_lock;
mod rag_index;
mod secret_store;
mod trash;
mod workspace;

pub use error::AppError;

#[cfg(test)]
pub(crate) static TEST_CONFIG_ENV_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(http_egress::EgressState::default())
        .setup(|_app| {
            let root = workspace::workspace_root()?;
            workspace::ensure_layout(&root)?;
            db::migrate(&root)?;
            // 回收站只保留 30 天（ADR 0027）。清理失败只影响磁盘占用，不拦启动。
            if let Err(error) = trash::prune(&root) {
                eprintln!("回收站清理跳过：{error}");
            }
            // 先回收上次崩溃遗留的 MinerU 进程组，再清理临时目录，避免删掉仍在写入的目录。
            if let Err(error) = mineru::recover_orphan(&root) {
                eprintln!("MinerU 残留进程回收跳过：{error}");
            }
            // 任务记录与 jsonl 按天数与条数双上限清理（ADR 0009 修订）。
            if let Err(error) = jobs::prune(&root, jobs::RETENTION_DAYS, jobs::MAX_RETAINED_JOBS) {
                eprintln!("任务记录清理跳过：{error}");
            }
            // 上次进程崩溃遗留的临时转换目录在启动时清掉。
            if let Err(error) = workspace::prune_tmp(&root) {
                eprintln!("临时目录清理跳过：{error}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_info,
            commands::app::config_load,
            commands::app::config_save,
            commands::app::open_external_url,
            commands::app::workspace_resolve,
            commands::fs::fs_read_text,
            commands::fs::fs_read_bytes,
            commands::fs::fs_write_atomic,
            commands::fs::fs_write_bytes,
            commands::fs::fs_list,
            commands::fs::fs_ensure_dir,
            commands::fs::fs_stat,
            commands::fs::fs_move_file,
            commands::fs::fs_move_to_trash,
            commands::fs::hash_file,
            commands::fs::publish_lock_acquire,
            commands::fs::publish_lock_release,
            commands::imports::import_store_original,
            commands::jobs::job_enqueue,
            commands::jobs::job_finish,
            commands::jobs::job_status,
            commands::jobs::job_list,
            commands::jobs::job_clear,
            commands::jobs::run_job,
            commands::db::db_migrate,
            commands::db::db_stats,
            commands::db::db_rebuild_from_markdown,
            commands::mineru::mineru_probe,
            commands::mineru::mineru_run,
            commands::mineru::mineru_cleanup,
            commands::mineru::mineru_extract,
            commands::http::rag_http,
            commands::http::rag_ask_stream,
            commands::http::llm_http,
            commands::http::llm_models,
            commands::http::llm_chat_stream,
            commands::http::translate_http,
            commands::http::http_cancel,
            commands::rag::rag_index_commit,
            commands::rag::rag_index_status,
            commands::rag::rag_index_reload,
            commands::rag::rag_index_search,
            commands::rag::llm_embed,
            commands::rag::llm_rerank,
            commands::secrets::llm_key_status,
            commands::secrets::llm_key_set,
            commands::secrets::llm_key_clear,
            commands::secrets::mineru_key_status,
            commands::secrets::mineru_key_set,
            commands::secrets::mineru_key_clear,
            commands::secrets::image_key_status,
            commands::secrets::image_key_set,
            commands::secrets::image_key_clear,
            commands::secrets::tts_key_status,
            commands::secrets::tts_key_set,
            commands::secrets::tts_key_clear,
            commands::secrets::stt_key_status,
            commands::secrets::stt_key_set,
            commands::secrets::stt_key_clear,
            commands::media::image_models,
            commands::media::image_generate,
            commands::media::image_fetch,
            commands::media::tts_models,
            commands::media::tts_speech,
            commands::media::stt_models,
            commands::media::stt_transcribe,
        ])
        .run(tauri::generate_context!())
        .expect("砚启动失败");
}
