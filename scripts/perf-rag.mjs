const baseUrl = process.env.TOUCHSTONE_RAG_URL ?? 'http://127.0.0.1:8010';
const rounds = Number.parseInt(process.env.PERF_ROUNDS ?? '20', 10);
const limitMs = Number.parseInt(process.env.PERF_P95_MS ?? '800', 10);
const query = process.env.PERF_QUERY ?? '备份策略';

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
  samples.sort((a, b) => a - b);
  const p95 = samples[Math.min(samples.length - 1, Math.ceil(samples.length * 0.95) - 1)];
  process.stdout.write(`perf:rag p95=${p95.toFixed(1)}ms limit=${limitMs}ms\n`);
  if (p95 > limitMs) process.exit(1);
}

main().catch((error) => {
  process.stderr.write(`perf:rag failed: ${error.message}\n`);
  process.exit(1);
});
