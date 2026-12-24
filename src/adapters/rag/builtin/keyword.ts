import { createBm25Index, searchBm25 } from '@kernel';
import type { Bm25Index } from '@kernel';
import type { KeywordIndexPort } from '@ports';

/** 关键词索引适配器：包装 kernel 的纯函数 BM25，索引只存在内存中。 */
export function createKernelKeywordIndex(): KeywordIndexPort {
  let index: Bm25Index | null = null;
  return {
    build(chunks) {
      index = createBm25Index(chunks);
    },
    search(query, limit) {
      return index ? searchBm25(index, query, limit) : [];
    },
  };
}
