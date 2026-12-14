/**
 * Lightweight Node.js 50-concurrent-user smoke benchmark against the Express app.
 * Useful when k6 CLI is not installed locally.
 * Usage: node tests/concurrency-check.mjs
 */
import http from 'node:http';
import app from '../server/src/app.js';

const CONCURRENT_USERS = 50;
const REQUESTS_PER_USER = 5;

async function main() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  const paths = ['/health', '/kebeles', '/categories', '/products?page=1&limit=12', '/products/market-prices'];
  const latencies = [];
  let failures = 0;

  async function runUser(userIdx) {
    for (let i = 0; i < REQUESTS_PER_USER; i += 1) {
      const path = paths[(userIdx + i) % paths.length];
      const start = performance.now();
      try {
        const res = await fetch(`${baseUrl}${path}`);
        const elapsed = performance.now() - start;
        latencies.push(elapsed);
        if (!res.ok) failures += 1;
      } catch {
        failures += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENT_USERS }, (_, idx) => runUser(idx)));
  server.close();

  latencies.sort((a, b) => a - b);
  const total = latencies.length;
  const p95 = latencies[Math.min(total - 1, Math.floor(total * 0.95))];
  const max = latencies[total - 1];

  console.log(
    JSON.stringify({
      concurrentUsers: CONCURRENT_USERS,
      totalRequests: total,
      failures,
      p95Ms: Math.round(p95 * 100) / 100,
      maxMs: Math.round(max * 100) / 100,
      passedUnder3000Ms: failures === 0 && p95 < 3000,
    })
  );

  if (failures > 0 || p95 >= 3000) {
    process.exit(1);
  }
}

main();
