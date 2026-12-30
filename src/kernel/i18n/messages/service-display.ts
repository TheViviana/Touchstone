import type { MessageCatalog } from '../types';
import { serviceChatMessages } from './service-chat';
import { serviceContentMessages } from './service-content';
import { serviceKnowledgeMessages } from './service-knowledge';
import { serviceRuntimeMessages } from './service-runtime';
import { serviceStagingMessages } from './service-staging';
import { serviceVerdictMessages } from './service-verdict';
import { serviceWorkspaceMessages } from './service-workspace';

/** 服务层用户可见动态文案（服务只 import @kernel，故目录放在 kernel i18n）。 */
export const serviceDisplayMessages = {
  ...serviceChatMessages,
  ...serviceContentMessages,
  ...serviceKnowledgeMessages,
  ...serviceRuntimeMessages,
  ...serviceStagingMessages,
  ...serviceVerdictMessages,
  ...serviceWorkspaceMessages,
} as const satisfies MessageCatalog;
