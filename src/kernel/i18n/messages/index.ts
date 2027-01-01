import type { MessageCatalog } from '../types';
import { builtinPromptsMessages } from './builtin-prompts';
import { builtinSkillActionsMessages } from './builtin-skill-actions';
import { builtinSkillBrainstormingMessages } from './builtin-skill-brainstorming';
import { builtinSkillExplainMessages } from './builtin-skill-explain';
import { builtinSkillOutlineMessages } from './builtin-skill-outline';
import { builtinSkillReviewMessages } from './builtin-skill-review';
import { builtinSkillRewriteMessages } from './builtin-skill-rewrite';
import { builtinSkillSummarizeMessages } from './builtin-skill-summarize';
import { chatMessages } from './chat';
import { commonMessages } from './common';
import { contentMessages } from './content';
import { errorsMessages } from './errors';
import { greetingMessages } from './greeting';
import { knowledgeMessages } from './knowledge';
import { outputLanguageMessages } from './output-language';
import { promptPackMessages } from './prompt-pack';
import { runtimeMessages } from './runtime';
import { serviceDisplayMessages } from './service-display';
import { settingsAppearanceMessages } from './settings-appearance';
import { settingsDiagnosticsMessages } from './settings-diagnostics';
import { settingsDialogMessages } from './settings-dialog';
import { settingsGeneralMessages } from './settings-general';
import { settingsImageMessages } from './settings-image';
import { settingsImportMessages } from './settings-import';
import { settingsLibraryMessages } from './settings-library';
import { settingsModelsMessages } from './settings-models';
import { settingsRagMessages } from './settings-rag';
import { settingsRoutingMessages } from './settings-routing';
import { settingsSearchMessages } from './settings-search';
import { settingsSpeechMessages } from './settings-speech';
import { settingsUpdateMessages } from './settings-update';
import { shellMessages } from './shell';
import { stagingMessages } from './staging';
import { systemPromptsChatMessages } from './system-prompts-chat';
import { systemPromptsMiscMessages } from './system-prompts-misc';
import { systemPromptsRagMessages } from './system-prompts-rag';
import { systemPromptsWritingMessages } from './system-prompts-writing';
import { verdictMessages } from './verdict';
import { workspaceMessages } from './workspace';

export const MESSAGES = {
  ...commonMessages,
  ...shellMessages,
  ...errorsMessages,
  ...serviceDisplayMessages,
  ...settingsGeneralMessages,
  ...settingsDialogMessages,
  ...settingsSearchMessages,
  ...settingsAppearanceMessages,
  ...settingsModelsMessages,
  ...settingsRoutingMessages,
  ...settingsImageMessages,
  ...settingsSpeechMessages,
  ...settingsRagMessages,
  ...settingsImportMessages,
  ...settingsLibraryMessages,
  ...settingsDiagnosticsMessages,
  ...settingsUpdateMessages,
  ...workspaceMessages,
  ...contentMessages,
  ...knowledgeMessages,
  ...chatMessages,
  ...stagingMessages,
  ...verdictMessages,
  ...runtimeMessages,
  ...builtinSkillBrainstormingMessages,
  ...builtinSkillSummarizeMessages,
  ...builtinSkillOutlineMessages,
  ...builtinSkillRewriteMessages,
  ...builtinSkillExplainMessages,
  ...builtinSkillReviewMessages,
  ...builtinSkillActionsMessages,
  ...builtinPromptsMessages,
  ...promptPackMessages,
  ...greetingMessages,
  ...systemPromptsRagMessages,
  ...systemPromptsChatMessages,
  ...systemPromptsWritingMessages,
  ...systemPromptsMiscMessages,
  ...outputLanguageMessages,
} as const satisfies MessageCatalog;

export type MessageKey = keyof typeof MESSAGES;
export type { MessageCatalog };
