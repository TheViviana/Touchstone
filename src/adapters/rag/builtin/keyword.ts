import { createBm25Index, searchBm25 } from '@kernel';
import type { Bm25Index } from '@kernel';
import type { KeywordIndexPort } from '@ports';

/** 关键词索引适配器：包装 kernel 的纯函数 BM25，索引只存在内存中。 */
export function createKernelKeywordIndex(): KeywordIndexPort {
  let index: Bm25Index | null = null;
  return {
    build(chunks) {
      // 标题/章节路径也进倒排：正文只写“取标签”而标题是“Git 标签”时，纯正文索引召不回。
      index = createBm25Index(chunks, { includeMeta: true });
    },
    search(query, limit) {
      return index ? searchBm25(index, query, limit) : [];
    },
  };
}
