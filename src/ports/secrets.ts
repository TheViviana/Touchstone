/**
 * 本地凭据的最小读写面（ADR 0036）：Key 只写不读，前端永远拿不到明文。
 * 桌面端由 Tauri 适配器转给 Rust；浏览器预览不注入。
 */
export interface SecretStore {
  hasLlmKey(): Promise<boolean>;
  setLlmKey(key: string): Promise<void>;
  clearLlmKey(): Promise<void>;
  hasMineruKey(): Promise<boolean>;
  setMineruKey(key: string): Promise<void>;
  clearMineruKey(): Promise<void>;
}
