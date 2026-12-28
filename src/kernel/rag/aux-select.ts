import type { RagChunk, RagHit } from './types';

export interface AuxiliaryHitCandidate {
  score: number;
  sources?: readonly ('bm25' | 'vector' | 'rerank')[];
}

export interface AuxiliaryContextInput {
  mainHits: readonly RagHit[];
  byId: ReadonlyMap<string, RagChunk>;
  byDoc: ReadonlyMap<string, readonly RagChunk[]>;
  candidates: ReadonlyMap<string, AuxiliaryHitCandidate>;
  minScore: number;
  budgetChars: number;
  usedChars: number;
  /** 是否允许次块在预选放不下时按未覆盖章节兜底（ADR 0078，仅多面问法开启）。 */
  fallbackSections?: boolean;
  /** 原因追问（为什么/为何/原因/why）：优先取高相关原因小节开头两块（ADR 0079）。 */
  reasonIntent?: boolean;
  /** 方式/方法追问：主命中是章节开头且延续分不弱时，取同章节后续两块（ADR 0080）。 */
  methodIntent?: boolean;
}

/**
 * 辅助上下文块（ADR 0072、ADR 0077、ADR 0078）：仅从 topK 主命中已覆盖的文档中，为每篇文档至多补 2 个未入选块，
 * 仅供回答生成与引用映射，不改变 hits 的文档级 topK 语义。
 * 首块：优先与主块同章节的相邻 ordinal 块（分数 >= minScore），否则取同文档最高分；
 * 次块：在尚未覆盖的章节中取最高分块，无则取剩余最高分。
 * 文档按首块候选分从高到低排序后轮转分配预算（首轮每篇一块，次轮再补第二块）；
 * 次块预选放不下预算时，优先在同文档未覆盖章节里补入能放下的最高分块（ADR 0078）；
 * 按主命中顺序稳定输出，受剩余预算约束，按 chunk_id 去重。
 */
