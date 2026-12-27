const baseUrl = process.env.TOUCHSTONE_RAG_URL ?? 'http://127.0.0.1:8010';
const rounds = Number.parseInt(process.env.PERF_ROUNDS ?? '20', 10);
const limitMs = Number.parseInt(process.env.PERF_P95_MS ?? '800', 10);
const query = process.env.PERF_QUERY ?? '备份策略';
const jsonOutput = process.argv.includes('--json');

async function main() {
  const samples = [];
  for (let i = 0; i < rounds; i += 1) {
    const started = performance.now();
    const response = await fetch(`${baseUrl}/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, topn: 8 }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`/search 返回 ${response.status}`);
    await response.json();
    samples.push(performance.now() - started);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  const round1 = (value) => Math.round(value * 10) / 10;
  if (jsonOutput) {
    const avg = samples.reduce((sum, value) => sum + value, 0) / samples.length;
    process.stdout.write(
      `${JSON.stringify(
        {
          name: 'rag',
          query,
          rounds: samples.length,
          limitMs,
          samples: samples.map(round1),
          p95Ms: round1(p95),
          minMs: round1(sorted[0]),
          avgMs: round1(avg),
          maxMs: round1(sorted[sorted.length - 1]),
          verdict: p95 <= limitMs ? 'pass' : 'over',
        },
        null,
        2,
      )}\n`,
    );
    if (p95 > limitMs) process.exit(1);
    return;
  }
  process.stdout.write(`perf:rag p95=${p95.toFixed(1)}ms limit=${limitMs}ms\n`);
  if (p95 > limitMs) process.exit(1);
}

main().catch((error) => {
  process.stderr.write(`perf:rag failed: ${error.message}\n`);
  process.exit(1);
});
