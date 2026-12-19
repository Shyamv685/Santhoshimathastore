import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_SMTP_HOST,
  DEFAULT_SMTP_PORT,
  DEFAULT_SMTP_SECURE,
  DEFAULT_STORE_NAME,
  FIXED_ADMIN_USERNAME,
  buildAdminOrderNotificationEmail,
  buildCustomerOrderConfirmationEmail,
  buildOtpEmailContent,
  createOtpAuthStore,
  formatSmtpErrorMessage,
  getAdminRecipientEmail,
  getEmailProviderConfig,
  getSmtpConfig,
  maskEmail,
  sanitizeHeaderText,
  sendOrderEmails,
  sendRealOtpEmail,
  sendSmtpTestEmail,
  validateOrderEmailPayload,
  verifySmtpConnection,
  type EmailLogger,
} from './emailOtpService.ts';

function createMemoryLogger(): { logger: EmailLogger; logs: string[]; errors: string[] } {
  const logs: string[] = [];
  const errors: string[] = [];
  return {
    logs,
    errors,
    logger: {
      info: (msg) => logs.push(msg),
      error: (msg) => errors.push(msg),
    },
  };
}

test('getSmtpConfig defaults to Gmail SMTP 465 secure=true and ignores RESEND_API_KEY', () => {
  // Even if RESEND_API_KEY is present, it is completely ignored
  const unconfigured = getSmtpConfig({ RESEND_API_KEY: 're_legacy_key' });
  assert.equal(unconfigured.provider, 'none');
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.host, DEFAULT_SMTP_HOST);
  assert.equal(unconfigured.port, DEFAULT_SMTP_PORT);
  assert.equal(unconfigured.secure, DEFAULT_SMTP_SECURE);

  const gmail = getSmtpConfig({
    SMTP_USER: 'santhoshimathastore@gmail.com',
    SMTP_PASS: 'abcd efgh ijkl mnop',
    EMAIL_FROM: 'santhoshimathastore@gmail.com',
  });
  assert.equal(gmail.provider, 'smtp');
  assert.equal(gmail.configured, true);
  assert.equal(gmail.host, 'smtp.gmail.com');
  assert.equal(gmail.port, 465);
  assert.equal(gmail.secure, true);
  assert.equal(gmail.pass, 'abcdefghijklmnop');
  assert.equal(gmail.fromAddress, `${DEFAULT_STORE_NAME} <santhoshimathastore@gmail.com>`);

  const providerCfg = getEmailProviderConfig({
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true',
    SMTP_USER: 'santhoshimathastore@gmail.com',
    SMTP_PASS: 'abcdefghijklmnop',
    EMAIL_FROM: 'Santhoshi Matha Store <santhoshimathastore@gmail.com>',
  });
  assert.equal(providerCfg.provider, 'smtp');
  assert.equal(providerCfg.configured, true);
  assert.equal(providerCfg.host, 'smtp.gmail.com');
  assert.equal(providerCfg.port, 465);
  assert.equal(providerCfg.secure, true);
});

test('getAdminRecipientEmail prioritizes ADMIN_EMAIL over SMTP_USER and default store email', () => {
  assert.equal(
    getAdminRecipientEmail({
      ADMIN_EMAIL: 'owner@example.com',
      SMTP_USER: 'sender@gmail.com',
    }),
    'owner@example.com'
  );
  assert.equal(
    getAdminRecipientEmail({ SMTP_USER: 'sender@gmail.com' }),
    'sender@gmail.com'
  );
  assert.equal(getAdminRecipientEmail({}), DEFAULT_ADMIN_EMAIL);
  assert.equal(maskEmail('santhoshimathastore@gmail.com'), 'sa***@gmail.com');
});

test('verifySmtpConnection verifies Nodemailer transport and never logs passwords', async () => {
  const { logger, logs, errors } = createMemoryLogger();
  const capture: { cfg: Record<string, unknown> | null } = { cfg: null };

  const missing = await verifySmtpConnection({ env: {}, logger });
  assert.equal(missing.ok, false);
  assert.match(String(missing.error), /not configured/i);

  const ok = await verifySmtpConnection({
    env: {
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'santhoshimathastore@gmail.com',
      SMTP_PASS: 'super secret app pass',
    },
    logger,
    createTransportImpl: ((cfg: Record<string, unknown>) => {
      capture.cfg = cfg;
      return { verify: async () => true };
    }) as never,
  });

  assert.equal(ok.ok, true);
  assert.ok(capture.cfg);
  assert.equal(capture.cfg.host, 'smtp.gmail.com');
  assert.equal(capture.cfg.port, 465);
  assert.equal(capture.cfg.secure, true);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].includes('super secret'), false);
  assert.equal(logs[0].includes('supersecret'), false);

  const fail = await verifySmtpConnection({
    env: {
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'santhoshimathastore@gmail.com',
      SMTP_PASS: 'wrongpass1234567',
    },
    logger,
    createTransportImpl: (() => ({
      verify: async () => {
        const err = new Error('Invalid login: 535-5.7.8 Username and Password not accepted') as Error & {
          code?: string;
          responseCode?: number;
        };
        err.code = 'EAUTH';
        err.responseCode = 535;
        throw err;
      },
    })) as never,
  });

  assert.equal(fail.ok, false);
  assert.match(String(fail.error), /Google App Password/i);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].includes('wrongpass1234567'), false);
});

