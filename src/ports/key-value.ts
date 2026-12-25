/**
 * 本机键值存储端口：浏览器 localStorage、测试内存实现都实现它。
 * services 只依赖这个接口，不直接访问 `globalThis.localStorage`，
 * 这样存储后端可由组合根替换，测试也不需要伪造宿主全局对象。
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}
