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
  /** 图像生成 Key：缺省时 Rust 侧会回退使用模型服务 Key。 */
  hasImageKey(): Promise<boolean>;
  setImageKey(key: string): Promise<void>;
  clearImageKey(): Promise<void>;
  /** 语音合成 Key：缺省时 Rust 侧会回退使用模型服务 Key。 */
  hasTtsKey(): Promise<boolean>;
  setTtsKey(key: string): Promise<void>;
  clearTtsKey(): Promise<void>;
  /** 语音转写 Key：缺省时 Rust 侧依次回退语音合成 Key、模型服务 Key。 */
  hasSttKey(): Promise<boolean>;
  setSttKey(key: string): Promise<void>;
  clearSttKey(): Promise<void>;
}