test('sendRealOtpEmail sends via Gmail SMTP with safe logging and rejects unconfigured env', async () => {
  const { logger, logs } = createMemoryLogger();

  await assert.rejects(
    () => sendRealOtpEmail({ toEmail: 'owner@example.com', otp: '123456', env: {}, logger }),
    /not configured yet/i
  );

  const smtpCapture: {
    mailOptions: Record<string, unknown> | null;
    transportConfig: Record<string, unknown> | null;
  } = { mailOptions: null, transportConfig: null };

  const res = await sendRealOtpEmail({
    toEmail: 'santhoshimathastore@gmail.com',
    otp: '908172',
    logger,
    env: {
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'santhoshimathastore@gmail.com',
      SMTP_PASS: 'abcd efgh ijkl mnop',
      EMAIL_FROM: 'Santhoshi Matha Store <santhoshimathastore@gmail.com>',
    },
    createTransportImpl: ((cfg: Record<string, unknown>) => {
      smtpCapture.transportConfig = cfg;
      return {
        sendMail: async (opts: Record<string, unknown>) => {
          smtpCapture.mailOptions = opts;
          return { messageId: '<otp-msg-1@gmail.com>' };
        },
      };
    }) as never,
  });

  assert.equal(res.provider, 'smtp');
  assert.equal(res.messageId, '<otp-msg-1@gmail.com>');
  assert.ok(smtpCapture.transportConfig);
  assert.ok(smtpCapture.mailOptions);
  assert.equal(smtpCapture.transportConfig.host, 'smtp.gmail.com');
  assert.equal(smtpCapture.transportConfig.port, 465);
  assert.equal(smtpCapture.transportConfig.secure, true);
  assert.equal((smtpCapture.transportConfig.auth as Record<string, string>).pass, 'abcdefghijklmnop');
  assert.equal(smtpCapture.mailOptions.from, 'Santhoshi Matha Store <santhoshimathastore@gmail.com>');
  assert.match(String(smtpCapture.mailOptions.subject), /908172/);
  // Never log OTP codes or passwords
  assert.equal(logs.some((l) => l.includes('908172') || l.includes('abcdefghijklmnop')), false);

  const content = buildOtpEmailContent('112233');
  assert.match(content.html, /112233/);
  assert.match(content.html, /10 minutes/);
});

test('order confirmation and admin notification emails recompute totals and escape HTML/headers', async () => {
  const { logger, logs } = createMemoryLogger();

  const order = validateOrderEmailPayload({
    orderId: 'ORD-2026-001',
    customerName: '<script>alert(1)</script>Ravi',
    customerEmail: 'customer@example.com',
    customerPhone: '9876543210',
    deliveryAddress: 'Main Road, Lalakamagam',
    paymentMethod: 'UPI',
    paymentStatus: 'Paid',
    notes: 'Call on arrival\r\nBcc: evil@attacker.com',
    totalAmount: 1, // spoofed client total must be ignored
    items: [
      { name: 'Notebook <img src=x onerror=alert(1)>', quantity: 2, unitPrice: 50 },
      { name: 'Blue Pen', quantity: 5, unitPrice: 10 },
    ],
  });

  // Server-recomputed total: 2*50 + 5*10 = 150
  assert.equal(order.totalAmount, 150);
  assert.equal(order.notes.includes('\r'), false);
  assert.equal(order.notes.includes('\n'), false);

  const customerEmail = buildCustomerOrderConfirmationEmail(order);
  assert.equal(customerEmail.html.includes('<script>'), false);
  assert.equal(customerEmail.html.includes('<img src=x'), false);
  assert.match(customerEmail.html, /&lt;script&gt;/);
  assert.match(customerEmail.html, /₹150/);

  const adminEmail = buildAdminOrderNotificationEmail(order);
  assert.equal(adminEmail.html.includes('<script>'), false);
  assert.match(adminEmail.subject, /ORD-2026-001/);

  const sentMails: Array<Record<string, unknown>> = [];
  const result = await sendOrderEmails({
    order,
    logger,
    env: {
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'santhoshimathastore@gmail.com',
      SMTP_PASS: 'abcdefghijklmnop',
      ADMIN_EMAIL: 'santhoshimathastore@gmail.com',
    },
    createTransportImpl: (() => ({
      sendMail: async (opts: Record<string, unknown>) => {
        sentMails.push(opts);
        return { messageId: `<order-${sentMails.length}@gmail.com>` };
      },
    })) as never,
  });

  assert.equal(result.customerEmailSent, true);
  assert.equal(result.adminEmailSent, true);
  assert.equal(sentMails.length, 2);
  const recipients = sentMails.map((m) => m.to).sort();
  assert.deepEqual(recipients, ['customer@example.com', 'santhoshimathastore@gmail.com']);
  assert.equal(logs.length, 2);

  // Header sanitization & test email
  assert.equal(sanitizeHeaderText('Hello\r\nBcc: x@y.com'), 'Hello Bcc: x@y.com');
  const testRes = await sendSmtpTestEmail({
    logger,
    env: {
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'santhoshimathastore@gmail.com',
      SMTP_PASS: 'abcdefghijklmnop',
      ADMIN_EMAIL: 'santhoshimathastore@gmail.com',
    },
    createTransportImpl: (() => ({
      sendMail: async () => ({ messageId: '<test-1@gmail.com>' }),
    })) as never,
  });
  assert.equal(testRes.provider, 'smtp');
  assert.equal(testRes.toMasked, 'sa***@gmail.com');
});

