import nodemailer from 'nodemailer';

export const FIXED_ADMIN_USERNAME = 'Smstoreadmin';
export const DEFAULT_STORE_NAME = 'Santhoshi Matha Store';
export const DEFAULT_ADMIN_EMAIL = 'santhoshimathastore@gmail.com';
export const DEFAULT_SMTP_HOST = 'smtp.gmail.com';
export const DEFAULT_SMTP_PORT = 465;
export const DEFAULT_SMTP_SECURE = true;

export type EmailProvider = 'smtp' | 'none';

export interface SmtpConfig {
  provider: EmailProvider;
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromAddress: string;
}

export interface EmailLogger {
  info: (message: string) => void;
  error: (message: string) => void;
}

export interface OrderEmailItem {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ValidatedOrderEmailPayload {
  orderId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  paymentMethod: string;
  paymentStatus: string;
  notes: string;
  items: OrderEmailItem[];
  totalAmount: number;
  createdAt: string;
}

export interface EmailDeliveryResult {
  provider: 'smtp';
  messageId: string;
}

const defaultLogger: EmailLogger = {
  info: (message) => console.info(message),
  error: (message) => console.error(message),
};

export function sanitizeHeaderText(value: string, maxLength = 200): string {
  return String(value ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isValidEmail(email: string): boolean {
  const s = String(email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 160 && !/[\r\n]/.test(s);
}

export function maskEmail(email: string): string {
  const clean = String(email || '').trim();
  const at = clean.indexOf('@');
  if (at <= 0) return 'admin email';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
}

function parseBooleanEnv(value: string | undefined, fallback: boolean): boolean {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

function formatSenderAddress(rawFrom: string | undefined, smtpUser: string): string {
  const cleaned = sanitizeHeaderText(rawFrom || '', 220);
  if (cleaned) {
    if (cleaned.includes('<') && cleaned.includes('>')) {
      return cleaned;
    }
    if (isValidEmail(cleaned)) {
      return `${DEFAULT_STORE_NAME} <${cleaned}>`;
    }
  }
  const fallbackEmail = isValidEmail(smtpUser) ? smtpUser : DEFAULT_ADMIN_EMAIL;
  return `${DEFAULT_STORE_NAME} <${fallbackEmail}>`;
}

export function getSmtpConfig(
  env: Record<string, string | undefined> = process.env
): SmtpConfig {
  const host = sanitizeHeaderText(env.SMTP_HOST || '', 160) || DEFAULT_SMTP_HOST;
  const parsedPort = Number(env.SMTP_PORT);
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
      ? parsedPort
      : DEFAULT_SMTP_PORT;
  const secure = parseBooleanEnv(env.SMTP_SECURE, port === 465 ? true : DEFAULT_SMTP_SECURE);
  const user = sanitizeHeaderText(env.SMTP_USER || '', 160);
  const rawPass = String(env.SMTP_PASS || '');
  // Google App Passwords are often displayed with spaces (e.g. "abcd efgh ijkl mnop")
  const pass = host.toLowerCase().includes('gmail.com')
    ? rawPass.replace(/\s+/g, '')
    : rawPass.trim();
  const configured = Boolean(host && user && pass);
  const fromAddress = formatSenderAddress(env.EMAIL_FROM, user);

  return {
    provider: configured ? 'smtp' : 'none',
    configured,
    host,
    port,
    secure,
    user,
    pass,
    fromAddress,
  };
}

export function getEmailProviderConfig(
  env: Record<string, string | undefined> = process.env
): {
  provider: EmailProvider;
  configured: boolean;
  fromAddress: string;
  host: string;
  port: number;
  secure: boolean;
} {
  const cfg = getSmtpConfig(env);
  return {
    provider: cfg.provider,
    configured: cfg.configured,
    fromAddress: cfg.fromAddress,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
  };
}

export function getAdminRecipientEmail(
  env: Record<string, string | undefined> = process.env,
  savedEmail?: string | null
): string {
  const envEmail = (env.ADMIN_EMAIL || '').trim();
  if (envEmail && isValidEmail(envEmail)) return envEmail;

  const smtpUser = (env.SMTP_USER || '').trim();
  if (smtpUser && isValidEmail(smtpUser)) return smtpUser;

  if (savedEmail && isValidEmail(savedEmail)) return savedEmail.trim();

  return DEFAULT_ADMIN_EMAIL;
}

export function formatSmtpErrorMessage(err: unknown): string {
  const code = String((err as { code?: string })?.code || '').toUpperCase();
  const responseCode = Number((err as { responseCode?: number })?.responseCode || 0);
  const rawMessage = String(err instanceof Error ? err.message : err || '').toLowerCase();

  if (
    code === 'EAUTH' ||
    responseCode === 535 ||
    responseCode === 534 ||
    rawMessage.includes('invalid login') ||
    rawMessage.includes('badcredentials') ||
    rawMessage.includes('username and password not accepted')
  ) {
    return 'Gmail SMTP authentication failed. Verify SMTP_USER and use a 16-character Google App Password for SMTP_PASS (requires 2-Step Verification).';
  }

  if (code === 'ENOTFOUND' || rawMessage.includes('getaddrinfo')) {
    return 'SMTP server hostname could not be resolved. Check SMTP_HOST (use smtp.gmail.com for Gmail).';
  }

  if (
    code === 'ECONNECTION' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNREFUSED' ||
    code === 'ESOCKET'
  ) {
    return 'Could not connect to the SMTP server. Verify SMTP_HOST (smtp.gmail.com), SMTP_PORT (465), and SMTP_SECURE (true).';
  }

  if (responseCode === 550 || responseCode === 553) {
    return 'SMTP server rejected the sender or recipient email address. Check EMAIL_FROM, SMTP_USER, and the recipient address.';
  }

  return 'Could not send email via Gmail SMTP. Check SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, and EMAIL_FROM.';
}

function getSafeErrorMeta(err: unknown): string {
  const code = sanitizeHeaderText(String((err as { code?: string })?.code || 'UNKNOWN'), 40);
  const responseCode = Number((err as { responseCode?: number })?.responseCode || 0);
  return responseCode > 0 ? `code=${code} responseCode=${responseCode}` : `code=${code}`;
}

export function createSmtpTransporter(
  config: SmtpConfig,
  createTransportImpl: typeof nodemailer.createTransport = nodemailer.createTransport
) {
  return createTransportImpl({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export async function verifySmtpConnection(options?: {
  env?: Record<string, string | undefined>;
  createTransportImpl?: typeof nodemailer.createTransport;
  logger?: EmailLogger;
}): Promise<{ ok: boolean; host: string; port: number; secure: boolean; error?: string }> {
  const env = options?.env || process.env;
  const logger = options?.logger || defaultLogger;
  const config = getSmtpConfig(env);

  if (!config.configured) {
    return {
      ok: false,
      host: config.host,
      port: config.port,
      secure: config.secure,
      error:
        'Gmail SMTP is not configured. Set SMTP_USER and SMTP_PASS (16-character Google App Password) in Settings → Secrets.',
    };
  }

  const transporter = createSmtpTransporter(config, options?.createTransportImpl);
  try {
    await transporter.verify();
    logger.info(
      `[EMAIL] SMTP connection verified | host=${config.host}:${config.port} secure=${config.secure} user=${maskEmail(config.user)}`
    );
    return {
      ok: true,
      host: config.host,
      port: config.port,
      secure: config.secure,
    };
  } catch (err) {
    const safeError = formatSmtpErrorMessage(err);
    logger.error(
      `[EMAIL] SMTP verification failed | host=${config.host}:${config.port} ${getSafeErrorMeta(err)} | ${safeError}`
    );
    return {
      ok: false,
      host: config.host,
      port: config.port,
      secure: config.secure,
      error: safeError,
    };
  }
}

export async function sendEmailMessage(options: {
  to: string;
  subject: string;
  text: string;
  html: string;
  emailType: 'otp' | 'order_confirmation' | 'admin_order_notification' | 'smtp_test';
  env?: Record<string, string | undefined>;
  createTransportImpl?: typeof nodemailer.createTransport;
  logger?: EmailLogger;
}): Promise<EmailDeliveryResult> {
  const env = options.env || process.env;
  const logger = options.logger || defaultLogger;
  const config = getSmtpConfig(env);

  if (!config.configured) {
    throw new Error(
      'Gmail SMTP is not configured yet. Set SMTP_HOST (smtp.gmail.com), SMTP_PORT (465), SMTP_SECURE (true), SMTP_USER, SMTP_PASS, and EMAIL_FROM in Settings → Secrets.'
    );
  }

  const toEmail = String(options.to || '').trim();
  if (!isValidEmail(toEmail)) {
    throw new Error('Recipient email address is invalid.');
  }

  const safeSubject = sanitizeHeaderText(options.subject, 200);
  const transporter = createSmtpTransporter(config, options.createTransportImpl);

  try {
    const info = await transporter.sendMail({
      from: config.fromAddress,
      to: toEmail,
      subject: safeSubject,
      text: options.text,
      html: options.html,
    });
    const messageId = sanitizeHeaderText(String(info?.messageId || ''), 120) || 'sent';
    logger.info(
      `[EMAIL] Sent ${options.emailType} | to=${maskEmail(toEmail)} | messageId=${messageId} | smtp=${config.host}:${config.port}`
    );
    return { provider: 'smtp', messageId };
  } catch (err) {
    const safeError = formatSmtpErrorMessage(err);
    logger.error(
      `[EMAIL] Failed ${options.emailType} | to=${maskEmail(toEmail)} | smtp=${config.host}:${config.port} | ${getSafeErrorMeta(err)} | ${safeError}`
    );
    throw new Error(safeError);
  }
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function wrapStoreEmailLayout(subtitle: string, bodyHtml: string): string {
  const safeSubtitle = escapeHtml(subtitle);
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f5f7fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background:#09265f;padding:20px 24px;">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:#fca5a5;">${DEFAULT_STORE_NAME}</div>
        <div style="margin-top:4px;font-size:18px;font-weight:800;color:#ffffff;">${safeSubtitle}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px 24px;">
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:11px;line-height:1.5;color:#64748b;">
        ${DEFAULT_STORE_NAME} · Lalakamagam, Odisha · ${DEFAULT_ADMIN_EMAIL}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOtpEmailContent(
  otp: string,
  username: string = FIXED_ADMIN_USERNAME,
  expiresInMinutes: number = 10
): { subject: string; text: string; html: string } {
  const safeOtp = String(otp).replace(/[^0-9]/g, '');
  const safeUser = escapeHtml(username);
  const subject = `Your Admin OTP Code: ${safeOtp} — ${DEFAULT_STORE_NAME}`;
  const text = [
    `${DEFAULT_STORE_NAME} — Admin Password Reset`,
    '',
    `Your 6-digit OTP to change or reset the password for "${sanitizeHeaderText(username, 60)}" is:`,
    '',
    `    ${safeOtp}`,
    '',
    `This code expires in ${expiresInMinutes} minutes and can only be used once.`,
    'If you did not request this code, please ignore this email — your password has not been changed.',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#334155;">
      Use this one-time verification code to change or reset the password for <strong>${safeUser}</strong>:
    </p>
    <div style="margin:20px 0;padding:16px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;text-align:center;">
      <span style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:32px;font-weight:800;letter-spacing:0.28em;color:#082b70;">${safeOtp}</span>
    </div>
    <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#475569;">
      This code expires in <strong>${expiresInMinutes} minutes</strong> and can only be used once.
    </p>
    <p style="margin:16px 0 0;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#64748b;">
      If you did not request this password reset, you can safely ignore this email. Your account remains secure.
    </p>`;

  return {
    subject,
    text,
    html: wrapStoreEmailLayout('Admin Password Verification', bodyHtml),
  };
}

export function validateOrderEmailPayload(raw: unknown): ValidatedOrderEmailPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid order payload.');
  }
  const input = raw as Record<string, unknown>;
  const orderId = sanitizeHeaderText(String(input.orderId || ''), 64);
  if (!orderId || !/^[A-Za-z0-9._-]+$/.test(orderId)) {
    throw new Error('A valid orderId is required (letters, numbers, dash, underscore).');
  }

  const customerName = sanitizeHeaderText(String(input.customerName || ''), 120);
  if (!customerName) {
    throw new Error('Customer name is required.');
  }

  const customerEmail = String(input.customerEmail || '').trim();
  if (!isValidEmail(customerEmail)) {
    throw new Error('A valid customerEmail is required.');
  }

  const rawItems = input.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 50) {
    throw new Error('Order must include between 1 and 50 items.');
  }

  const items: OrderEmailItem[] = rawItems.map((entry) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error('Each order item must be an object.');
    }
    const item = entry as Record<string, unknown>;
    const name = sanitizeHeaderText(String(item.name || ''), 140);
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    if (!name) {
      throw new Error('Each order item must include a valid name.');
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      throw new Error('Each order item must have an integer quantity between 1 and 1000.');
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1_000_000) {
      throw new Error('Each order item must have a valid non-negative unitPrice.');
    }
    const roundedPrice = Math.round(unitPrice * 100) / 100;
    const lineTotal = Math.round(roundedPrice * quantity * 100) / 100;
    return { name, quantity, unitPrice: roundedPrice, lineTotal };
  });

  // Always compute order total on the server rather than trusting a client total
  const totalAmount =
    Math.round(items.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;

  return {
    orderId,
    customerName,
    customerEmail,
    customerPhone: sanitizeHeaderText(String(input.customerPhone || ''), 32),
    deliveryAddress: sanitizeHeaderText(String(input.deliveryAddress || ''), 320),
    paymentMethod: sanitizeHeaderText(String(input.paymentMethod || 'Not specified'), 60),
    paymentStatus: sanitizeHeaderText(String(input.paymentStatus || 'Confirmed'), 40),
    notes: sanitizeHeaderText(String(input.notes || ''), 300),
    items,
    totalAmount,
    createdAt: new Date().toISOString(),
  };
}

function buildOrderItemsHtml(items: OrderEmailItem[], totalAmount: number): string {
  const rows = items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#1e293b;">${escapeHtml(item.name)}</td>
        <td style="padding:8px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#475569;text-align:center;">${item.quantity}</td>
        <td style="padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;font-weight:600;text-align:right;">${escapeHtml(formatInr(item.lineTotal))}</td>
      </tr>`
    )
    .join('');

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;border-collapse:collapse;">
      <thead>
        <tr>
          <th style="padding:6px 0;border-bottom:2px solid #e2e8f0;font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;text-align:left;">Item</th>
          <th style="padding:6px 8px;border-bottom:2px solid #e2e8f0;font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;text-align:center;">Qty</th>
          <th style="padding:6px 0;border-bottom:2px solid #e2e8f0;font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2" style="padding:12px 0 0;font-size:14px;font-weight:800;color:#082b70;">Total</td>
          <td style="padding:12px 0 0;font-size:15px;font-weight:800;color:#082b70;text-align:right;">${escapeHtml(formatInr(totalAmount))}</td>
        </tr>
      </tfoot>
    </table>`;
}

function buildOrderItemsText(items: OrderEmailItem[], totalAmount: number): string {
  const lines = items.map(
    (item) => `- ${item.name} × ${item.quantity} = ${formatInr(item.lineTotal)}`
  );
  lines.push(`Total: ${formatInr(totalAmount)}`);
  return lines.join('\n');
}

export function buildCustomerOrderConfirmationEmail(
  order: ValidatedOrderEmailPayload
): { subject: string; text: string; html: string } {
  const subject = `Order Confirmed (#${order.orderId}) — ${DEFAULT_STORE_NAME}`;
  const text = [
    `Thank you for your order, ${order.customerName}!`,
    '',
    `Order ID: #${order.orderId}`,
    `Payment Method: ${order.paymentMethod}`,
    `Payment Status: ${order.paymentStatus}`,
    order.deliveryAddress ? `Delivery Address: ${order.deliveryAddress}` : '',
    '',
    'Order Summary:',
    buildOrderItemsText(order.items, order.totalAmount),
    order.notes ? `\nNotes: ${order.notes}` : '',
    '',
    `If you have any questions, reply to this email or contact ${DEFAULT_ADMIN_EMAIL}.`,
    `— ${DEFAULT_STORE_NAME}`,
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#334155;">
      Hi <strong>${escapeHtml(order.customerName)}</strong>, thank you for ordering from <strong>${DEFAULT_STORE_NAME}</strong>! Your order has been received and confirmed.
    </p>
    <div style="margin:14px 0;padding:12px 14px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;font-size:13px;line-height:1.6;">
      <div><strong>Order ID:</strong> #${escapeHtml(order.orderId)}</div>
      <div><strong>Payment:</strong> ${escapeHtml(order.paymentMethod)} (${escapeHtml(order.paymentStatus)})</div>
      ${order.deliveryAddress ? `<div><strong>Address:</strong> ${escapeHtml(order.deliveryAddress)}</div>` : ''}
      ${order.notes ? `<div><strong>Notes:</strong> ${escapeHtml(order.notes)}</div>` : ''}
    </div>
    ${buildOrderItemsHtml(order.items, order.totalAmount)}
    <p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#64748b;">
      Need help with your order? Simply reply to this email or reach us at ${DEFAULT_ADMIN_EMAIL}.
    </p>`;

  return {
    subject,
    text,
    html: wrapStoreEmailLayout('Order Confirmation', bodyHtml),
  };
}

export function buildAdminOrderNotificationEmail(
  order: ValidatedOrderEmailPayload
): { subject: string; text: string; html: string } {
  const subject = `New Order #${order.orderId} (${formatInr(order.totalAmount)}) — ${DEFAULT_STORE_NAME}`;
  const text = [
    `New order received on ${DEFAULT_STORE_NAME}`,
    '',
    `Order ID: #${order.orderId}`,
    `Customer: ${order.customerName}`,
    `Email: ${order.customerEmail}`,
    order.customerPhone ? `Phone: ${order.customerPhone}` : '',
    order.deliveryAddress ? `Address: ${order.deliveryAddress}` : '',
    `Payment: ${order.paymentMethod} (${order.paymentStatus})`,
    '',
    'Items:',
    buildOrderItemsText(order.items, order.totalAmount),
    order.notes ? `\nNotes: ${order.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#334155;">
      A new order has been placed and requires your attention.
    </p>
    <div style="margin:14px 0;padding:12px 14px;border:1px solid #fecaca;border-radius:12px;background:#fef2f2;font-size:13px;line-height:1.6;color:#7f1d1d;">
      <div><strong>Order ID:</strong> #${escapeHtml(order.orderId)}</div>
      <div><strong>Customer:</strong> ${escapeHtml(order.customerName)}</div>
      <div><strong>Email:</strong> ${escapeHtml(order.customerEmail)}</div>
      ${order.customerPhone ? `<div><strong>Phone:</strong> ${escapeHtml(order.customerPhone)}</div>` : ''}
      ${order.deliveryAddress ? `<div><strong>Address:</strong> ${escapeHtml(order.deliveryAddress)}</div>` : ''}
      <div><strong>Payment:</strong> ${escapeHtml(order.paymentMethod)} (${escapeHtml(order.paymentStatus)})</div>
      ${order.notes ? `<div><strong>Notes:</strong> ${escapeHtml(order.notes)}</div>` : ''}
    </div>
    ${buildOrderItemsHtml(order.items, order.totalAmount)}`;

  return {
    subject,
    text,
    html: wrapStoreEmailLayout('New Order Notification', bodyHtml),
  };
}

export async function sendRealOtpEmail(options: {
  toEmail: string;
  otp: string;
  env?: Record<string, string | undefined>;
  createTransportImpl?: typeof nodemailer.createTransport;
  logger?: EmailLogger;
}): Promise<EmailDeliveryResult> {
  const emailContent = buildOtpEmailContent(options.otp, FIXED_ADMIN_USERNAME, 10);
  return sendEmailMessage({
    to: options.toEmail,
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html,
    emailType: 'otp',
    env: options.env,
    createTransportImpl: options.createTransportImpl,
    logger: options.logger,
  });
}

export async function sendCustomerOrderConfirmationEmail(options: {
  order: ValidatedOrderEmailPayload;
  env?: Record<string, string | undefined>;
  createTransportImpl?: typeof nodemailer.createTransport;
  logger?: EmailLogger;
}): Promise<EmailDeliveryResult> {
  const content = buildCustomerOrderConfirmationEmail(options.order);
  return sendEmailMessage({
    to: options.order.customerEmail,
    subject: content.subject,
    text: content.text,
    html: content.html,
    emailType: 'order_confirmation',
    env: options.env,
    createTransportImpl: options.createTransportImpl,
    logger: options.logger,
  });
}

export async function sendAdminOrderNotificationEmail(options: {
  order: ValidatedOrderEmailPayload;
  env?: Record<string, string | undefined>;
  createTransportImpl?: typeof nodemailer.createTransport;
  logger?: EmailLogger;
}): Promise<EmailDeliveryResult> {
  const env = options.env || process.env;
  const adminEmail = getAdminRecipientEmail(env);
  const content = buildAdminOrderNotificationEmail(options.order);
  return sendEmailMessage({
    to: adminEmail,
    subject: content.subject,
    text: content.text,
    html: content.html,
    emailType: 'admin_order_notification',
    env,
    createTransportImpl: options.createTransportImpl,
    logger: options.logger,
  });
}

export async function sendOrderEmails(options: {
  order: ValidatedOrderEmailPayload;
  env?: Record<string, string | undefined>;
  createTransportImpl?: typeof nodemailer.createTransport;
  logger?: EmailLogger;
}): Promise<{
  customerEmailSent: boolean;
  adminEmailSent: boolean;
  customerError?: string;
  adminError?: string;
}> {
  const [customerRes, adminRes] = await Promise.allSettled([
    sendCustomerOrderConfirmationEmail(options),
    sendAdminOrderNotificationEmail(options),
  ]);

  return {
    customerEmailSent: customerRes.status === 'fulfilled',
    adminEmailSent: adminRes.status === 'fulfilled',
    customerError:
      customerRes.status === 'rejected'
        ? customerRes.reason instanceof Error
          ? customerRes.reason.message
          : 'Failed to send customer order confirmation.'
        : undefined,
    adminError:
      adminRes.status === 'rejected'
        ? adminRes.reason instanceof Error
          ? adminRes.reason.message
          : 'Failed to send admin order notification.'
        : undefined,
  };
}

export async function sendSmtpTestEmail(options?: {
  toEmail?: string;
  env?: Record<string, string | undefined>;
  createTransportImpl?: typeof nodemailer.createTransport;
  logger?: EmailLogger;
}): Promise<EmailDeliveryResult & { toMasked: string }> {
  const env = options?.env || process.env;
  const target =
    options?.toEmail && isValidEmail(options.toEmail)
      ? options.toEmail.trim()
      : getAdminRecipientEmail(env);

  const cfg = getSmtpConfig(env);
  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#334155;">
      Your Gmail SMTP integration for <strong>${DEFAULT_STORE_NAME}</strong> is working correctly.
    </p>
    <div style="margin:14px 0;padding:12px 14px;border:1px solid #bbf7d0;border-radius:12px;background:#f0fdf4;font-size:13px;line-height:1.6;color:#166534;">
      <div><strong>SMTP Host:</strong> ${escapeHtml(cfg.host)}</div>
      <div><strong>Port:</strong> ${cfg.port} (Secure: ${cfg.secure ? 'true' : 'false'})</div>
      <div><strong>Sender:</strong> ${escapeHtml(cfg.fromAddress)}</div>
    </div>`;

  const result = await sendEmailMessage({
    to: target,
    subject: `Gmail SMTP Test — ${DEFAULT_STORE_NAME}`,
    text: `Your Gmail SMTP integration for ${DEFAULT_STORE_NAME} is working correctly (${cfg.host}:${cfg.port}, secure=${cfg.secure}).`,
    html: wrapStoreEmailLayout('SMTP Connection Test', bodyHtml),
    emailType: 'smtp_test',
    env,
    createTransportImpl: options?.createTransportImpl,
    logger: options?.logger,
  });

  return {
    ...result,
    toMasked: maskEmail(target),
  };
}
