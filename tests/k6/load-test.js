import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * k6 Load Test — Chiro Fresh Delivery API
 * Quality Target (Section 12): 95% of requests under 3 seconds with 50 simulated users.
 *
 * Run locally:
 *   k6 run -e API_BASE_URL=http://localhost:5000/api tests/k6/load-test.js
 */
export const options = {
  stages: [
    { duration: '15s', target: 20 },
    { duration: '30s', target: 50 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<3000'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:5000/api';

export default function () {
  const healthRes = http.get(`${BASE_URL}/health`);
  check(healthRes, { 'health 200': (r) => r.status === 200 });

  const kebelesRes = http.get(`${BASE_URL}/kebeles`);
  check(kebelesRes, { 'kebeles 200': (r) => r.status === 200 });

  const categoriesRes = http.get(`${BASE_URL}/categories`);
  check(categoriesRes, { 'categories 200': (r) => r.status === 200 });

  const productsRes = http.get(`${BASE_URL}/products?page=1&limit=12`);
  check(productsRes, { 'products 200': (r) => r.status === 200 });

  const marketRes = http.get(`${BASE_URL}/products/market-prices`);
  check(marketRes, { 'market prices 200': (r) => r.status === 200 });

  sleep(1);
}
