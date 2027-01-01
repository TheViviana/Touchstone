import { describe, expect, test } from 'vitest';
import {
  countScriptChars,
  mergeCrossLingualVariant,
  needsCrossLingualVariant,
} from './crosslingual';
import { planQueryVariants } from './context';

const B05_EN =
  'In ProGit, git archive always archives the whole repository and cannot leave a subdirectory out of the archive, right?';
const B05_ZH = 'ProGit 里 git archive 只能导出整个仓库，不能把某个目录排除在归档之外，对吗？';

describe('跨语言检索 · 问句判定', () => {
  test('纯英文问句触发，纯中文与中英混排问句不触发', () => {
    expect(needsCrossLingualVariant(B05_EN)).toBe(true);
    expect(needsCrossLingualVariant(B05_ZH)).toBe(false);
    // 中文问句夹英文术语：仍是中文问句，行为必须与改动前一致。
    expect(needsCrossLingualVariant('RAG 的 topK 怎么设？')).toBe(false);
    expect(needsCrossLingualVariant('备份策略里 bge-m3 和 Qwen 各自负责什么')).toBe(false);
  });

  test('空串、标点、过短英文不触发', () => {
    expect(needsCrossLingualVariant('')).toBe(false);
    expect(needsCrossLingualVariant('   ')).toBe(false);
    expect(needsCrossLingualVariant('？')).toBe(false);
    expect(needsCrossLingualVariant('1 + 1 = ?')).toBe(false);
    expect(needsCrossLingualVariant('ok')).toBe(false);
  });

  test('英文为主、只夹少量中文时仍触发；中文占比高于阈值不触发', () => {
    expect(needsCrossLingualVariant('What does the 日志 section of Twelve-Factor say?')).toBe(true);
    expect(needsCrossLingualVariant('日志处理 What?')).toBe(false);
  });

  test('脚本字符计数忽略空白、数字与标点', () => {
    expect(countScriptChars('git archive 的用法')).toEqual({ cjk: 3, latin: 10 });
    expect(countScriptChars('   ')).toEqual({ cjk: 0, latin: 0 });
  });
});

describe('跨语言检索 · 变体合并', () => {
  test('单变体计划追加一条 secondary 中文变体，原问句仍是 primary 且在最前', () => {
    const plan = planQueryVariants(B05_EN);
    const merged = mergeCrossLingualVariant(plan, B05_ZH, 3);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toEqual({ query: B05_EN, primary: true });
    expect(merged[1]).toEqual({ query: B05_ZH, primary: false });
  });

  test('空译文、非中文译文、归一化后重复的译文都不改变计划', () => {
    const plan = planQueryVariants(B05_EN);
    expect(mergeCrossLingualVariant(plan, null, 3)).toEqual(plan);
    expect(mergeCrossLingualVariant(plan, '  ', 3)).toEqual(plan);
    expect(mergeCrossLingualVariant(plan, 'git archive ignores export-ignore', 3)).toEqual(plan);
    expect(
      mergeCrossLingualVariant(plan, 'Git archive 忽略子目录？', 3).map((item) => item.query),
    ).toEqual([B05_EN, 'Git archive 忽略子目录？']);
    // 归一化（大小写 / 空白 / 尾标点）后相同，视为重复。
    const withSame = mergeCrossLingualVariant(plan, `${B05_EN} `, 3);
    expect(withSame).toEqual(plan);
  });

  test('超出上限时丢末尾 secondary 腾位，primary 永不被挤掉', () => {
    const multi = planQueryVariants(
      '仓库根目录的 .gitignore 模板和 Global 平台模板分别要覆盖哪些内容？',
      3,
    );
    expect(multi).toHaveLength(3);
    // 译文与既有子查询不同（相同会被归一化去重拦掉），此时丢末尾 secondary 腾位。
    const merged = mergeCrossLingualVariant(
      multi,
      '仓库根目录的 .gitignore 模板需要覆盖哪些条目',
      3,
    );
    expect(merged).toHaveLength(3);
    expect(merged[0]!.primary).toBe(true);
    expect(merged[2]).toEqual({
      query: '仓库根目录的 .gitignore 模板需要覆盖哪些条目',
      primary: false,
    });
    // 译文与已有子查询相同：去重后计划不变，不腾位也不新增。
    expect(mergeCrossLingualVariant(multi, multi[1]!.query, 3)).toEqual(multi);
    // 全部都是 primary（标点拆句）时无处可腾，保持原计划。
    const allPrimary = planQueryVariants('第一个问题？第二个问题？第三个问题？', 3);
    expect(allPrimary.every((item) => item.primary)).toBe(true);
    expect(mergeCrossLingualVariant(allPrimary, '第三個問題的中文譯法', 3)).toEqual(allPrimary);
    expect(mergeCrossLingualVariant(planQueryVariants('单一问题'), '單一問題', 1)).toEqual([
      { query: '单一问题', primary: true },
    ]);
  });

  test('不修改入参计划', () => {
    const plan = planQueryVariants(B05_EN);
    const snapshot = JSON.parse(JSON.stringify(plan));
    mergeCrossLingualVariant(plan, B05_ZH, 3);
    expect(plan).toEqual(snapshot);
  });
});
