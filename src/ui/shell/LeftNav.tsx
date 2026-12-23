import type { AppRoute } from '../router';
import { navigate } from '../router';
import { Icon, type IconName } from './Icon';
import { SettingsButton } from './SettingsButton';

export interface LeftNavProps {
  route: AppRoute;
}

const ITEMS: Array<{ route: AppRoute; label: string; icon: IconName; hint: string }> = [
  { route: 'workspace', label: '工作台', icon: 'home', hint: '笔记、编辑与导入' },
  { route: 'chat', label: '对话', icon: 'message', hint: '向知识库提问并查看引用' },
];

/** 52px 导航卡：品牌块 + 线性 SVG 导航项，图标下不放文字。 */
export function LeftNav({ route }: LeftNavProps) {
  return (
    <nav className="left-nav" aria-label="主导航">
      <span className="left-nav__brand" aria-hidden="true">
        <Icon name="logo" size={18} />
      </span>
      {ITEMS.map((item) => (
        <button
          key={item.route}
          type="button"
          className={`left-nav__item${route === item.route ? ' left-nav__item--active' : ''}`}
          data-testid={`nav-${item.route}`}
          aria-label={item.label}
          aria-current={route === item.route ? 'page' : undefined}
          title={item.hint}
          onClick={() => navigate(item.route)}
        >
          <Icon name={item.icon} size={18} />
        </button>
      ))}
      <button
        type="button"
        className="left-nav__item left-nav__item--disabled"
        data-testid="nav-knowledge"
        aria-label="知识库"
        title="发布记录与索引健康（P3 开放）"
        disabled
      >
        <Icon name="database" size={18} />
      </button>
      <span className="left-nav__spacer" />
      <SettingsButton />
    </nav>
  );
}