test('formatSmtpErrorMessage produces actionable non-secret guidance', () => {
  assert.match(formatSmtpErrorMessage({ code: 'EAUTH', responseCode: 535 }), /Google App Password/i);
  assert.match(formatSmtpErrorMessage({ code: 'ENOTFOUND' }), /smtp\.gmail\.com/i);
  assert.match(formatSmtpErrorMessage({ code: 'ETIMEDOUT' }), /465/);
  assert.match(formatSmtpErrorMessage({ responseCode: 550 }), /EMAIL_FROM/);
});

test('createOtpAuthStore hashes OTPs & passwords, enforces cooldown/lockout, and persists scrypt hash', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smstore-otp-'));
  const dataFile = path.join(tmpDir, 'admin-auth.json');
  let clock = 1_700_000_000_000;

  try {
    const store = createOtpAuthStore({ dataFilePath: dataFile, now: () => clock });
    assert.equal(store.hasServerPassword({}), false);

    // Issue OTP and enforce 60s resend cooldown
    const issued = store.issueOtp();
    assert.match(issued.otp, /^\d{6}$/);
    assert.throws(() => store.issueOtp(), /Please wait 60s/);

    // Wrong OTP decrements remaining attempts
    const badOtp = issued.otp === '000000' ? '111111' : '000000';
    assert.throws(
      () =>
        store.verifyOtpAndResetPassword({
          username: FIXED_ADMIN_USERNAME,
          otp: badOtp,
          newPassword: 'NewStrongPassword!9',
          email: 'owner@example.com',
        }),
      /4 attempt/
    );

    // Valid OTP resets password and hashes with scrypt (no plaintext stored)
    const reset = store.verifyOtpAndResetPassword({
      username: FIXED_ADMIN_USERNAME,
      otp: issued.otp,
      newPassword: 'NewStrongPassword!9',
      email: 'owner@example.com',
    });
    assert.match(reset.message, /updated successfully/i);

    const rawFile = fs.readFileSync(dataFile, 'utf8');
    assert.equal(rawFile.includes('NewStrongPassword!9'), false);
    assert.equal(store.hasServerPassword({}), true);

    // Reuse of consumed OTP blocked
    assert.throws(
      () =>
        store.verifyOtpAndResetPassword({
          username: FIXED_ADMIN_USERNAME,
          otp: issued.otp,
          newPassword: 'AnotherPassword!8',
          email: 'owner@example.com',
        }),
      /expired or is invalid/i
    );

    // Login verifies scrypt hash and enforces IP brute-force lockout
    const okLogin = store.verifyLogin('10.0.0.1', FIXED_ADMIN_USERNAME, 'NewStrongPassword!9', {});
    assert.equal(okLogin.ok, true);
    assert.equal(store.isValidSession(okLogin.token), true);

    for (let i = 0; i < 4; i += 1) {
      const fail = store.verifyLogin('10.0.0.2', FIXED_ADMIN_USERNAME, 'wrong', {});
      assert.equal(fail.statusCode, 401);
    }
    const locked = store.verifyLogin('10.0.0.2', FIXED_ADMIN_USERNAME, 'wrong', {});
    assert.equal(locked.statusCode, 429);

    // Reloading store from disk keeps the new scrypt password hash
    const reloaded = createOtpAuthStore({ dataFilePath: dataFile, now: () => clock });
    assert.equal(reloaded.hasServerPassword({}), true);
    const loginReloaded = reloaded.verifyLogin(
      '10.0.0.3',
      FIXED_ADMIN_USERNAME,
      'NewStrongPassword!9',
      {}
    );
    assert.equal(loginReloaded.ok, true);

    // After 10-minute expiry, OTP fails
    clock += 120_000;
    const issued2 = reloaded.issueOtp();
    clock += 11 * 60 * 1000;
    assert.throws(
      () =>
        reloaded.verifyOtpAndResetPassword({
          username: FIXED_ADMIN_USERNAME,
          otp: issued2.otp,
          newPassword: 'ExpiredPassword!1',
          email: 'owner@example.com',
        }),
      /expired or is invalid/i
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
