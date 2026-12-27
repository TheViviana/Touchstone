export { createWindowService } from './window-service';
export type { WindowDrag, WindowService } from './window-service';
// 原生拖放订阅由适配器实现，界面只经服务层拿契约类型。
export type { FileDropHandlers, FileDropSubscribe, FilePicker } from '@ports';
// 任务队列契约同理：界面只读 list，不直接依赖 ports 模块。
export type { JobKind, JobQueue, JobRecord, JobStatus } from '@ports';
export { createWorkspaceStore, noPublishedRecords } from './workspace-store';
export type { WorkspaceDeps, WorkspaceSnapshot, WorkspaceStore } from './workspace-store';
export { createImportService } from './import-service';
export type { ImportOutcome, ImportService, ImportServiceDeps } from './import-service';
export {
  PDF_ENGINE_TIMEOUT_MS,
  engineOf,
  importResultFromEngine,
  parsePdfWithEngine,
  titleFromMarkdown,
} from './pdf-engine-import';
export type { ParsePdfInput } from './pdf-engine-import';
export { createStagingService } from './staging-service';
export type {
  StagedReview,
  StagingOriginal,
  StagingService,
  StagingServiceDeps,
} from './staging-service';
export { createCleanService } from './clean-service';
export type {
  BaselineReview,
  CleanService,
  CleanServiceDeps,
  ManualBaseline,
} from './clean-service';
export { createAssetResolver } from './asset-service';
export type { AssetResolver, AssetResolverDeps } from './asset-service';
export { createAttachmentService } from './attachment-service';
export type { AttachmentInput, AttachmentService } from './attachment-service';
export { createPublishService } from './publish-service';
export type { PublishService, PublishServiceDeps } from './publish-service';
export {
  createPublishVerifier,
  rebuildIndex,
  reloadIndex,
  restorePublishedDocument,
  rollbackPublish,
  verifyIndex,
} from './publish-verifier';
export type {
  PublishVerifier,
  PublishVerifierDeps,
  RestoreDeps,
  RollbackPublishDeps,
  VerifyIndexDeps,
} from './publish-verifier';
// 界面只经服务层拿发布记录类型，不直接依赖 ports（与任务队列同一口径）。
export type { PublishRecord, PublishStatus } from '@ports';
export { canPublish, createPublishPipeline, publishStatusLabel } from './publish-pipeline';
export type {
  PublishOutcome,
  PublishPipeline,
  PublishPipelineDeps,
  PublishRecordView,
  PublishSteps,
} from './publish-pipeline';
export { checkPublishReady, createPublishPreflight, withPublishLock } from './publish-preflight';
export type { LlmProbe, PublishPreflightDeps } from './publish-preflight';
export {
  askWithCitations,
  createAskService,
  createNoteCitationLocator,
  markHistoricalDocument,
} from './ask-service';
export type { NoteCitationLocatorDeps } from './ask-service';
export { createChatSessionStore } from './chat-sessions';
export type { ChatSessionStoreDeps } from './chat-sessions';
export type { ChatHistoryStore } from '@ports';
export { createConceptNotesService } from './concept-notes';
export type { ConceptNotesService } from './concept-notes';
export { createNoteLifecycle } from './note-lifecycle';
export type { NoteLifecycle, NoteLifecycleDeps } from './note-lifecycle';
export { createKnowledgeService } from './knowledge-service';
export type {
  KnowledgeHit,
  KnowledgeSearchOptions,
  KnowledgeService,
  KnowledgeServiceDeps,
  KnowledgeStatus,
  KnowledgeVerifyInput,
} from './knowledge-service';
export type { CitationVerifyMatched, CitationVerifyResult, CitationVerifySentence } from '@ports';
export { MAX_LLM_KEY_BYTES, createSettingsService, normalizeLlmKey } from './settings-service';
export type { LlmKeyStatus, SettingsService, SettingsServiceDeps } from './settings-service';
export type { AppConfigValues } from '@ports';
export type {
  ChatGroup,
  ChatMessage,
  ChatMessageStatus,
  ChatSession,
  ChatSessionStore,
  ChatSnapshot,
} from './chat-sessions';
export type {
  AskCitation,
  AskFeedback,
  AskMessage,
  AskService,
  AskServiceDeps,
} from './ask-service';
export { createTranslateService } from './translate-service';
export type {
  TranslateHandlers,
  TranslateService,
  TranslateServiceDeps,
  TranslateStartArgs,
} from './translate-service';
// 界面只经服务层拿翻译契约类型，不直接依赖 ports（与任务队列同一口径）。
export type { TranslateMode, TranslateProgress, TranslateSegment, TranslationPaths } from '@ports';
export { createWritingService } from './writing-service';
export type {
  GenerateWritingArgs,
  SavedPromptPack,
  WritingPackSummary,
  WritingProposal,
  WritingService,
  WritingServiceDeps,
} from './writing-service';
export { BUILTIN_MODULE_MANIFESTS, MODULE_KINDS, createModuleRegistry } from './module-registry';
export type {
  ModuleEntryTable,
  ModuleKind,
  ModuleManifest,
  ModuleRegistry,
  ModuleStatus,
} from './module-registry';
export { createIndexMaintenance, createIndexService } from './index-service';
export type { IndexServiceDeps } from './index-service';
export {
  createBuiltinCitationSource,
  createBuiltinRagBundle,
  createRetrievalService,
} from './retrieval-service';
export type {
  BuiltinCitationSourceDeps,
  BuiltinRagBundle,
  BuiltinRagBundleDeps,
  RetrievalService,
  RetrievalServiceDeps,
} from './retrieval-service';
export { createRagAdminService } from './rag-admin-service';
export type { RagAdminService, RagAdminServiceDeps } from './rag-admin-service';
export { createDiagnosticsService } from './diagnostics-service';
export type {
  DiagnosticsService,
  DiagnosticsServiceDeps,
  DiagnosticsSnapshot,
  HealthState,
  IndexHealth,
  ServiceHealth,
} from './diagnostics-service';
export type {
  DatabaseBackups,
  DatabaseMaintenance,
  DbBackupEntry,
  DbRebuildResult,
  DbRebuildSkipped,
  DbRecoveryInfo,
  DbRecoveryStatus,
  DbRestoreResult,
  IntegrityReport,
  TrashEntry,
  TrashRestoreResult,
} from '@ports';
export { createPanoramaService } from './panorama-service';
export type { PanoramaRunResult, PanoramaService, PanoramaServiceDeps } from './panorama-service';
export type { PanoramaModelNote, PanoramaModelPort, PanoramaStore } from '@ports';
export { syncIndexedDocuments } from './indexed-doc-sync';
export type { IndexedDocSyncDeps, IndexedDocSyncResult } from './indexed-doc-sync';
export {
  DEFAULT_CHAT_PREFERENCES,
  createChatPreferences,
  sanitizeChatPreferences,
} from './chat-preferences';
export type { ChatPreferences, ChatPreferencesStore } from './chat-preferences';
export { createModelAwareCitationSource } from './model-chat';
export type { DirectModelPort, ModelAwareCitationDeps } from './model-chat';

