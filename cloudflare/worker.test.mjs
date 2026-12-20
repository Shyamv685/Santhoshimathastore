import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.js';

function createMockD1() {
  const db = new DatabaseSync(':memory:');
  const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  db.exec(schema);

  function makeStatement(sql, params = []) {
    return {
      bind(...args) {
        return makeStatement(sql, args);
      },
      async first() {
        const stmt = db.prepare(sql);
        const row = stmt.get(...params);
        return row ?? null;
      },
      async all() {
        const stmt = db.prepare(sql);
        const results = stmt.all(...params);
        return { results };
      },
      async run() {
        const stmt = db.prepare(sql);
        const info = stmt.run(...params);
        return { meta: { changes: Number(info.changes ?? 0) } };
      },
    };
  }

  return {
    rawDb: db,
    prepare(sql) {
      return makeStatement(sql);
    },
    async batch(statements) {
      const results = [];
      db.exec('BEGIN');
      try {
        for (const s of statements) {
          results.push(await s.run());
        }
        db.exec('COMMIT');
        return results;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

function makeEnv(extra = {}) {
  return {
    DB: createMockD1(),
    ASSETS: {
      async fetch() {
        return new Response('<html>SPA</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      },
    },
    ...extra,
  };
}

async function req(env, path, { method = 'GET', body, token, origin = 'https://store.example.com' } = {}) {
  const headers = {
    Host: 'store.example.com',
    Origin: origin,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const request = new Request(`https://store.example.com${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const response = await worker.fetch(request, env);
  const data = await response.json();
  return { status: response.status, data, headers: response.headers };
}

test('Cloudflare Worker full Admin -> D1 -> Stationery Shop sync lifecycle', async () => {
  const env = makeEnv();

  // 1. Health & initial unauthenticated state
  const health = await req(env, '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.mode, 'cloudflare');
  assert.equal(health.data.ok, true);

  const meBefore = await req(env, '/api/admin/me');
  assert.equal(meBefore.data.authenticated, false);
  assert.equal(meBefore.data.needsSetup, true);

  // Unauthenticated access to admin routes must be blocked
  const blocked = await req(env, '/api/admin/state');
  assert.equal(blocked.status, 401);

  // Cross-origin mutation must be blocked
  const csrf = await req(env, '/api/admin/setup', {
    method: 'POST',
    origin: 'https://evil.example.com',
    body: { username: 'admin', password: 'StrongPassword123' },
  });
  assert.equal(csrf.status, 403);

  // 2. Single-account lock: only "Smstoreadmin" is accepted and setup locks permanently
  const badUsername = await req(env, '/api/admin/setup', {
    method: 'POST',
    body: { username: 'storeadmin', password: 'StrongPassword123', email: 'owner@example.com' },
  });
  assert.equal(badUsername.status, 400);

  const setup = await req(env, '/api/admin/setup', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'StrongPassword123', email: 'owner@example.com' },
  });
  assert.equal(setup.status, 201);
  assert.equal(setup.data.username, 'Smstoreadmin');
  assert.ok(setup.data.token);
  assert.ok(setup.headers.get('Set-Cookie')?.includes('HttpOnly'));

  const setupAgain = await req(env, '/api/admin/setup', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'AnotherPassword123', email: 'owner@example.com' },
  });
  assert.equal(setupAgain.status, 409);

  // Direct SQLite CHECK constraints must block a second row or wrong username
  assert.throws(() => {
    env.DB.rawDb.exec(
      "INSERT INTO admin_users (id, username, email, password_hash, password_salt, created_at, updated_at) VALUES (2, 'Smstoreadmin', 'x@y.com', 'h', 's', '2026-01-01', '2026-01-01')"
    );
  });
  assert.throws(() => {
    env.DB.rawDb.exec(
      "INSERT INTO admin_users (id, username, email, password_hash, password_salt, created_at, updated_at) VALUES (1, 'otheradmin', 'x@y.com', 'h', 's', '2026-01-01', '2026-01-01')"
    );
  });

  const token = setup.data.token;

  // 3. Create draft -> public shop MUST still be empty (draft isolation)
  const badStock = await req(env, '/api/admin/drafts', {
    method: 'POST',
    token,
    body: {
      operation: 'create',
      product: {
        name: 'Bad Item',
        category: 'Writing',
        price: 10,
        unit: 'piece',
        stock_quantity: 0,
        availability: 'Available',
      },
    },
  });
  assert.equal(badStock.status, 400);

  const offerEndsIso = '2027-01-01T12:00:00.000Z';
  const createDraft = await req(env, '/api/admin/drafts', {
    method: 'POST',
    token,
    body: {
      operation: 'create',
      product: {
        name: 'D1 Synced Notebook',
        category: 'Notebooks',
        description: 'Cloudflare test item',
        price: 75,
        unit: 'piece',
        stock_quantity: 20,
        availability: 'Available',
        image_urls: [
          '/api/images/cover.webp',
          'https://cdn.example.com/side.jpg',
        ],
        offer_active: true,
        offer_price: 50,
        offer_label: 'Festival offer',
        offer_ends_at: offerEndsIso,
      },
    },
  });
  assert.equal(createDraft.status, 201);

  const shopBeforePublish = await req(env, '/api/products');
  assert.equal(shopBeforePublish.data.products.length, 0);

  // 3b. Update saved draft in place -> still hidden from public shop
  const updatedDraft = await req(
    env,
    `/api/admin/drafts/${createDraft.data.draft.id}`,
    {
      method: 'PUT',
      token,
      body: {
        product: {
          name: 'D1 Synced Notebook',
          category: 'Notebooks',
          description: 'Cloudflare test item updated in draft',
          price: 75,
          unit: 'piece',
          stock_quantity: 25,
          availability: 'Available',
          image_urls: [
            '/api/images/cover.webp',
            'https://cdn.example.com/side.jpg',
          ],
          offer_active: true,
          offer_price: 50,
          offer_label: 'Festival offer',
          offer_ends_at: offerEndsIso,
        },
      },
    }
  );
  assert.equal(updatedDraft.status, 200);
  assert.equal(updatedDraft.data.draft.payload.stock_quantity, 25);
  assert.equal(updatedDraft.data.state.drafts.filter((d) => d.status === 'pending').length, 1);

  // 3c. Admin profile GET/PUT is protected, validated, and persisted
  const profileBlocked = await req(env, '/api/admin/profile');
  assert.equal(profileBlocked.status, 401);

  const profileBad = await req(env, '/api/admin/profile', {
    method: 'PUT',
    token,
    body: { display_name: '', email: 'bad' },
  });
  assert.equal(profileBad.status, 400);

  const profileSave = await req(env, '/api/admin/profile', {
    method: 'PUT',
    token,
    body: {
      display_name: 'Shyam Kumar',
      role_title: 'Store Owner',
      email: 'shyam@example.com',
      phone: '+91 98490 11111',
      bio: 'Managing daily stationery stock',
      avatar_url: '/api/images/avatar.webp',
    },
  });
  assert.equal(profileSave.status, 200);
  assert.equal(profileSave.data.profile.username, 'Smstoreadmin');
  assert.equal(profileSave.data.profile.display_name, 'Shyam Kumar');
  assert.equal(profileSave.data.profile.password_hash, undefined);

  const profileRead = await req(env, '/api/admin/profile', { token });
  assert.equal(profileRead.status, 200);
  assert.equal(profileRead.data.profile.role_title, 'Store Owner');
  assert.equal(profileRead.data.profile.avatar_url, '/api/images/avatar.webp');

  // 4. Publish draft -> public shop MUST immediately show the new product
  const publishCreate = await req(
    env,
    `/api/admin/drafts/${createDraft.data.draft.id}/publish`,
    { method: 'POST', token }
  );
  assert.equal(publishCreate.status, 200);
  const productId = publishCreate.data.product.id;

  const shopAfterCreate = await req(env, '/api/products');
  assert.equal(shopAfterCreate.data.products.length, 1);
  assert.equal(shopAfterCreate.data.products[0].name, 'D1 Synced Notebook');
  assert.equal(shopAfterCreate.data.products[0].price, 75);
  assert.equal(shopAfterCreate.data.products[0].image_url, '/api/images/cover.webp');
  assert.deepEqual(shopAfterCreate.data.products[0].image_urls, [
    '/api/images/cover.webp',
    'https://cdn.example.com/side.jpg',
  ]);
  assert.equal(shopAfterCreate.data.products[0].offer_active, true);
  assert.equal(shopAfterCreate.data.products[0].offer_price, 50);
  assert.equal(shopAfterCreate.data.products[0].offer_label, 'Festival offer');
  assert.equal(shopAfterCreate.data.products[0].offer_ends_at, offerEndsIso);

  // 5. Edit draft -> cancel -> shop MUST keep original price
  const cancelCandidate = await req(env, '/api/admin/drafts', {
    method: 'POST',
    token,
    body: {
      operation: 'update',
      product_id: productId,
      product: {
        name: 'D1 Synced Notebook',
        category: 'Notebooks',
        price: 999,
        unit: 'piece',
        stock_quantity: 20,
        availability: 'Available',
      },
    },
  });
  const cancelled = await req(
    env,
    `/api/admin/drafts/${cancelCandidate.data.draft.id}/cancel`,
    { method: 'POST', token }
  );
  assert.equal(cancelled.status, 200);

  const shopAfterCancel = await req(env, '/api/products');
  assert.equal(shopAfterCancel.data.products[0].price, 75);

  // 6. Edit draft -> publish -> shop MUST reflect new price & Out of Stock
  const editDraft = await req(env, '/api/admin/drafts', {
    method: 'POST',
    token,
    body: {
      operation: 'update',
      product_id: productId,
      product: {
        name: 'D1 Synced Notebook Pro',
        category: 'Notebooks',
        price: 95,
        unit: 'piece',
        stock_quantity: 0,
        availability: 'Out of Stock',
      },
    },
  });
  await req(env, `/api/admin/drafts/${editDraft.data.draft.id}/publish`, {
    method: 'POST',
    token,
  });

  const shopAfterEdit = await req(env, '/api/products');
  assert.equal(shopAfterEdit.data.products[0].name, 'D1 Synced Notebook Pro');
  assert.equal(shopAfterEdit.data.products[0].price, 95);
  assert.equal(shopAfterEdit.data.products[0].availability, 'Out of Stock');

  // 7. Delete draft -> shop still has item -> publish -> shop is empty & history has 3 entries
  const deleteDraft = await req(env, '/api/admin/drafts', {
    method: 'POST',
    token,
    body: { operation: 'delete', product_id: productId },
  });
  assert.equal((await req(env, '/api/products')).data.products.length, 1);

  await req(env, `/api/admin/drafts/${deleteDraft.data.draft.id}/publish`, {
    method: 'POST',
    token,
  });
  assert.equal((await req(env, '/api/products')).data.products.length, 0);

  const finalState = await req(env, '/api/admin/state', { token });
  assert.equal(finalState.data.history.length, 3);
  assert.equal(finalState.data.drafts.filter((d) => d.status === 'pending').length, 0);

  // 8. Logout invalidates session
  await req(env, '/api/admin/logout', { method: 'POST', token });
  const afterLogout = await req(env, '/api/admin/state', { token });
  assert.equal(afterLogout.status, 401);
});

test('Cloudflare Worker Email OTP password reset and single Smstoreadmin enforcement', async () => {
  // Without email provider, OTP request must return 503 and never leak an OTP
  const envNoMail = makeEnv({ ADMIN_PASSWORD: 'SecretPassword!9' });
  const me = await req(envNoMail, '/api/admin/me');
  assert.equal(me.data.needsSetup, false);
  assert.equal(me.data.fixedUsername, 'Smstoreadmin');
  assert.equal(me.data.emailConfigured, false);

  const noMailRes = await req(envNoMail, '/api/admin/otp/request', { method: 'POST' });
  assert.equal(noMailRes.status, 503);
  assert.equal(noMailRes.data.otp, undefined);

  // Full OTP flow with mock SEND_OTP_EMAIL hook + env.ADMIN_PASSWORD fallback
  let deliveredOtp = null;
  let deliveredTo = null;
  const env = makeEnv({
    ADMIN_PASSWORD: 'SecretPassword!9',
    ADMIN_EMAIL: 'admin.owner@example.com',
    SEND_OTP_EMAIL: async ({ to, otp }) => {
      deliveredTo = to;
      deliveredOtp = otp;
    },
  });

  // Wrong username must be rejected even if password matches
  const wrongUser = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'owner', password: 'SecretPassword!9' },
  });
  assert.equal(wrongUser.status, 401);

  // Wrong password rejected
  const wrongPw = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'wrong' },
  });
  assert.equal(wrongPw.status, 401);

  // Initial login with ADMIN_PASSWORD secret succeeds for Smstoreadmin
  const login1 = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'SecretPassword!9' },
  });
  assert.equal(login1.status, 200);
  assert.equal(login1.data.username, 'Smstoreadmin');
  const oldToken = login1.data.token;

  // Request OTP
  const otpReq = await req(env, '/api/admin/otp/request', { method: 'POST' });
  assert.equal(otpReq.status, 200);
  assert.equal(otpReq.data.otp, undefined); // never exposed in HTTP response
  assert.equal(deliveredTo, 'admin.owner@example.com');
  assert.match(deliveredOtp, /^\d{6}$/);

  // Immediate resend hits 60s cooldown
  const cooldownHit = await req(env, '/api/admin/otp/request', { method: 'POST' });
  assert.equal(cooldownHit.status, 429);

  // Wrong username in password/change rejected
  const badChangeUser = await req(env, '/api/admin/password/change', {
    method: 'POST',
    body: { username: 'hacker', otp: deliveredOtp, newPassword: 'NewStrongPassword!2' },
  });
  assert.equal(badChangeUser.status, 400);

  // Wrong OTP rejected and decrements attempts
  const wrongOtp = deliveredOtp === '000000' ? '111111' : '000000';
  const badOtpRes = await req(env, '/api/admin/password/change', {
    method: 'POST',
    body: { username: 'Smstoreadmin', otp: wrongOtp, newPassword: 'NewStrongPassword!2' },
  });
  assert.equal(badOtpRes.status, 400);
  assert.match(badOtpRes.data.error, /4 attempt/);

  // Valid OTP updates password and revokes existing sessions
  const changeOk = await req(env, '/api/admin/password/change', {
    method: 'POST',
    body: { username: 'Smstoreadmin', otp: deliveredOtp, newPassword: 'NewStrongPassword!2' },
  });
  assert.equal(changeOk.status, 200);

  const oldSessionCheck = await req(env, '/api/admin/state', { token: oldToken });
  assert.equal(oldSessionCheck.status, 401);

  // OTP cannot be reused
  const reuseOtp = await req(env, '/api/admin/password/change', {
    method: 'POST',
    body: { username: 'Smstoreadmin', otp: deliveredOtp, newPassword: 'ThirdPassword!3' },
  });
  assert.equal(reuseOtp.status, 400);

  // Old ADMIN_PASSWORD secret is now overridden by D1 password hash
  const loginOld = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'SecretPassword!9' },
  });
  assert.equal(loginOld.status, 401);

  const loginNew = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'NewStrongPassword!2' },
  });
  assert.equal(loginNew.status, 200);
  assert.equal(loginNew.data.username, 'Smstoreadmin');
});

test('Cloudflare Worker blocks /admin, hardens /smstoreadmin, and enforces login lockout', async () => {
  const env = makeEnv({ ADMIN_PASSWORD: 'StrongPassword!9' });

  // Old predictable /admin path returns 404 with noindex
  const oldAdmin = await worker.fetch(new Request('https://store.example.com/admin'), env);
  assert.equal(oldAdmin.status, 404);
  assert.match(oldAdmin.headers.get('X-Robots-Tag') || '', /noindex/i);

  // Private /smstoreadmin path returns SPA with strict security headers
  const secureAdmin = await worker.fetch(new Request('https://store.example.com/smstoreadmin'), env);
  assert.equal(secureAdmin.status, 200);
  assert.match(secureAdmin.headers.get('X-Robots-Tag') || '', /noindex.*nofollow/i);
  assert.match(secureAdmin.headers.get('Cache-Control') || '', /no-store/i);
  assert.equal(secureAdmin.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(secureAdmin.headers.get('X-Content-Type-Options'), 'nosniff');

  // 5 consecutive failed logins from same IP trigger 15-minute 429 lockout
  const postLogin = (ip, username, password) =>
    worker.fetch(
      new Request('https://store.example.com/api/admin/login', {
        method: 'POST',
        headers: {
          Host: 'store.example.com',
          Origin: 'https://store.example.com',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify({ username, password }),
      }),
      env
    );

  for (let i = 0; i < 4; i += 1) {
    const res = await postLogin('203.0.113.10', 'Smstoreadmin', 'wrong');
    assert.equal(res.status, 401);
  }
  const fifth = await postLogin('203.0.113.10', 'Smstoreadmin', 'wrong');
  assert.equal(fifth.status, 429);

  // Even the right password is blocked for that locked IP during cooldown
  const blockedDuringLock = await postLogin('203.0.113.10', 'Smstoreadmin', 'StrongPassword!9');
  assert.equal(blockedDuringLock.status, 429);

  // Different IP with valid credentials can still sign in
  const otherIp = await postLogin('198.51.100.7', 'Smstoreadmin', 'StrongPassword!9');
  assert.equal(otherIp.status, 200);
});

test('Cloudflare Worker auto-initializes missing D1 tables on first login without 500 error', async () => {
  const db = new DatabaseSync(':memory:');
  function makeStatement(sql, params = []) {
    return {
      bind(...args) {
        return makeStatement(sql, args);
      },
      async first() {
        return db.prepare(sql).get(...params) ?? null;
      },
      async all() {
        return { results: db.prepare(sql).all(...params) };
      },
      async run() {
        const info = db.prepare(sql).run(...params);
        return { meta: { changes: Number(info.changes ?? 0) } };
      },
    };
  }
  const env = {
    ADMIN_PASSWORD: 'FreshDbPassword!1',
    DB: {
      prepare: (sql) => makeStatement(sql),
      async batch(statements) {
        db.exec('BEGIN');
        try {
          const out = [];
          for (const s of statements) out.push(await s.run());
          db.exec('COMMIT');
          return out;
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      },
    },
    ASSETS: {
      async fetch() {
        return new Response('<html>SPA</html>', { status: 200 });
      },
    },
  };

  // Fresh D1 database has NO tables yet — login must auto-initialize and succeed instead of 500
  const login = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'FreshDbPassword!1' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.ok, true);
  assert.equal(login.data.username, 'Smstoreadmin');
  assert.ok(login.data.token);

  const me = await req(env, '/api/admin/me', { token: login.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.authenticated, true);
});

test('Cloudflare Worker stores and serves uploaded product images freely in D1 without R2 binding', async () => {
  const env = makeEnv({ ADMIN_PASSWORD: 'ImageTestPassword!1' });

  const health = await req(env, '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.images, true);
  assert.equal(health.data.imageStorage, 'd1');

  const login = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'ImageTestPassword!1' },
  });
  assert.equal(login.status, 200);

  // Minimal valid 1x1 PNG bytes
  const pngBytes = Uint8Array.from(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    )
  );
  const formData = new FormData();
  formData.append('image', new File([pngBytes], 'sample.png', { type: 'image/png' }));

  const uploadRes = await worker.fetch(
    new Request('https://store.example.com/api/admin/images', {
      method: 'POST',
      headers: {
        Host: 'store.example.com',
        Origin: 'https://store.example.com',
        Authorization: `Bearer ${login.data.token}`,
      },
      body: formData,
    }),
    env
  );
  const uploadData = await uploadRes.json();
  assert.equal(uploadRes.status, 201);
  assert.equal(uploadData.storage, 'd1');
  assert.match(uploadData.image_url, /^\/api\/images\/[a-z0-9-]+\.png$/i);

  const imgRes = await worker.fetch(
    new Request(`https://store.example.com${uploadData.image_url}`),
    env
  );
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers.get('Content-Type'), 'image/png');
  const servedBytes = new Uint8Array(await imgRes.arrayBuffer());
  assert.deepEqual(servedBytes, pngBytes);
});

test('Cloudflare Worker serves edge-cached /api/products with ETag/304 and public security headers', async () => {
  const env = makeEnv();

  const homeRes = await worker.fetch(new Request('https://store.example.com/'), env);
  assert.equal(homeRes.status, 200);
  assert.equal(homeRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(homeRes.headers.get('X-Frame-Options'), 'DENY');
  assert.match(homeRes.headers.get('Strict-Transport-Security') || '', /max-age=31536000/);
  assert.match(homeRes.headers.get('Content-Security-Policy') || '', /frame-ancestors 'none'/);

  const productsRes = await req(env, '/api/products');
  assert.equal(productsRes.status, 200);
  assert.match(productsRes.headers.get('Cache-Control') || '', /s-maxage=120/);
  const etag = productsRes.headers.get('ETag');
  assert.ok(etag);

  const notModified = await worker.fetch(
    new Request('https://store.example.com/api/products', {
      headers: { 'If-None-Match': etag },
    }),
    env
  );
  assert.equal(notModified.status, 304);
});

test('Cloudflare Worker serves dynamic sitemap.xml, edge SEO metadata, Product JSON-LD, and true HTTP 404s', async () => {
  const spaHtml = `<!doctype html><html lang="en"><head>
    <title>Home Default</title>
    <meta name="description" content="Default desc" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://santhoshimathastore.smstore.workers.dev/" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://santhoshimathastore.smstore.workers.dev/" />
    <meta property="og:title" content="Home Default" />
    <meta property="og:description" content="Default desc" />
    <meta property="og:image" content="https://santhoshimathastore.smstore.workers.dev/assets/og-image.jpg" />
    <meta property="og:image:alt" content="Default alt" />
    <meta name="twitter:title" content="Home Default" />
    <meta name="twitter:description" content="Default desc" />
    <meta name="twitter:image" content="https://santhoshimathastore.smstore.workers.dev/assets/og-image.jpg" />
  </head><body><div id="root"></div></body></html>`;

  const env = makeEnv({
    ADMIN_PASSWORD: 'SeoTestPassword!1',
    ASSETS: {
      async fetch() {
        return new Response(spaHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  });

  // Seed one published product with a live offer
  const login = await req(env, '/api/admin/login', {
    method: 'POST',
    body: { username: 'Smstoreadmin', password: 'SeoTestPassword!1' },
  });
  const token = login.data.token;
  const draft = await req(env, '/api/admin/drafts', {
    method: 'POST',
    token,
    body: {
      operation: 'create',
      product: {
        name: 'Classmate Ball Pen',
        category: 'Pens & Writing',
        description: 'Smooth blue ball pen for school and office.',
        price: 20,
        unit: 'piece',
        stock_quantity: 50,
        availability: 'Available',
        image_urls: ['/api/images/pen.webp'],
        offer_active: true,
        offer_price: 15,
        offer_label: 'Deal',
        offer_ends_at: '2028-01-01T00:00:00.000Z',
      },
    },
  });
  const published = await req(env, `/api/admin/drafts/${draft.data.draft.id}/publish`, {
    method: 'POST',
    token,
  });
  const shortId = published.data.product.id.replace(/^prod-/, '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase();
  const expectedProdPath = `/stationery/product/classmate-ball-pen-${shortId}`;

  // 1. Dynamic sitemap.xml includes /, /stationery, category, and product with <lastmod>
  const sitemapRes = await worker.fetch(new Request('https://store.example.com/sitemap.xml'), env);
  assert.equal(sitemapRes.status, 200);
  assert.match(sitemapRes.headers.get('Content-Type') || '', /application\/xml/);
  const xml = await sitemapRes.text();
  assert.match(xml, /<loc>https:\/\/santhoshimathastore\.smstore\.workers\.dev\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/santhoshimathastore\.smstore\.workers\.dev\/stationery<\/loc>/);
  assert.match(xml, /<loc>https:\/\/santhoshimathastore\.smstore\.workers\.dev\/stationery\/category\/pens-and-writing<\/loc>/);
  assert.ok(xml.includes(`https://santhoshimathastore.smstore.workers.dev${expectedProdPath}`));
  assert.match(xml, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);

  // 2. /stationery has unique title + self-canonical; ?q= sets noindex, follow
  const shopRes = await worker.fetch(new Request('https://store.example.com/stationery'), env);
  assert.equal(shopRes.status, 200);
  const shopHtml = await shopRes.text();
  assert.match(shopHtml, /<title>Stationery &amp; Gift Shop \| Santhoshi Matha Store<\/title>/);
  assert.match(shopHtml, /rel="canonical" href="https:\/\/santhoshimathastore\.smstore\.workers\.dev\/stationery"/);
  assert.match(shopHtml, /BreadcrumbList/);

  const searchRes = await worker.fetch(new Request('https://store.example.com/stationery?q=pen'), env);
  assert.equal(searchRes.status, 200);
  const searchHtml = await searchRes.text();
  assert.match(searchHtml, /name="robots" content="noindex, follow"/);

  // 3. Category page returns 200 with canonical for real category, 404 for nonexistent
  const catRes = await worker.fetch(new Request('https://store.example.com/stationery/category/pens-and-writing'), env);
  assert.equal(catRes.status, 200);
  const catHtml = await catRes.text();
  assert.match(catHtml, /Pens &amp; Writing – Stationery \| Santhoshi Matha Store/);
  assert.match(catHtml, /stationery\/category\/pens-and-writing/);

  const missingCatRes = await worker.fetch(new Request('https://store.example.com/stationery/category/no-such-category'), env);
  assert.equal(missingCatRes.status, 404);
  assert.match(missingCatRes.headers.get('X-Robots-Tag') || '', /noindex/i);

  // 4. Product page injects real Product + Offer JSON-LD (no fake ratings)
  const prodRes = await worker.fetch(new Request(`https://store.example.com${expectedProdPath}`), env);
  assert.equal(prodRes.status, 200);
  const prodHtml = await prodRes.text();
  assert.match(prodHtml, /<title>Classmate Ball Pen \| Santhoshi Matha Store<\/title>/);
  assert.match(prodHtml, /property="og:type" content="product"/);
  assert.match(prodHtml, /"price":15/);
  assert.match(prodHtml, /"priceCurrency":"INR"/);
  assert.match(prodHtml, /https:\/\/schema\.org\/InStock/);
  assert.doesNotMatch(prodHtml, /aggregateRating/i);

  const missingProdRes = await worker.fetch(new Request('https://store.example.com/stationery/product/ghost-item-00000000'), env);
  assert.equal(missingProdRes.status, 404);
  assert.match(missingProdRes.headers.get('X-Robots-Tag') || '', /noindex/i);

  // 5. Unknown path returns genuine HTTP 404 with noindex (no soft-404)
  const notFoundRes = await worker.fetch(new Request('https://store.example.com/does-not-exist-seo-check'), env);
  assert.equal(notFoundRes.status, 404);
  assert.match(notFoundRes.headers.get('X-Robots-Tag') || '', /noindex/i);
  const notFoundHtml = await notFoundRes.text();
  assert.match(notFoundHtml, /Page Not Found \| Santhoshi Matha Store/);
});

