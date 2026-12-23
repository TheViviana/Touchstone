import type { AppRoute } from '../router';
import { navigate } from '../router';

export interface LeftNavProps {
  route: AppRoute;
}

const ITEMS: Array<{ route: AppRoute; label: string; icon: string; hint: string }> = [
  { route: 'workspace', label: '工作台', icon: '✎', hint: '笔记、编辑与导入' },
  { route: 'chat', label: '对话', icon: '☰', hint: '向知识库提问并查看引用' },
];

/** 左侧 64px 图标导航：本轮只开放工作台与对话，知识库在 P3 接入。 */
export function LeftNav({ route }: LeftNavProps) {
  return (
    <nav className="left-nav" aria-label="主导航">
      {ITEMS.map((item) => (
        <button
          key={item.route}
          type="button"
          className={`left-nav__item${route === item.route ? ' left-nav__item--active' : ''}`}
          data-testid={`nav-${item.route}`}
          aria-current={route === item.route ? 'page' : undefined}
          title={item.hint}
          onClick={() => navigate(item.route)}
        >
          <span className="left-nav__icon" aria-hidden="true">
            {item.icon}
          </span>
          <span className="left-nav__label">{item.label}</span>
        </button>
      ))}
      <button
        type="button"
        className="left-nav__item left-nav__item--disabled"
        data-testid="nav-knowledge"
        title="发布记录与索引健康（P3 开放）"
        disabled
      >
        <span className="left-nav__icon" aria-hidden="true">
          ▤
        </span>
        <span className="left-nav__label">知识库</span>
      </button>
    </nav>
  );
}
