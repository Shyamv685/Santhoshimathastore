import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  FIXED_ADMIN_USERNAME,
  createOtpAuthStore,
  getAdminRecipientEmail,
  getEmailProviderConfig,
  maskEmail,
  sendOrderEmails,
  sendRealOtpEmail,
  sendSmtpTestEmail,
  validateOrderEmailPayload,
  verifySmtpConnection,
} from './server/emailOtpService.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const authStore = createOtpAuthStore();
const orderNotifyAttempts = new Map<string, number[]>();
const notifiedOrderIds = new Map<string, number>();
const ORDER_NOTIFY_WINDOW_MS = 15 * 60 * 1000;
const ORDER_NOTIFY_MAX_PER_WINDOW = 5;
const ORDER_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function isOrderNotifyRateLimited(clientIp: string): boolean {
  const now = Date.now();
  const key = clientIp.slice(0, 80) || 'default';
  const recent = (orderNotifyAttempts.get(key) || []).filter(
    (ts) => now - ts < ORDER_NOTIFY_WINDOW_MS
  );
  if (recent.length >= ORDER_NOTIFY_MAX_PER_WINDOW) {
    orderNotifyAttempts.set(key, recent);
    return true;
  }
  recent.push(now);
  orderNotifyAttempts.set(key, recent);
  return false;
}

function isDuplicateOrderId(orderId: string): boolean {
  const now = Date.now();
  // Prune expired entries opportunistically
  if (notifiedOrderIds.size > 500) {
    for (const [id, ts] of notifiedOrderIds.entries()) {
      if (now - ts > ORDER_DEDUPE_TTL_MS) notifiedOrderIds.delete(id);
    }
  }
  const existing = notifiedOrderIds.get(orderId);
  if (existing && now - existing < ORDER_DEDUPE_TTL_MS) {
    return true;
  }
  return false;
}

