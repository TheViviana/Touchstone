import {
  DEFAULT_LOCALE,
  TouchstoneError,
  assertProjectId,
  buildPanoramaSnapshot,
  diffPanorama,
  parsePanoramaInference,
  renderPanoramaMarkdown,
  summarizeBody,
  translate,
} from '@kernel';
import type { Locale, Note, PanoramaInferenceInput, PanoramaSnapshot } from '@kernel';
import type {
  Clock,
  IdGenerator,
  ImportStore,
  NoteRepository,
  PanoramaModelPort,
  PanoramaStore,
} from '@ports';
import type { ManualBaseline } from './clean-service';

export interface PanoramaRunResult {
  readonly snapshot: PanoramaSnapshot;
  readonly markdown: string;
  readonly diff: ReturnType<typeof diffPanorama>;
}

export interface PanoramaService {
  /** 读取最近一次落盘全景；不存在返回 null。 */
  load(projectId?: string): Promise<PanoramaSnapshot | null>;
  /** 从已发布知识重跑全景：写 JSON/Markdown 并返回与上次快照的结构 diff。 */
  run(projectId?: string, locale?: Locale): Promise<PanoramaRunResult>;
  /** 把当前全景另存为笔记：写入 staging 并记录保真基线，必须经审核闸门才进 library。 */
  saveAsNote(projectId?: string, locale?: Locale): Promise<Note>;
}

export interface PanoramaServiceDeps {
  readonly notes: Pick<NoteRepository, 'read'>;
  readonly publishLog: {
    list(): Promise<readonly { readonly noteId: string; readonly status: string }[]>;
  };
  readonly store: PanoramaStore;
  readonly model?: PanoramaModelPort;
  readonly staging: Pick<ImportStore, 'writeStaging'>;
  readonly baseline: ManualBaseline;
  readonly ids: IdGenerator;
  readonly clock: Clock;
}

const DEFAULT_PROJECT = 'default';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createPanoramaService(deps: PanoramaServiceDeps): PanoramaService {
  async function load(projectId = DEFAULT_PROJECT): Promise<PanoramaSnapshot | null> {
    const safe = assertProjectId(projectId);
    try {
      return await deps.store.load(safe);
    } catch {
      return null;
    }
  }

  return {
    load,

    async run(projectId = DEFAULT_PROJECT, locale: Locale = DEFAULT_LOCALE) {
      const safe = assertProjectId(projectId);
      const previous = await load(safe);
      const warnings: string[] = [];

      let records: readonly { noteId: string; status: string }[];
      try {
        records = await deps.publishLog.list();
      } catch (error) {
        records = [];
        warnings.push(
          translate(locale, 'service.content.panorama.warning.publishLogFailed', {
            reason: messageOf(error),
          }),
        );
      }
      const publishedNoteIds: string[] = [];
      const seen = new Set<string>();
      for (const record of records) {
        if (record.status !== 'published' || seen.has(record.noteId)) continue;
        seen.add(record.noteId);
        publishedNoteIds.push(record.noteId);
      }

      const sources: {
        noteId: string;
        title: string;
        tags: readonly string[];
        body: string;
      }[] = [];
      for (const noteId of publishedNoteIds) {
        try {
          const note = await deps.notes.read(noteId);
          sources.push({
            noteId,
            title: note.title,
            tags: note.tags,
            body: note.body,
          });
        } catch {
          warnings.push(
            translate(locale, 'service.content.panorama.warning.missingNote', { noteId }),
          );
        }
      }

      let inference: PanoramaInferenceInput | undefined;
      let modelUsed = false;
      if (deps.model && sources.length > 0) {
        try {
          const raw = await deps.model.infer(
            sources.map((source) => ({
              noteId: source.noteId,
              title: source.title,
              tags: source.tags,
              summary: summarizeBody(source.body),
            })),
          );
          const parsed = parsePanoramaInference(raw);
          inference = parsed.input;
          warnings.push(...parsed.warnings);
          modelUsed = true;
        } catch (error) {
          warnings.push(
            translate(locale, 'service.content.panorama.warning.modelUnavailable', {
              reason: messageOf(error),
            }),
          );
        }
      }

      const snapshot = buildPanoramaSnapshot({
        projectId: safe,
        generatedAt: deps.clock.now(),
        notes: sources,
        ...(inference ? { inference } : {}),
        modelUsed,
        warnings,
      });
      const markdown = renderPanoramaMarkdown(snapshot);
      await deps.store.save(snapshot, markdown);
      return { snapshot, markdown, diff: diffPanorama(previous, snapshot) };
    },

    async saveAsNote(projectId = DEFAULT_PROJECT, locale: Locale = DEFAULT_LOCALE) {
      const safe = assertProjectId(projectId);
      const snapshot = await load(safe);
      if (!snapshot) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.content.panorama.notGenerated'),
        );
      }
      const now = deps.clock.now();
      const note: Note = {
        id: deps.ids.next('note'),
        title: translate(locale, 'service.content.panorama.noteTitle', {
          projectId: snapshot.projectId,
        }),
        status: 'draft',
        verdict: 'open',
        tags: [translate(locale, 'service.content.panorama.defaultTag')],
        source: { kind: 'manual', path: '', sha256: '', importedAt: now },
        cleaning: { mode: 'fidelity', report: null, coverage: null },
        rag: {
          docId: null,
          publishedTitle: null,
          publishedAt: null,
          contentHash: null,
          workspace: 'rag2',
        },
        createdAt: now,
        updatedAt: now,
        body: renderPanoramaMarkdown(snapshot),
      };
      const baseline = await deps.baseline.record(note);
      note.cleaning = { mode: 'fidelity', report: baseline.path, coverage: baseline.coverage };
      await deps.staging.writeStaging(note);
      return note;
    },
  };
}
