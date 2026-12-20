import { getCurrentWindow } from '@tauri-apps/api/window';

export async function startWindowDrag(): Promise<void> {
  try {
    await getCurrentWindow().startDragging();
  } catch {
    // 浏览器预览没有原生窗口，忽略。
  }
}
