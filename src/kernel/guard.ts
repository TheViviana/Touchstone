/** 判断未知值是否为普通对象（非 null、非数组）：解析落盘 JSON 时统一用它收窄类型。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
