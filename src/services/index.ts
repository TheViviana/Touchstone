export { createWindowService } from './window-service';
// 原生拖放订阅由适配器实现，界面只经服务层拿契约类型。
export type { FileDropHandlers, FileDropSubscribe, FilePicker } from '@ports';
// 任务队列契约同理：界面只读 list，不直接依赖 ports 模块。
export type { JobKind, JobQueue, JobRecord, JobStatus } from '@ports';
export {
  createWorkspaceStore,
  noPublishedRecords,
  searchWorkspaceSnapshot,
} from './workspace-store';
export type { WorkspaceSnapshot, WorkspaceStore } from './workspace-store';
export { createImportService } from './import-service';
export type { ImportService } from './import-service';
export {
  engineOf,
  importResultFromEngine,
  parsePdfWithEngine,
  titleFromMarkdown,
} from './pdf-engine-import';
export { IMAGE_ENGINE_TIMEOUT_MS, parseImageWithEngine } from './image-engine-import';
export { createStagingService } from './staging-service';
export type { StagedReview, StagingOriginal, StagingService } from './staging-service';
export { createCleanService } from './clean-service';
export type { BaselineReview, CleanService, ManualBaseline } from './clean-service';
export { createAssetResolver } from './asset-service';
export { createAttachmentService } from './attachment-service';
export type { AttachmentService } from './attachment-service';
export { createPublishService } from './publish-service';
export type { PublishService } from './publish-service';
// 界面只经服务层拿发布记录类型，不直接依赖 ports（与任务队列同一口径）。
export type { PublishRecord, PublishStatus } from '@ports';
export {
  createPublishVerifier,
  rebuildIndex,
  reloadIndex,
  rollbackPublish,
  verifyIndex,
} from './publish-verifier';
export { canPublish, createPublishPipeline, publishStatusLabel } from './publish-pipeline';
export { createNoteSyncService } from './note-sync-service';
export type { NoteSyncResult, NoteSyncService } from './note-sync-service';
export type {
  PublishOutcome,
  PublishPipeline,
  PublishPipelineDeps,
  PublishRecordView,
} from './publish-pipeline';
export { checkPublishReady, createPublishPreflight, withPublishLock } from './publish-preflight';
export type { LlmProbe } from './publish-preflight';
export {
  askWithCitations,
  createAskService,
  createNoteCitationLocator,
  markHistoricalDocument,
} from './ask-service';
export { createChatSessionStore } from './chat-sessions';
export type { ChatHistoryStore } from '@ports';
export { createConceptNotesService } from './concept-notes';
export type { ConceptNotesService } from './concept-notes';
export { createNoteLifecycle } from './note-lifecycle';
export type { NoteLifecycle } from './note-lifecycle';
export { createKnowledgeService } from './knowledge-service';
export type { KnowledgeHit, KnowledgeService, KnowledgeStatus } from './knowledge-service';
export type { CitationVerifyResult } from '@ports';
export { MAX_LLM_KEY_BYTES, createSettingsService, normalizeLlmKey } from './settings-service';
export type { SettingsService } from './settings-service';
export type { AppConfigValues } from '@ports';
export type { ChatGroup, ChatMessage, ChatSession, ChatSessionStore } from './chat-sessions';
export type { AskCitation, AskMessage, AskService } from './ask-service';
export { createTranslateService } from './translate-service';
export type { TranslateHandlers, TranslateService } from './translate-service';
// 界面只经服务层拿翻译契约类型，不直接依赖 ports（与任务队列同一口径）。
export type { TranslateMode, TranslateProgress, TranslateSegment, TranslationPaths } from '@ports';
export { createWritingService } from './writing-service';
export type {
  VerdictSuggestion,
  VerdictSuggestionArgs,
  WritingPackSummary,
  WritingProposal,
  WritingService,
} from './writing-service';
export { BUILTIN_MODULE_MANIFESTS, MODULE_KINDS, createModuleRegistry } from './module-registry';
export type {
  ModuleEntryTable,
  ModuleManifest,
  ModuleRegistry,
  ModuleStatus,
} from './module-registry';
export { createIndexMaintenance, createIndexService } from './index-service';
export {
  createBuiltinCitationSource,
  createBuiltinRagBundle,
  createRetrievalService,
} from './retrieval-service';
export type { RetrievalService, RetrievalServiceDeps } from './retrieval-service';
export { createQueryTranslator } from './retrieval-crosslingual';
export { createRagAdminService } from './rag-admin-service';
export type { RagAdminService } from './rag-admin-service';
export { createDiagnosticsService } from './diagnostics-service';
export type {
  DiagnosticsService,
  DiagnosticsServiceDeps,
  HealthState,
} from './diagnostics-service';
export type {
  DatabaseBackups,
  DatabaseMaintenance,
  DbBackupEntry,
  DbRebuildResult,
  DbRecoveryInfo,
  DbRecoveryStatus,
  DbRestoreResult,
  IntegrityReport,
  TrashEntry,
  TrashRestoreResult,
} from '@ports';
export { createPanoramaService } from './panorama-service';
export type { PanoramaService, PanoramaServiceDeps } from './panorama-service';
export type { PanoramaModelNote, PanoramaModelPort, PanoramaStore } from '@ports';
export { syncIndexedDocuments } from './indexed-doc-sync';
export {
  DEFAULT_CHAT_PREFERENCES,
  createChatPreferences,
  sanitizeChatPreferences,
} from './chat-preferences';
export type { ChatPreferences, ChatPreferencesStore } from './chat-preferences';
export { createModelAwareCitationSource } from './model-chat';

