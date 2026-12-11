import 'dotenv/config';

const apiBase = (process.env.API_URL || `http://127.0.0.1:${process.env.PORT || 5000}/api`).replace(/\/+$/, '');
const totalRequests = Math.max(10, Number(process.env.BENCH_TOTAL) || 50);
const concurrency = Math.max(1, Number(process.env.BENCH_CONCURRENCY) || 10);

async function runSingle(url) {
  const start = performance.now();
  try {
    const res = await fetch(url);
    await res.text();
    return { ok: res.ok, ms: performance.now() - start, status: res.status };
  } catch (err) {
    return { ok: false, ms: performance.now() - start, error: err.message };
  }
}

async function main() {
  const target = `${apiBase}/health`;
  console.log(`[bench] Benchmarking ${target} (${totalRequests} requests, concurrency ${concurrency})...`);

  const latencies = [];
  let failures = 0;
  const suiteStart = performance.now();

  let index = 0;
  async function worker() {
    while (index < totalRequests) {
      index += 1;
      const result = await runSingle(target);
      latencies.push(result.ms);
      if (!result.ok) failures += 1;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalSec = Math.max(0.001, (performance.now() - suiteStart) / 1000);

  latencies.sort((a, b) => a - b);
  const pick = (p) => latencies[Math.min(latencies.length - 1, Math.floor((latencies.length - 1) * p))] || 0;
  const avg = latencies.reduce((sum, v) => sum + v, 0) / (latencies.length || 1);

  if (failures === totalRequests) {
    console.error('[bench] All requests failed. Ensure the backend server is running (`npm run dev:backend`).');
    process.exit(1);
  }

  console.log('[bench] Results:');
  console.log(`  Requests:    ${totalRequests} (failures: ${failures}, error rate: ${((failures / totalRequests) * 100).toFixed(1)}%)`);
  console.log(`  Throughput:  ${(totalRequests / totalSec).toFixed(1)} req/s`);
  console.log(`  Min / Avg:   ${latencies[0].toFixed(1)} ms / ${avg.toFixed(1)} ms`);
  console.log(`  p50 / p95:   ${pick(0.5).toFixed(1)} ms / ${pick(0.95).toFixed(1)} ms`);
  console.log(`  Max:         ${latencies[latencies.length - 1].toFixed(1)} ms`);
}

main();