export function selectAuxiliaryHits(input: AuxiliaryContextInput): RagHit[] {
  interface AuxiliaryDoc {
    mainIndex: number;
    mainChunk: RagChunk;
    eligible: Array<{ chunk: RagChunk; candidate: AuxiliaryHitCandidate }>;
    picks: Array<{ chunk: RagChunk; candidate: AuxiliaryHitCandidate }>;
    priority?: boolean;
  }
  const REASON_SECTION = /(?:为什么|为何|原因|why|reason)/i;
  const selectedIds = new Set(input.mainHits.map((hit) => hit.chunk_id));
  const handledDocs = new Set<string>();
  const docs: AuxiliaryDoc[] = [];
  input.mainHits.forEach((main, mainIndex) => {
    const mainChunk = input.byId.get(main.chunk_id);
    if (!mainChunk) return;
    if (handledDocs.has(mainChunk.docId)) return;
    handledDocs.add(mainChunk.docId);
    const allEligible = (input.byDoc.get(mainChunk.docId) ?? [])
      .map((chunk) => ({ chunk, candidate: input.candidates.get(chunk.id) }))
      .filter(
        (entry): entry is { chunk: RagChunk; candidate: AuxiliaryHitCandidate } =>
          entry.candidate !== undefined &&
          !selectedIds.has(entry.chunk.id) &&
          entry.candidate.score >= input.minScore,
      )
      .sort(
        (a, b) =>
          b.candidate.score - a.candidate.score ||
          a.chunk.ordinal - b.chunk.ordinal ||
          a.chunk.id.localeCompare(b.chunk.id),
      );
    if (allEligible.length === 0) return;
    let eligible = allEligible;
    const usedSections = new Set<string>([mainChunk.section]);
    const picks: AuxiliaryDoc['picks'] = [];
    // ADR 0079：若同文档存在明显更相关且至少含两个块的跨章节小节（如“Why …”原因段），
    // 优先按 ordinal 取该小节开头两块，避免只抽到小节尾部碎片；否则沿用相邻/跨章节规则。
    const sectionGroups = new Map<string, Array<(typeof allEligible)[number]>>();
    for (const entry of allEligible) {
      const list = sectionGroups.get(entry.chunk.section) ?? [];
      list.push(entry);
      sectionGroups.set(entry.chunk.section, list);
    }
    let opening: Array<(typeof allEligible)[number]> | undefined;
    const topSection =
      input.reasonIntent === true
        ? [...sectionGroups.entries()]
            .filter(
              ([section, list]) =>
                section !== mainChunk.section && list.length >= 2 && REASON_SECTION.test(section),
            )
            .sort(
              (a, b) =>
                b[1][0]!.candidate.score - a[1][0]!.candidate.score ||
                a[1][0]!.chunk.ordinal - b[1][0]!.chunk.ordinal,
            )[0]
        : undefined;
    if (topSection) {
      const [section, list] = topSection;
      const bestOther =
        allEligible.find((entry) => entry.chunk.section !== section)?.candidate.score ?? 0;
      if (list[0]!.candidate.score > bestOther) {
        opening = [...list]
          .sort((a, b) => a.chunk.ordinal - b.chunk.ordinal || a.chunk.id.localeCompare(b.chunk.id))
          .slice(0, 2);
      }
    }
    if (!opening && input.methodIntent === true) {
      // ADR 0080：主命中是章节开头（同章节至少三块）且第二块延续分不低于相邻块时，
      // 取该章节开头后续两块，避免主命中只是章节导语而漏掉同章节关键句；并优先分配预算。
      const sectionChunks = (input.byDoc.get(mainChunk.docId) ?? [])
        .filter((chunk) => chunk.section === mainChunk.section)
        .sort((a, b) => a.ordinal - b.ordinal || a.id.localeCompare(b.id));
      if (sectionChunks.length >= 3 && sectionChunks[0]?.id === mainChunk.id) {
        const [first, second] = sectionChunks
          .slice(1, 3)
          .map((chunk) => allEligible.find((entry) => entry.chunk.id === chunk.id));
        if (first && second && second.candidate.score >= first.candidate.score) {
          opening = [first, second];
        }
      }
    }
    if (opening) {
      picks.push(...opening);
      for (const entry of opening) usedSections.add(entry.chunk.section);
    } else {
      for (let slot = 0; slot < 2 && eligible.length > 0; slot += 1) {
        let picked: { chunk: RagChunk; candidate: AuxiliaryHitCandidate };
        if (slot === 0) {
          // 同章节的相邻块是主块的上下文延续，优先补入；跨章节的相邻块不优先，
          // 否则会挤掉同文档内分数更高、更贴近问题意图的段落。
          const adjacent = eligible.filter(
            (entry) =>
              entry.chunk.section === mainChunk.section &&
              Math.abs(entry.chunk.ordinal - mainChunk.ordinal) === 1,
          );
          picked = adjacent[0] ?? eligible[0]!;
        } else {
          const diverse = eligible.find((entry) => !usedSections.has(entry.chunk.section));
          picked = diverse ?? eligible[0]!;
        }
        picks.push(picked);
        usedSections.add(picked.chunk.section);
        eligible = eligible.filter((entry) => entry.chunk.id !== picked.chunk.id);
      }
    }
    docs.push({
      mainIndex,
      mainChunk,
      eligible: allEligible,
      picks,
      ...(opening ? { priority: true } : {}),
    });
  });

  const ordered = [...docs].sort(
    (a, b) =>
      Number(b.priority === true) - Number(a.priority === true) ||
      b.picks[0]!.candidate.score - a.picks[0]!.candidate.score ||
      a.mainIndex - b.mainIndex,
  );
  let remaining = input.budgetChars - input.usedChars;
  const chosen: Array<{ mainIndex: number; slot: number; entry: AuxiliaryDoc['picks'][number] }> =
    [];
  const docSections = new Map<number, Set<string>>(
    docs.map((doc) => [doc.mainIndex, new Set([doc.mainChunk.section])]),
  );
  const take = (
    doc: AuxiliaryDoc,
    slot: number,
    entry: { chunk: RagChunk; candidate: AuxiliaryHitCandidate },
  ): boolean => {
    if (selectedIds.has(entry.chunk.id)) return false;
    if (entry.chunk.text.length > remaining) return false;
    remaining -= entry.chunk.text.length;
    selectedIds.add(entry.chunk.id);
    docSections.get(doc.mainIndex)?.add(entry.chunk.section);
    chosen.push({ mainIndex: doc.mainIndex, slot, entry });
    return true;
  };
  for (let slot = 0; slot < 2; slot += 1) {
    for (const doc of ordered) {
      const preferred = doc.picks[slot];
      if (preferred && take(doc, slot, preferred)) continue;
      if (slot === 0 || input.fallbackSections !== true) continue;
      // ADR 0078：多面问法次块预选放不下预算时，在同文档仍未覆盖的章节中找能放下的最高分块，
      // 避免长块被跳过却把可用的多面证据留空；仍不突破每篇至多两块。
      const used = docSections.get(doc.mainIndex) ?? new Set([doc.mainChunk.section]);
      const fallback = doc.eligible.find(
        (entry) =>
          !selectedIds.has(entry.chunk.id) &&
          !used.has(entry.chunk.section) &&
          entry.chunk.text.length <= remaining,
      );
      if (fallback) take(doc, slot, fallback);
    }
  }
  return chosen
    .sort((a, b) => a.mainIndex - b.mainIndex || a.slot - b.slot)
    .map(({ entry }) => ({
      doc: entry.chunk.title,
      chunk_id: entry.chunk.id,
      text: entry.chunk.text,
      score: entry.candidate.score,
      section: entry.chunk.section,
      rr_score: entry.candidate.score,
      ...(entry.candidate.sources && entry.candidate.sources.length > 0
        ? { sources: [...entry.candidate.sources] }
        : {}),
    }));
}
