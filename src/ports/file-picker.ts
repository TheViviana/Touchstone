/** 系统文件选择端口：只暴露「选中哪些路径」，不暴露任何平台 API 细节。 */
export interface FilePicker {
  pick(options?: { extensions?: string[] }): Promise<string[]>;
}
