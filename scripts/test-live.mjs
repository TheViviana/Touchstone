const baseUrl = process.env.TOUCHSTONE_RAG_URL ?? 'http://127.0.0.1:8010';

async function main() {
  const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`/health 返回 ${response.status}`);
  const data = await response.json();
  if (!(data.chunks > 0)) throw new Error('/health 未报告有效块数');
  process.stdout.write(
    `live: chunks=${data.chunks} drift=${data.drift} strategy=${data.strategy ?? 'unknown'}\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`live failed: ${error.message}\n`);
  process.exit(1);
});
