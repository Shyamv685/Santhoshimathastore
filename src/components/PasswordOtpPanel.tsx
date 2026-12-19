import React, { useEffect, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, KeyRound, Mail, X } from 'lucide-react';
import {
  changePasswordWithOtpRemote,
  fetchOtpServiceStatus,
  requestPasswordOtpRemote,
  requestRealEmailOtp,
  verifyRealEmailOtpAndReset,
} from '../utils/cloudflareApi';
import {
  DEFAULT_ADMIN_EMAIL,
  FIXED_ADMIN_USERNAME,
  maskEmail,
} from '../utils/stationeryStore';

interface PasswordOtpPanelProps {
  backendMode: 'cloudflare' | 'local';
  maskedEmail?: string;
  onSuccess: (message: string) => void;
  onCancel: () => void;
  asModal?: boolean;
}

export const PasswordOtpPanel: React.FC<PasswordOtpPanelProps> = ({
  backendMode,
  maskedEmail,
  onSuccess,
  onCancel,
  asModal = false,
}) => {
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [sentEmail, setSentEmail] = useState<string>(
    maskedEmail || maskEmail(DEFAULT_ADMIN_EMAIL)
  );
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(
    backendMode === 'cloudflare' ? true : null
  );
  const [emailSentInfo, setEmailSentInfo] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (backendMode === 'cloudflare') {
      setEmailConfigured(true);
      if (maskedEmail) setSentEmail(maskedEmail);
      return;
    }
    let active = true;
    fetchOtpServiceStatus()
      .then((status) => {
        if (!active) return;
        setEmailConfigured(status.emailConfigured);
        if (status.maskedEmail) {
          setSentEmail(status.maskedEmail);
        }
      })
      .catch(() => {
        if (active) {
          setEmailConfigured(false);
        }
      });
    return () => {
      active = false;
    };
  }, [backendMode, maskedEmail]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleRequestOtp = async () => {
    setError('');
    setEmailSentInfo(null);
    setBusy(true);
    try {
      const res =
        backendMode === 'cloudflare'
          ? await requestPasswordOtpRemote()
          : await requestRealEmailOtp();
      setSentEmail(res.maskedEmail);
      setEmailConfigured(true);
      setEmailSentInfo(
        `A 6-digit OTP has been sent to ${res.maskedEmail}. Check your inbox (and spam folder) — it expires in ${res.expiresInMinutes || 10} minutes.`
      );
      setCooldown(res.cooldownSeconds || 60);
      setStep('verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP email');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match');
      return;
    }
    setBusy(true);
    try {
      const res =
        backendMode === 'cloudflare'
          ? await changePasswordWithOtpRemote(FIXED_ADMIN_USERNAME, otp, newPassword)
          : await verifyRealEmailOtpAndReset(FIXED_ADMIN_USERNAME, otp, newPassword);
      onSuccess(res.message || 'Password updated. Sign in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password');
    } finally {
      setBusy(false);
    }
  };

  const content = (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#eef3ff] text-[#082b70]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#d9232e]">
              Email OTP verification
            </p>
            <h2 className="font-display text-xl font-extrabold text-[#082b70]">
              Change password
            </h2>
          </div>
        </div>
        {asModal && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close change password dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-600 sm:text-sm">
        Account: <strong className="font-bold text-[#082b70]">{FIXED_ADMIN_USERNAME}</strong>{' '}
        (only 1 admin account is permitted). We will send a real 6-digit OTP to{' '}
        <strong className="font-semibold text-slate-800">{sentEmail}</strong>.
      </p>

      {step === 'request' ? (
        <div className="mt-5 space-y-3">
          {emailConfigured === false && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="font-bold">Gmail SMTP secrets not set yet</p>
                <p className="mt-0.5">
                  Set <strong>SMTP_HOST</strong> (<code>smtp.gmail.com</code>),{' '}
                  <strong>SMTP_PORT</strong> (<code>465</code>),{' '}
                  <strong>SMTP_SECURE</strong> (<code>true</code>),{' '}
                  <strong>SMTP_USER</strong>, <strong>SMTP_PASS</strong> (16-character Google App
                  Password), <strong>EMAIL_FROM</strong>, and <strong>ADMIN_EMAIL</strong> in your
                  server environment / Secrets to send real OTP emails.
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={busy || cooldown > 0 || emailConfigured === false}
            onClick={handleRequestOtp}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#082b70] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1455b8] disabled:opacity-60"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Sending OTP…' : 'Send OTP to email'}</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] w-full rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
          >
            Back
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {emailSentInfo && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900">
              {emailSentInfo}
            </div>
          )}

          <div>
            <label
              htmlFor="otp-code"
              className="block text-xs font-bold text-slate-700"
            >
              6-digit Email OTP
            </label>
            <input
              id="otp-code"
              name="otp"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              placeholder="000000"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3.5 font-mono text-sm tracking-[0.25em] text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
            />
          </div>

          <div>
            <label
              htmlFor="new-admin-password"
              className="block text-xs font-bold text-slate-700"
            >
              New password
            </label>
            <div className="relative mt-1">
              <input
                id="new-admin-password"
                name="newPassword"
                type={showNewPassword ? 'text' : 'password'}
                minLength={8}
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-slate-200 pl-3.5 pr-11 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                aria-pressed={showNewPassword}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="confirm-admin-password"
              className="block text-xs font-bold text-slate-700"
            >
              Confirm new password
            </label>
            <div className="relative mt-1">
              <input
                id="confirm-admin-password"
                name="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                minLength={8}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-slate-200 pl-3.5 pr-11 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                aria-pressed={showConfirmPassword}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full rounded-lg bg-[#082b70] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1455b8] disabled:opacity-60"
          >
            {busy ? 'Updating…' : 'Verify OTP & Update Password'}
          </button>

          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={handleRequestOtp}
              className="font-semibold text-[#1455b8] hover:underline disabled:text-slate-400"
            >
              {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="font-semibold text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-3 text-xs font-semibold text-[#d9232e]">
          {error}
        </p>
      )}
    </div>
  );

  if (asModal) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Change admin password with Email OTP"
        className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <div className="my-auto w-full max-w-md">{content}</div>
      </div>
    );
  }

  return content;
};