// 助手资料库按域拆分：提示词/技能、回忆、个人资料各自一个模块，纯文本规则在 kernel。
export {
  DEFAULT_GREETING,
  DEFAULT_PROFILE,
  chatMemoryText,
  defaultGreeting,
  editorMemoryText,
  formatGreeting,
  parseImportedMarkdown,
  promptVariableDefs,
} from '@kernel';
export type { PromptVariableDef, UserProfile } from '@kernel';
export { createAssistantStores } from './assistant-stores';
export type { AssistantStores, AssistantStoresOptions } from './assistant-stores';
export { createPromptLibrary, createSkillLibrary, defaultPrompts } from './assistant-library';
export type {
  LibraryPrompt,
  PromptLibrary,
  PromptState,
  SkillItem,
  SkillLibrary,
} from './assistant-library';
export { createMemoryStore } from './assistant-memory';
export type { MemoryEntry, MemoryStore } from './assistant-memory';
export type { AssistantScope } from './assistant-common';
export { createProfileStore } from './assistant-profile';
export type { ProfileStore } from './assistant-profile';
export { createVerdictRecords } from './verdict-records';
export type {
  VerdictMap,
  VerdictRecord,
  VerdictRecords,
  VerdictRecordsOptions,
  VerdictSaveInput,
} from './verdict-records';
export type {
  EvidenceKind,
  VerdictAnnotation,
  VerdictAnnotationInput,
  VerdictEvidence,
  VerdictHistoryEntry,
} from '@kernel';
export { IMAGE_SIZE_OPTIONS, createImageService } from './image-service';
export type { ImageGenerationView, ImagePreview, ImageService } from './image-service';
export {
  SPEECH_REQUEST_MAX_CHARS,
  TTS_FORMAT_OPTIONS,
  TTS_SPEED_MAX,
  TTS_SPEED_MIN,
  TTS_VOICE_OPTIONS,
  createSpeechService,
} from './speech-service';
export type { SpeechService } from './speech-service';
export { STT_MAX_AUDIO_BYTES, STT_MAX_RECORD_SECONDS, createSttService } from './stt-service';
export type { SttService } from './stt-service';
export { createModelRouting } from './model-routing';
export type { ModelRoutingStore } from './model-routing';
export { createLocaleStore } from './locale-service';
export type { LocaleStore } from './locale-service';
export { LOCALE_STORAGE_KEY } from '@kernel';
export { resolveChatSystemPrompt } from './model-chat';

export { createAnswerCheckService } from './answer-check-service';
export type { AnswerCheckReport } from './answer-check-service';

export { createDraftWriter, createToolLoop } from './tool-loop';
export type { AgentToolExecutors, AgentToolLoop, ToolLoopResult } from './tool-loop';

export type { AgentDraftProposal, AgentDraftResult, AgentToolEvent } from '@ports';
export { createUpdaterService, mapUpdaterError } from './updater-service';
export type { UpdaterService } from './updater-service';
export type { RollbackInfo, RollbackResult, UpdateInfo, UpdateProgress, UpdaterPort } from '@ports';
