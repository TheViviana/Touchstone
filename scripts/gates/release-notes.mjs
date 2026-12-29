/**
 * 发布说明准入（`--release` 口径）：草稿里的占位符、缺失的提交号/哈希/产物声明
 * 都不能算"发布说明已备好"。只做文本与文件存在性判断，不猜测构建产物内容。
 */
const PLACEHOLDERS = ['待回填', '待执行', 'TODO', 'TBD', '<产物路径>', '<sha256>', '<路径>'];
const COMMIT = /\b[0-9a-f]{7,40}\b/;
const SHA256 = /\b[0-9a-f]{64}\b/;
const ARTIFACT = /src-tauri\/target\/(?:[A-Za-z0-9_.-]+\/)?release\/bundle\/[^\s`'"()（）]+/g;
/** 对外发布说明不得把 60 题调参金样成绩写成泛化准确率。 */
const ACCURACY_CLAIM = /(?:\b\d+\s*\/\s*60\b|60\s*\/\s*60|准确率|答案组满足率|\baccuracy\b)/i;
const TUNING_CAVEAT = /调参集|不代表跨语料泛化|不是泛化|非泛化|独立留出集|holdout/i;

export function releaseNoteProblems(notes, { exists } = {}) {
  const text = String(notes ?? '');
  const problems = [];

  const placeholders = PLACEHOLDERS.filter((token) => text.includes(token));
  if (placeholders.length > 0) {
    problems.push(`发布说明仍是草稿（含占位符：${placeholders.join('、')}）`);
  }
  if (!COMMIT.test(text)) {
    problems.push('发布说明未记录最终提交号（7–40 位十六进制）');
  }
  if (!SHA256.test(text)) {
    problems.push('发布说明未记录构建产物的 SHA-256');
  }
  if (ACCURACY_CLAIM.test(text) && !TUNING_CAVEAT.test(text)) {
    problems.push(
      '发布说明引用了 RAG 准确率指标但未标注「调参集，不代表跨语料泛化」；未冻结独立 holdout 前不得对外报泛化准确率',
    );
  }

  const artifacts = [...text.matchAll(ARTIFACT)].map((match) => match[0]);
  if (artifacts.length === 0) {
    problems.push('发布说明未声明桌面产物路径（src-tauri/target/release/bundle/…）');
  } else if (typeof exists === 'function') {
    const missing = artifacts.filter((path) => !exists(path));
    if (missing.length > 0) {
      problems.push(`发布说明声明的桌面产物不存在：${missing.join('、')}`);
    }
  }

  return problems;
}