// 助手资料库按域拆分：提示词/技能、回忆、个人资料各自一个模块，纯文本规则在 kernel。
export {
  DEFAULT_GREETING,
  DEFAULT_PROFILE,
  chatMemoryText,
  editorMemoryText,
  formatGreeting,
  parseImportedMarkdown,
} from '@kernel';
export type { UserProfile } from '@kernel';
export { createAssistantStores } from './assistant-stores';
export type { AssistantStores } from './assistant-stores';
export { createPromptLibrary, createSkillLibrary } from './assistant-library';
export type { LibraryPrompt, PromptLibrary, SkillItem, SkillLibrary } from './assistant-library';
export { createMemoryStore } from './assistant-memory';
export type { MemoryEntry, MemoryStore } from './assistant-memory';
export type { AssistantScope } from './assistant-common';
export { createProfileStore } from './assistant-profile';
export type { ProfileStore } from './assistant-profile';
export { createVerdictRecords } from './verdict-records';
export type { VerdictRecord, VerdictRecords } from './verdict-records';
export {
  IMAGE_COUNT_MAX,
  IMAGE_COUNT_MIN,
  IMAGE_SIZE_OPTIONS,
  createImageService,
} from './image-service';
export type {
  ImageGenerationView,
  ImagePreview,
  ImageService,
  ImageServiceDeps,
} from './image-service';
export {
  SPEECH_REQUEST_MAX_CHARS,
  TTS_FORMAT_OPTIONS,
  TTS_SPEED_MAX,
  TTS_SPEED_MIN,
  TTS_VOICE_OPTIONS,
  createSpeechService,
} from './speech-service';
export type { SpeechService, SpeechServiceDeps } from './speech-service';
export { STT_MAX_AUDIO_BYTES, STT_MAX_RECORD_SECONDS, createSttService } from './stt-service';
export type { SttService, SttServiceDeps } from './stt-service';
export { createModelRouting } from './model-routing';
export type { ModelRouteTask, ModelRouting, ModelRoutingStore } from './model-routing';
export { resolveChatSystemPrompt } from './model-chat';

export { createAnswerCheckService } from './answer-check-service';
export type {
  AnswerCheckDeps,
  AnswerCheckInput,
  AnswerCheckReport,
  AnswerCheckService,
} from './answer-check-service';

export { createDraftWriter, createToolLoop } from './tool-loop';
export type {
  AgentPassage,
  AgentPublishedEntry,
  AgentSearchHit,
  AgentToolExecutors,
  AgentToolLoop,
  ToolLoopDeps,
  ToolLoopHandlers,
  ToolLoopInput,
  ToolLoopResult,
} from './tool-loop';

export type { AgentDraftProposal, AgentDraftResult, AgentToolEvent, AgentToolStatus } from '@ports';
export { createUpdaterService, mapUpdaterError } from './updater-service';
export type { StartupCheckPreference, UpdaterService, UpdaterServiceDeps } from './updater-service';
export type { RollbackInfo, RollbackResult, UpdateInfo, UpdateProgress, UpdaterPort } from '@ports';
