import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ADMIN_EMAIL,
  FIXED_ADMIN_USERNAME,
  isValidEmail,
} from './emailService.ts';

export {
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_SMTP_HOST,
  DEFAULT_SMTP_PORT,
  DEFAULT_SMTP_SECURE,
  DEFAULT_STORE_NAME,
  FIXED_ADMIN_USERNAME,
  buildAdminOrderNotificationEmail,
  buildCustomerOrderConfirmationEmail,
  buildOtpEmailContent,
  createSmtpTransporter,
  escapeHtml,
  formatSmtpErrorMessage,
  getAdminRecipientEmail,
  getEmailProviderConfig,
  getSmtpConfig,
  isValidEmail,
  maskEmail,
  sanitizeHeaderText,
  sendAdminOrderNotificationEmail,
  sendCustomerOrderConfirmationEmail,
  sendEmailMessage,
  sendOrderEmails,
  sendRealOtpEmail,
  sendSmtpTestEmail,
  validateOrderEmailPayload,
  verifySmtpConnection,
  type EmailDeliveryResult,
  type EmailLogger,
  type EmailProvider,
  type OrderEmailItem,
  type SmtpConfig,
  type ValidatedOrderEmailPayload,
} from './emailService.ts';

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_MS = 60 * 1000; // 60 seconds
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface OtpRecord {
  salt: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  used: boolean;
  createdAt: number;
}

