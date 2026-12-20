export function App() {
  return (
    <div className="app-shell">
      <header className="app-titlebar" data-drag-region="true">
        <span className="app-brand">金石 Touchstone</span>
        <span className="app-status">v0.3.0 · 地基阶段</span>
      </header>
      <main className="app-body">
        <aside className="app-column app-column--left" aria-label="工作区">
          <p className="app-column-title">工作区</p>
          <p className="app-placeholder">收件箱 / 预备 / 知识库 / 项目 / 提示词</p>
        </aside>
        <section className="app-column app-column--center" aria-label="编辑区">
          <h1 className="app-heading">知识工作台</h1>
          <p className="app-placeholder">编辑器与阅读视图将在 M1 接入。</p>
        </section>
        <aside className="app-column app-column--right" aria-label="辅助面板">
          <p className="app-column-title">辅助</p>
          <p className="app-placeholder">覆盖报告 / 引用 / 翻译 / 写作</p>
        </aside>
      </main>
      <footer className="app-statusbar">
        <span>RAG 桥：未连接</span>
        <span>索引漂移：未知</span>
        <span>待发布：0</span>
      </footer>
    </div>
  );
}
