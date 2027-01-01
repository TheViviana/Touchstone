/**
 * 桌面真实二进制 E2E 清单（ADR 0064 / ADR 0069）：
 * 固定 6 个会话、20 条断言（RB-01～RB-20），`--list` 与门禁测试共用这一份定义。
 */
export const SESSION_COUNT = 6;
export const ASSERTIONS_TOTAL = 20;
export const OVERALL_TIMEOUT_DEFAULT_MS = 15 * 60 * 1000;
export const CI_DESKTOP_TIMEOUT_MINUTES = 30;

export const SESSIONS = [
  {
    id: 1,
    title: '冷启动、导入、审核保存',
    env: 'primary',
    assertions: [
      {
        id: 'RB-01',
        category: '导入',
        title: '真实二进制冷启动后 workspace-view / import-dropzone 可见',
      },
      { id: 'RB-02', category: '导入', title: '合成拖入桌面端验收.md 后标题与覆盖率结论正确' },
      {
        id: 'RB-03',
        category: '导入',
        title: '进入审核保存后 note-row 与磁盘 Markdown 均含目标正文',
      },
      { id: 'RB-04', category: '发布', title: '点击 note-row 后 publish-panel 可见' },
    ],
  },
  {
    id: 2,
    title: '重启持久化、发布、检索、发布状态',
    env: 'primary',
    assertions: [
      { id: 'RB-05', category: '发布', title: '新一轮冷启动后 note-row 仍含桌面端验收' },
      {
        id: 'RB-06',
        category: '发布',
        title: '发布成功文案含发布成功与文档命中 /docs，状态为已发布',
      },
      { id: 'RB-07', category: '发布', title: '知识库搜索备份后 knowledge-hit 含备份' },
      { id: 'RB-08', category: '发布', title: '切回工作区打开笔记后 note-publish 含 RAG 已发布' },
    ],
  },
  {
    id: 3,
    title: '问答、引用回跳、撤回',
    env: 'primary',
    assertions: [
      {
        id: 'RB-09',
        category: '问答',
        title: '向 chat-input 提问并发送后答案含每周做一次全量备份',
      },
      {
        id: 'RB-10',
        category: '问答',
        title: '点击 citation-chip 后 citation-inspector 含桌面端验收',
      },
      {
        id: 'RB-11',
        category: '问答',
        title: '点击 citation-open 后回到 publish-panel 且状态为已发布',
      },
      { id: 'RB-12', category: '撤回', title: '撤回成功文案与状态正确' },
    ],
  },
  {
    id: 4,
    title: '设置、RAG 状态、诊断、完整性',
    env: 'primary',
    assertions: [
      { id: 'RB-13', category: '设置', title: '设置模型面板可见、模型已发现、LLM 密钥已配置' },
      {
        id: 'RB-14',
        category: '设置',
        title: '点击 rag-test-connection 后 rag-message 含连接成功',
      },
      { id: 'RB-15', category: '设置', title: '诊断面板显示注入的临时工作区路径与索引状态' },
      { id: 'RB-16', category: '设置', title: '完整性检查报告可见且显示未发现不一致' },
    ],
  },
  {
    id: 5,
    title: '旧配置迁移、数据库初始化、Markdown 重建',
    env: 'legacy',
    assertions: [
      { id: 'RB-17', category: '迁移', title: '旧版最小 config 冷启动成功并显示 workspace-view' },
      {
        id: 'RB-18',
        category: '迁移',
        title: '审核保存后 state.db 存在且含 notes/schema_migrations 表',
      },
      {
        id: 'RB-19',
        category: '迁移',
        title: '重建数据库显示已重建 1 篇笔记、跳过 0 个文件，笔记仍在',
      },
    ],
  },
  {
    id: 6,
    title: '重启收尾与日志健康',
    env: 'legacy',
    assertions: [
      {
        id: 'RB-20',
        category: '持久化',
        title: '重启后笔记与正文仍在，两工作区日志健康且无 crash 日志',
      },
    ],
  },
];

export const ASSERTIONS = SESSIONS.flatMap((session) =>
  session.assertions.map((item) => ({ ...item, session: session.id, env: session.env })),
);
export const ASSERTION_IDS = ASSERTIONS.map((item) => item.id);

/** 流程使用的静态 data-testid（动态 nav-* / settings-tab-* 由门禁单独校验模板）。 */
export const REQUIRED_TESTIDS = [
  'workspace-view',
  'import-dropzone',
  'staging-title',
  'coverage-verdict',
  'enter-review',
  'note-row',
  'publish-panel',
  'publish-action',
  'publish-success',
  'publish-status',
  'knowledge-search-input',
  'knowledge-search-submit',
  'knowledge-hit',
  'note-publish',
  'chat-input',
  'chat-send',
  'chat-user',
  'chat-answer',
  'citation-chip',
  'citation-inspector',
  'citation-open',
  'withdraw-action',
  'open-settings',
  'settings-dialog',
  'settings-page-effect',
  'settings-panel-models',
  'model-options-status',
  'llm-key-status',
  'settings-panel-rag',
  'rag-test-connection',
  'rag-message',
  'diagnostics',
  'workspace-path',
  'diagnostics-checked-at',
  'check-integrity',
  'integrity-report',
  'integrity-clean',
  'rebuild-db',
  'rebuild-result',
];

export function formatList() {
  const lines = [
    `e2e-desktop sessions: ${SESSIONS.length}`,
    `e2e-desktop assertions: ${ASSERTIONS.length}`,
  ];
  for (const session of SESSIONS) {
    lines.push(`Session ${session.id} · ${session.title}（env=${session.env}）`);
    for (const item of session.assertions) {
      lines.push(`  ${item.id} [${item.category}] ${item.title}`);
    }
  }
  return lines.join('\n');
}