export interface PersistedAuthData {
  username: typeof FIXED_ADMIN_USERNAME;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  updatedAt: string;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashOtp(otp: string, salt: string): string {
  return sha256Hex(`${otp}:${salt}`);
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  if (ab.length === 0 || ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function safeEqualString(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function createOtpAuthStore(options?: {
  dataFilePath?: string;
  now?: () => number;
}) {
  const dataFilePath = options?.dataFilePath
    ? path.resolve(options.dataFilePath)
    : path.resolve(process.cwd(), '.data', 'admin-auth.json');
  const now = options?.now || (() => Date.now());

  let activeOtp: OtpRecord | null = null;
  let persistedAuth: PersistedAuthData | null = null;
  const sessions = new Map<string, { username: string; expiresAt: number }>();
  const loginAttempts = new Map<string, { attempts: number; lockedUntil: number | null }>();

  // Load saved scrypt password hash if present (never plaintext)
  try {
    if (fs.existsSync(dataFilePath)) {
      const raw = JSON.parse(fs.readFileSync(dataFilePath, 'utf8')) as Partial<PersistedAuthData>;
      if (
        raw.username === FIXED_ADMIN_USERNAME &&
        typeof raw.passwordSalt === 'string' &&
        typeof raw.passwordHash === 'string'
      ) {
        persistedAuth = {
          username: FIXED_ADMIN_USERNAME,
          email:
            typeof raw.email === 'string' && isValidEmail(raw.email)
              ? raw.email
              : DEFAULT_ADMIN_EMAIL,
          passwordSalt: raw.passwordSalt,
          passwordHash: raw.passwordHash,
          updatedAt:
            typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date(now()).toISOString(),
        };
      }
    }
  } catch {
    persistedAuth = null;
  }

  function persistAuth(record: PersistedAuthData): void {
    persistedAuth = record;
    try {
      fs.mkdirSync(path.dirname(dataFilePath), { recursive: true });
      fs.writeFileSync(dataFilePath, JSON.stringify(record, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
    } catch {
      // Keep in-memory state active even on read-only filesystems
    }
  }

  function getSavedEmail(): string | null {
    return persistedAuth?.email || null;
  }

  function hasServerPassword(env: Record<string, string | undefined> = process.env): boolean {
    return Boolean(persistedAuth || (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.length > 0));
  }

  function getCooldownSeconds(): number {
    if (!activeOtp) return 0;
    const elapsed = now() - activeOtp.createdAt;
    if (elapsed >= OTP_RESEND_COOLDOWN_MS) return 0;
    return Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
  }

  function issueOtp(): { otp: string; expiresInMinutes: number; cooldownSeconds: number } {
    const waitSeconds = getCooldownSeconds();
    if (waitSeconds > 0) {
      const err = new Error(`Please wait ${waitSeconds}s before requesting another OTP.`) as Error & {
        statusCode?: number;
      };
      err.statusCode = 429;
      throw err;
    }
    const otp = generateSixDigitOtp();
    const salt = crypto.randomBytes(16).toString('hex');
    const createdAt = now();
    activeOtp = {
      salt,
      otpHash: hashOtp(otp, salt),
      expiresAt: createdAt + OTP_TTL_MS,
      attempts: 0,
      used: false,
      createdAt,
    };
    return { otp, expiresInMinutes: 10, cooldownSeconds: 60 };
  }

  function rollbackOtp(): void {
    activeOtp = null;
  }

  function verifyOtpAndResetPassword(input: {
    username: string;
    otp: string;
    newPassword: string;
    email: string;
  }): { message: string } {
    const cleanUser = String(input.username || '').trim();
    const cleanOtp = String(input.otp || '').trim();
    const newPassword = String(input.newPassword || '');

    if (cleanUser !== FIXED_ADMIN_USERNAME) {
      throw Object.assign(
        new Error(`Only the single admin username "${FIXED_ADMIN_USERNAME}" is allowed`),
        { statusCode: 400 }
      );
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      throw Object.assign(new Error('Enter the valid 6-digit OTP code from your email'), {
        statusCode: 400,
      });
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw Object.assign(new Error('New password must be at least 8 characters'), {
        statusCode: 400,
      });
    }

    if (!activeOtp || activeOtp.used || now() > activeOtp.expiresAt) {
      throw Object.assign(new Error('OTP has expired or is invalid. Request a new OTP.'), {
        statusCode: 400,
      });
    }

    if (activeOtp.attempts >= OTP_MAX_ATTEMPTS) {
      activeOtp.used = true;
      throw Object.assign(new Error('Too many invalid attempts. Request a new OTP.'), {
        statusCode: 429,
      });
    }

    const candidateHash = hashOtp(cleanOtp, activeOtp.salt);
    if (!safeEqualHex(candidateHash, activeOtp.otpHash)) {
      activeOtp.attempts += 1;
      if (activeOtp.attempts >= OTP_MAX_ATTEMPTS) {
        activeOtp.used = true;
        throw Object.assign(new Error('Too many invalid attempts. Request a new OTP.'), {
          statusCode: 429,
        });
      }
      throw Object.assign(
        new Error(
          `Invalid OTP code. ${OTP_MAX_ATTEMPTS - activeOtp.attempts} attempt(s) left.`
        ),
        { statusCode: 400 }
      );
    }

    // Consume OTP and revoke all existing sessions
    activeOtp.used = true;
    sessions.clear();

    const passwordSalt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPasswordScrypt(newPassword, passwordSalt);
    persistAuth({
      username: FIXED_ADMIN_USERNAME,
      email: isValidEmail(input.email) ? input.email.trim() : DEFAULT_ADMIN_EMAIL,
      passwordSalt,
      passwordHash,
      updatedAt: new Date(now()).toISOString(),
    });

    return {
      message: 'Password updated successfully. Please sign in with your new password.',
    };
  }

  function verifyLogin(
    clientIp: string,
    username: string,
    password: string,
    env: Record<string, string | undefined> = process.env
  ): { ok: boolean; configured: boolean; token?: string; error?: string; statusCode?: number } {
    const key = clientIp.slice(0, 80) || 'default';
    const record = loginAttempts.get(key);
    if (record?.lockedUntil && record.lockedUntil > now()) {
      const waitSeconds = Math.max(1, Math.ceil((record.lockedUntil - now()) / 1000));
      return {
        ok: false,
        configured: hasServerPassword(env),
        statusCode: 429,
        error: `Too many failed sign-in attempts. Please wait ${waitSeconds} second(s) and try again.`,
      };
    }

    if (!hasServerPassword(env)) {
      return { ok: false, configured: false };
    }

    const cleanUser = String(username || '').trim();
    let valid = false;
    if (cleanUser === FIXED_ADMIN_USERNAME && password) {
      if (persistedAuth) {
        const candidateHash = hashPasswordScrypt(password, persistedAuth.passwordSalt);
        valid = safeEqualHex(candidateHash, persistedAuth.passwordHash);
      } else if (env.ADMIN_PASSWORD) {
        valid = safeEqualString(password, env.ADMIN_PASSWORD);
      }
    }

    if (!valid) {
      const baseAttempts =
        record?.lockedUntil && record.lockedUntil <= now() ? 0 : record?.attempts || 0;
      const nextAttempts = baseAttempts + 1;
      const lockedUntil =
        nextAttempts >= LOGIN_MAX_ATTEMPTS ? now() + LOGIN_LOCKOUT_MS : null;
      loginAttempts.set(key, { attempts: nextAttempts, lockedUntil });
      if (lockedUntil) {
        return {
          ok: false,
          configured: true,
          statusCode: 429,
          error: 'Too many failed sign-in attempts. Admin sign-in is locked for 60 seconds.',
        };
      }
      return {
        ok: false,
        configured: true,
        statusCode: 401,
        error: 'Invalid username or password',
      };
    }

    loginAttempts.delete(key);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(sha256Hex(token), {
      username: FIXED_ADMIN_USERNAME,
      expiresAt: now() + SESSION_TTL_MS,
    });
    return { ok: true, configured: true, token };
  }

  function revokeSession(token?: string | null): void {
    if (!token) return;
    sessions.delete(sha256Hex(token));
  }

  function isValidSession(token?: string | null): boolean {
    if (!token) return false;
    const key = sha256Hex(token);
    const session = sessions.get(key);
    if (!session) return false;
    if (session.expiresAt <= now()) {
      sessions.delete(key);
      return false;
    }
    return true;
  }

  return {
    getSavedEmail,
    hasServerPassword,
    getCooldownSeconds,
    issueOtp,
    rollbackOtp,
    verifyOtpAndResetPassword,
    verifyLogin,
    revokeSession,
    isValidSession,
  };
}
