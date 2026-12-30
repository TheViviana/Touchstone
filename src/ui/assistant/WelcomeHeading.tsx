import { formatGreeting } from '@services';
import { useLocale } from '../i18n/locale-context';
import { useUserProfile } from './useAssistantLibrary';

/** 工作台空态问候：名字与问候语来自设置里的个人资料，留空名字自动省略。 */
export function WelcomeHeading() {
  const profile = useUserProfile();
  const locale = useLocale();
  return (
    <h2 className="empty-welcome" data-testid="welcome-greeting">
      {formatGreeting(profile, locale)}
    </h2>
  );
}
