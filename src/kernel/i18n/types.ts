/** 一条文案的三语行，顺序固定：[简体中文, 繁體中文, English]。 */
export type MessageRow = readonly [zhHans: string, zhHant: string, en: string];

/** 按域拆分的文案目录：key → 三语行。 */
export type MessageCatalog = Readonly<Record<string, MessageRow>>;
