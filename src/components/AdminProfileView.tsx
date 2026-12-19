import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { STORE_INFO } from '../data/storeData';
import {
  getAdminInitials,
  validateImageFile,
  type AdminProfile,
} from '../utils/stationeryStore';
import { optimizeImageFileToDataUrl } from '../utils/imageProcessing';
import { uploadProductImageRemote } from '../utils/cloudflareApi';
import { ImageEditorModal } from './ImageEditorModal';

interface AdminProfileViewProps {
  profile: AdminProfile;
  backendMode: 'cloudflare' | 'local';
  imagesEnabled: boolean;
  sessionStartedAt: string;
  stats: {
    publishedCount: number;
    pendingDraftCount: number;
    activeOfferCount: number;
    outOfStockCount: number;
  };
  onSaveProfile: (next: Partial<AdminProfile>) => Promise<void>;
  onOpenChangePassword: () => void;
  onLogout: () => void;
  onNavigateTab: (tab: 'products' | 'drafts') => void;
}

export const AdminProfileView: React.FC<AdminProfileViewProps> = ({
  profile,
  backendMode,
  imagesEnabled,
  sessionStartedAt,
  stats,
  onSaveProfile,
  onOpenChangePassword,
  onLogout,
  onNavigateTab,
}) => {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [roleTitle, setRoleTitle] = useState(profile.role_title);
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(profile.updated_at);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [editingAvatar, setEditingAvatar] = useState(false);

  useEffect(() => {
    setDisplayName(profile.display_name);
    setRoleTitle(profile.role_title);
    setEmail(profile.email);
    setPhone(profile.phone);
    setBio(profile.bio);
    setAvatarUrl(profile.avatar_url);
    setSavedAt(profile.updated_at);
  }, [profile]);

  const isDirty =
    displayName !== profile.display_name ||
    roleTitle !== profile.role_title ||
    email !== profile.email ||
    phone !== profile.phone ||
    bio !== profile.bio ||
    avatarUrl !== profile.avatar_url;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (backendMode === 'cloudflare' && !imagesEnabled) {
      setError('Profile photo uploads require an R2 bucket binding (IMAGES) in Cloudflare.');
      return;
    }
    setUploadingPhoto(true);
    try {
      validateImageFile(file);
      const nextUrl =
        backendMode === 'cloudflare'
          ? await uploadProductImageRemote(file)
          : await optimizeImageFileToDataUrl(file);
      setAvatarUrl(nextUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process profile photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleApplyEditedAvatar = async ({
    dataUrl,
    file,
  }: {
    dataUrl: string;
    file: File;
  }) => {
    let nextUrl = dataUrl;
    if (backendMode === 'cloudflare') {
      if (!imagesEnabled) {
        throw new Error(
          'Profile photo uploads require an R2 bucket binding (IMAGES) in Cloudflare.'
        );
      }
      nextUrl = await uploadProductImageRemote(file);
    }
    setAvatarUrl(nextUrl);
    setEditingAvatar(false);
  };

  const handleReset = () => {
    setDisplayName(profile.display_name);
    setRoleTitle(profile.role_title);
    setEmail(profile.email);
    setPhone(profile.phone);
    setBio(profile.bio);
    setAvatarUrl(profile.avatar_url);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSaveProfile({
        display_name: displayName,
        role_title: roleTitle,
        email,
        phone,
        bio,
        avatar_url: avatarUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  const formattedSavedAt = savedAt
    ? new Date(savedAt).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : null;

  const formattedSessionStart = new Date(sessionStartedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const initials = getAdminInitials(displayName || profile.display_name);

  return (
    <section id="admin-profile" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
      <div>
        <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
          Account &amp; identity
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#082b70] sm:text-3xl">
          Admin profile
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">
          Manage your administrator identity, contact details, and account security for{' '}
          {STORE_INFO.name}.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Profile identity & editable details */}
        <form
          onSubmit={handleSubmit}
          className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-2"
        >
          {/* Identity banner */}
          <div className="flex flex-col gap-4 border-b border-slate-200 bg-slate-50/70 p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-[#082b70] text-white shadow-sm ring-1 ring-slate-200">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName || 'Admin avatar'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <div className="grid h-full w-full place-items-center font-display text-2xl font-extrabold tracking-wide">
                  {initials}
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h2 className="truncate font-display text-lg font-extrabold text-[#082b70]">
                  {displayName.trim() || 'Store Admin'}
                </h2>
                <span className="text-xs font-semibold text-[#d9232e]">
                  {roleTitle.trim() || 'Administrator'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Username: <strong className="font-semibold text-slate-900">{profile.username}</strong>{' '}
                · Single account locked
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#1455b8] hover:text-[#082b70]">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadingPhoto ? 'Uploading…' : avatarUrl ? 'Change photo' : 'Upload photo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleAvatarUpload}
                    disabled={uploadingPhoto}
                    className="sr-only"
                  />
                </label>

                {avatarUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditingAvatar(true)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-[#082b70]"
                    >
                      <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Crop</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAvatarUrl(null)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#d34d4d] transition-colors hover:border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Editable fields */}
          <div className="p-5 sm:p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-display-name"
                  className="block text-xs font-bold text-slate-700"
                >
                  Display name *
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  required
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Shyam Kumar"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-role-title"
                  className="block text-xs font-bold text-slate-700"
                >
                  Role / title
                </label>
                <input
                  id="profile-role-title"
                  type="text"
                  maxLength={40}
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="Administrator"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-email"
                  className="block text-xs font-bold text-slate-700"
                >
                  Contact / recovery email *
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="profile-email"
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="store@example.com"
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-phone"
                  className="block text-xs font-bold text-slate-700"
                >
                  Phone number (optional)
                </label>
                <div className="relative mt-1.5">
                  <Phone
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="profile-phone"
                    type="tel"
                    maxLength={24}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98490 00000"
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="profile-username-locked"
                  className="block text-xs font-bold text-slate-700"
                >
                  Login username (locked)
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="profile-username-locked"
                    type="text"
                    readOnly
                    value={profile.username}
                    className="h-10 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium text-slate-600"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Single admin account policy prevents renaming or creating extra admin users.
                </p>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="profile-bio"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Admin notes / bio (optional)
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {bio.length}/240
                  </span>
                </div>
                <textarea
                  id="profile-bio"
                  rows={3}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Short store manager note or shift details…"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-4 text-xs font-semibold text-[#d9232e]">
                {error}
              </p>
            )}

            <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
              <p className="text-[11px] text-slate-500">
                {formattedSavedAt
                  ? `Last updated ${formattedSavedAt}`
                  : 'Default profile active'}
              </p>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                {isDirty && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="min-h-[40px] rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || uploadingPhoto || !isDirty}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#082b70] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1455b8] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{saving ? 'Saving…' : 'Save profile'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* Right: Security & store summary */}
        <div className="flex flex-col gap-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#16835b]" aria-hidden="true" />
              <h2 className="font-display text-sm font-extrabold text-[#082b70]">
                Account &amp; security
              </h2>
            </div>

            <dl className="mt-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                <dt className="text-slate-500">Access policy</dt>
                <dd className="text-right font-semibold text-slate-800">Single admin only</dd>
              </div>
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                <dt className="text-slate-500">Idle auto-lock</dt>
                <dd className="text-right font-semibold text-slate-800">15 minutes</dd>
              </div>
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                <dt className="text-slate-500">Signed in</dt>
                <dd className="text-right font-semibold text-slate-800 tabular-nums">
                  {formattedSessionStart}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-2">
                <dt className="text-slate-500">Storage mode</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {backendMode === 'cloudflare' ? 'Cloudflare D1' : 'Browser preview'}
                </dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={onOpenChangePassword}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#082b70] transition-colors hover:bg-slate-50"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Change password (Email OTP)</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-[#d9232e]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-display text-sm font-extrabold text-[#082b70]">
              Store overview
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('products')}
                className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-left transition-colors hover:border-slate-300"
              >
                <span className="block text-[11px] font-medium text-slate-500">Published</span>
                <strong className="mt-0.5 block font-display text-xl font-extrabold text-[#082b70] tabular-nums">
                  {stats.publishedCount}
                </strong>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('drafts')}
                className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-left transition-colors hover:border-amber-300"
              >
                <span className="block text-[11px] font-medium text-slate-500">Saved drafts</span>
                <strong className="mt-0.5 block font-display text-xl font-extrabold text-[#082b70] tabular-nums">
                  {stats.pendingDraftCount}
                </strong>
              </button>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <span className="block text-[11px] font-medium text-slate-500">Live offers</span>
                <strong className="mt-0.5 block font-display text-xl font-extrabold text-[#cc0c39] tabular-nums">
                  {stats.activeOfferCount}
                </strong>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <span className="block text-[11px] font-medium text-slate-500">Out of stock</span>
                <strong className="mt-0.5 block font-display text-xl font-extrabold text-[#082b70] tabular-nums">
                  {stats.outOfStockCount}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {editingAvatar && avatarUrl && (
        <ImageEditorModal
          imageSrc={avatarUrl}
          imageLabel="profile photo"
          onApply={handleApplyEditedAvatar}
          onCancel={() => setEditingAvatar(false)}
        />
      )}
    </section>
  );
};
