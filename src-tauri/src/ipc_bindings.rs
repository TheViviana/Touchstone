//! P1-1 试点：从 Rust 命令签名导出前端 TypeScript 绑定（ADR 0068）。
//! 仅在测试/生成路径使用，不接入运行时 `invoke_handler`，不改变 `lib.rs` 的注册表。

use specta_typescript::Typescript;
use std::error::Error;
use std::fs;
use std::path::{Path, PathBuf};
use tauri_specta::{collect_commands, Builder};

const GENERATED_RELATIVE: &str = "../src/adapters/tauri/ipc-bindings.generated.ts";

fn export_to(path: &Path) -> Result<(), Box<dyn Error>> {
    let builder = Builder::<tauri::Wry>::new().commands(collect_commands![
        crate::commands::trash::trash_list,
        crate::commands::trash::trash_restore,
        crate::commands::trash::trash_clear
    ]);
    builder.export(Typescript::default(), path)?;
    Ok(())
}

fn generated_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(GENERATED_RELATIVE)
}

/// 生成物正文：跳过 Node 写入的生成说明与 `// source-digest:` 头部。
fn body_after_header(text: &str) -> Option<&str> {
    let marker = "// source-digest: sha256:";
    let index = text.find(marker)?;
    let rest = &text[index..];
    let newline = rest.find('\n')?;
    Some(rest[newline + 1..].trim_start_matches('\n'))
}

/// 导出到临时目录供 `pnpm gen:ipc-bindings` 读取，并与仓库生成物比对正文（锁定漂移）。
#[test]
fn ipc_bindings_snapshot() -> Result<(), Box<dyn Error>> {
    let dir = tempfile::tempdir()?;
    let exported = dir.path().join("ipc-bindings.generated.ts");
    export_to(&exported)?;
    let content = fs::read_to_string(&exported)?;
    println!("IPC_BINDINGS_SNAPSHOT={}", serde_json::to_string(&content)?);
    assert!(
        content.contains("\"trash_list\""),
        "导出内容缺少 trash_list"
    );
    assert!(
        content.contains("\"trash_restore\""),
        "导出内容缺少 trash_restore"
    );
    assert!(
        content.contains("\"trash_clear\""),
        "导出内容缺少 trash_clear"
    );
    let committed = generated_path();
    let stored = fs::read_to_string(&committed).map_err(|error| {
        format!(
            "缺少生成物 {}：请运行 pnpm gen:ipc-bindings（{error}）",
            committed.display()
        )
    })?;
    let body = body_after_header(&stored)
        .ok_or_else(|| format!("{} 缺少 source-digest 头部", committed.display()))?;
    if body != content {
        return Err(format!(
            "{} 与 Rust 导出不一致：请运行 pnpm gen:ipc-bindings",
            committed.display()
        )
        .into());
    }
    Ok(())
}
