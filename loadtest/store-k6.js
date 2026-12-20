import http from 'k6/http';
import { check, sleep } from 'k6';

// Run ONLY against an authorized staging environment (never uncontrolled traffic against production).
// Example:
//   TARGET_URL="https://staging.santhoshimathastore.com" k6 run loadtest/store-k6.js
const BASE_URL = (__ENV.TARGET_URL || '').replace(/\/+$/, '');
if (!BASE_URL) {
  throw new Error('Set TARGET_URL to your authorized staging environment before running k6.');
}

export const options = {
  scenarios: {
    browse_catalog: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },
        { duration: '3m', target: 1000 },
        { duration: '5m', target: 5000 },
        { duration: '5m', target: 10000 },
        // Advance to 25k / 50k / 100k ONLY via distributed k6 runners after prior tiers pass.
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<400', 'p(99)<900'],
  },
};

export default function () {
  const home = http.get(`${BASE_URL}/`);
  check(home, {
    'home status 200': (r) => r.status === 200,
    'home has security header': (r) => Boolean(r.headers['X-Content-Type-Options']),
  });
  sleep(Math.random() * 2 + 1);

  const products = http.get(`${BASE_URL}/api/products`);
  check(products, {
    'products status 200 or 304': (r) => r.status === 200 || r.status === 304,
    'products cache-control set': (r) =>
      String(r.headers['Cache-Control'] || '').includes('s-maxage'),
  });
  sleep(Math.random() * 3 + 2);
}