const SECURE_ADMIN_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function isSameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function setNoCacheJsonHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // CSRF Origin validation on state-changing API routes
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    setNoCacheJsonHeaders(res);
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      if (!isSameOrigin(req)) {
        res.status(403).json({ error: 'Cross-origin request denied' });
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const emailConfig = getEmailProviderConfig(process.env);
    res.json({
      ok: true,
      mode: 'local',
      emailOtp: true,
      emailConfigured: emailConfig.configured,
      emailProvider: emailConfig.provider,
      smtpHost: emailConfig.host,
      smtpPort: emailConfig.port,
      smtpSecure: emailConfig.secure,
    });
  });

  app.get('/api/otp/status', (_req: Request, res: Response) => {
    const emailConfig = getEmailProviderConfig(process.env);
    const recipient = getAdminRecipientEmail(process.env, authStore.getSavedEmail());
    res.json({
      emailConfigured: emailConfig.configured,
      provider: emailConfig.provider,
      smtpHost: emailConfig.host,
      smtpPort: emailConfig.port,
      smtpSecure: emailConfig.secure,
      maskedEmail: maskEmail(recipient),
      serverPasswordConfigured: authStore.hasServerPassword(process.env),
    });
  });

  app.post('/api/otp/request', async (_req: Request, res: Response) => {
    const emailConfig = getEmailProviderConfig(process.env);
    if (!emailConfig.configured) {
      res.status(503).json({
        error:
          'Gmail SMTP is not configured yet. Set SMTP_HOST (smtp.gmail.com), SMTP_PORT (465), SMTP_SECURE (true), SMTP_USER, SMTP_PASS, EMAIL_FROM, and ADMIN_EMAIL in Settings → Secrets.',
      });
      return;
    }

    let issued: { otp: string; expiresInMinutes: number; cooldownSeconds: number };
    try {
      issued = authStore.issueOtp();
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 429;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Please wait before requesting another OTP.',
      });
      return;
    }

    const recipient = getAdminRecipientEmail(process.env, authStore.getSavedEmail());
    try {
      const delivered = await sendRealOtpEmail({
        toEmail: recipient,
        otp: issued.otp,
        env: process.env,
      });
      res.json({
        ok: true,
        provider: delivered.provider,
        maskedEmail: maskEmail(recipient),
        expiresInMinutes: issued.expiresInMinutes,
        cooldownSeconds: issued.cooldownSeconds,
      });
    } catch (err) {
      // Allow immediate retry if email delivery failed
      authStore.rollbackOtp();
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Failed to send OTP email.',
      });
    }
  });

  app.post('/api/otp/verify', (req: Request, res: Response) => {
    const username = String(req.body?.username ?? FIXED_ADMIN_USERNAME);
    const otp = String(req.body?.otp ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    const recipient = getAdminRecipientEmail(process.env, authStore.getSavedEmail());

    try {
      const result = authStore.verifyOtpAndResetPassword({
        username,
        otp,
        newPassword,
        email: recipient,
      });
      res.json({ ok: true, message: result.message });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 400;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Could not verify OTP.',
      });
    }
  });

  app.post('/api/auth/verify', (req: Request, res: Response) => {
    const username = String(req.body?.username ?? '');
    const password = String(req.body?.password ?? '');
    const clientIp = req.ip || req.socket.remoteAddress || 'default';
    const result = authStore.verifyLogin(clientIp, username, password, process.env);

    if (!result.configured) {
      res.json({ ok: false, configured: false });
      return;
    }

    if (!result.ok) {
      res.status(result.statusCode || 401).json({
        ok: false,
        configured: true,
        error: result.error || 'Invalid username or password',
      });
      return;
    }

    res.json({
      ok: true,
      configured: true,
      username: FIXED_ADMIN_USERNAME,
      token: result.token,
    });
  });

  app.post('/api/orders/notify', async (req: Request, res: Response) => {
    const emailConfig = getEmailProviderConfig(process.env);
    if (!emailConfig.configured) {
      res.status(503).json({
        error:
          'Gmail SMTP is not configured yet. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, EMAIL_FROM, and ADMIN_EMAIL in Settings → Secrets.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'default';
    if (isOrderNotifyRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Too many order email requests. Please wait before trying again.',
      });
      return;
    }

    let order;
    try {
      order = validateOrderEmailPayload(req.body);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid order details.',
      });
      return;
    }

    if (isDuplicateOrderId(order.orderId)) {
      res.json({
        ok: true,
        duplicate: true,
        customerEmailSent: true,
        adminEmailSent: true,
      });
      return;
    }

    const result = await sendOrderEmails({ order, env: process.env });
    if (result.customerEmailSent || result.adminEmailSent) {
      notifiedOrderIds.set(order.orderId, Date.now());
    }

    if (!result.customerEmailSent && !result.adminEmailSent) {
      res.status(503).json({
        ok: false,
        ...result,
        error: result.adminError || result.customerError || 'Failed to send order emails.',
      });
      return;
    }

    res.json({ ok: true, ...result });
  });

  app.post('/api/smtp/test', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!authStore.isValidSession(token)) {
      res.status(401).json({ error: 'Admin sign-in required to test SMTP.' });
      return;
    }

    const verify = await verifySmtpConnection({ env: process.env });
    if (!verify.ok) {
      res.status(503).json(verify);
      return;
    }

    try {
      const sent = await sendSmtpTestEmail({ env: process.env });
      res.json({
        ok: true,
        host: verify.host,
        port: verify.port,
        secure: verify.secure,
        messageId: sent.messageId,
        toMasked: sent.toMasked,
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to send SMTP test email.',
      });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    authStore.revokeSession(extractBearerToken(req));
    res.json({ ok: true });
  });

  // Block the old predictable /admin path
  app.use((req: Request, res: Response, next: NextFunction) => {
    const lowerPath = req.path.toLowerCase();
    if (lowerPath === '/admin' || lowerPath.startsWith('/admin/')) {
      res.status(404);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send('Not Found');
      return;
    }
    if (lowerPath === '/smstoreadmin' || lowerPath.startsWith('/smstoreadmin/')) {
      for (const [k, v] of Object.entries(SECURE_ADMIN_HEADERS)) {
        res.setHeader(k, v);
      }
    }
    next();
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
        return;
      }
      res.status(404).send('Build output not found. Run npm run build first.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const emailConfig = getEmailProviderConfig(process.env);
    console.log(
      `Santhoshi Matha Store server listening on http://localhost:${PORT} (Gmail SMTP: ${
        emailConfig.configured
          ? `${emailConfig.host}:${emailConfig.port} secure=${emailConfig.secure}`
          : 'not configured'
      })`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
