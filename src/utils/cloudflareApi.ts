import type { StationeryProduct } from '../data/storeData';
import type {
  AdminProfile,
  DraftOperation,
  ProductDraft,
  ProductPayload,
  StationeryStoreState,
} from './stationeryStore';
import { optimizeImageFileToDataUrl } from './imageProcessing';

let inMemoryAuthToken: string | null = null;

export interface BackendStatus {
  mode: 'cloudflare' | 'local';
  imagesEnabled: boolean;
}

export interface AdminSessionStatus {
  authenticated: boolean;
  username: string | null;
  fixedUsername?: string;
  needsSetup: boolean;
  maskedEmail?: string;
  emailConfigured?: boolean;
}

export interface OtpServiceStatus {
  emailConfigured: boolean;
  provider: 'smtp' | 'none';
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  maskedEmail: string;
  serverPasswordConfigured: boolean;
}

export async function fetchOtpServiceStatus(): Promise<OtpServiceStatus> {
  const res = await fetch('/api/otp/status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  return parseJsonOrThrow<OtpServiceStatus>(res);
}

export async function requestRealEmailOtp(): Promise<{
  ok: boolean;
  provider: string;
  maskedEmail: string;
  expiresInMinutes: number;
  cooldownSeconds: number;
}> {
  const res = await fetch('/api/otp/request', {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  return parseJsonOrThrow(res);
}

export async function verifyRealEmailOtpAndReset(
  username: string,
  otp: string,
  newPassword: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/otp/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, otp, newPassword }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; message: string }>(res);
  setApiAuthToken(null);
  return data;
}

export async function verifyServerLogin(
  username: string,
  password: string
): Promise<{ ok: boolean; configured: boolean; username?: string; token?: string; error?: string }> {
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { ok: false, configured: false };
  }
  const data = (await res.json()) as {
    ok?: boolean;
    configured?: boolean;
    username?: string;
    token?: string;
    error?: string;
  };
  if (data.ok && data.token) {
    setApiAuthToken(data.token);
  }
  return {
    ok: Boolean(data.ok),
    configured: Boolean(data.configured),
    username: data.username,
    token: data.token,
    error: data.error,
  };
}

export async function logoutServerSession(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: buildHeaders(),
    });
  } catch {
    // Ignore transient network error during sign out
  } finally {
    setApiAuthToken(null);
  }
}

function buildHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Unexpected server response');
  }
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export function setApiAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkCloudflareBackend(): Promise<BackendStatus> {
  if (import.meta.env.DEV) {
    return { mode: 'local', imagesEnabled: true };
  }
  try {
    const res = await fetchWithTimeout(
      '/api/health',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      },
      6000
    );
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { mode: 'local', imagesEnabled: true };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      mode?: string;
      images?: boolean;
    };
    if (data.mode === 'cloudflare') {
      return { mode: 'cloudflare', imagesEnabled: Boolean(data.images) };
    }
    return { mode: 'local', imagesEnabled: true };
  } catch {
    return { mode: 'local', imagesEnabled: true };
  }
}

export async function fetchPublicProducts(): Promise<StationeryProduct[]> {
  const res = await fetchWithTimeout(
    '/api/products',
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'default',
    },
    10000
  );
  const data = await parseJsonOrThrow<{ products: StationeryProduct[] }>(res);
  return Array.isArray(data.products) ? data.products : [];
}

export async function fetchAdminSession(): Promise<AdminSessionStatus> {
  const res = await fetch('/api/admin/me', {
    method: 'GET',
    credentials: 'same-origin',
    headers: buildHeaders({ Accept: 'application/json' }),
    cache: 'no-store',
  });
  return parseJsonOrThrow<AdminSessionStatus>(res);
}

export async function setupAdminAccount(
  username: string,
  password: string,
  email?: string
): Promise<{ username: string }> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ username, password, email }),
  });
  const data = await parseJsonOrThrow<{ username: string; token?: string }>(res);
  if (data.token) {
    setApiAuthToken(data.token);
  }
  return { username: data.username };
}

export async function requestPasswordOtpRemote(): Promise<{
  ok: boolean;
  maskedEmail: string;
  expiresInMinutes: number;
  cooldownSeconds: number;
}> {
  const res = await fetch('/api/admin/otp/request', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders({ Accept: 'application/json' }),
  });
  return parseJsonOrThrow(res);
}

export async function changePasswordWithOtpRemote(
  username: string,
  otp: string,
  newPassword: string
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/admin/password/change', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ username, otp, newPassword }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; message: string }>(res);
  setApiAuthToken(null);
  return data;
}

export async function loginAdminAccount(
  username: string,
  password: string
): Promise<{ username: string }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ username, password }),
  });
  const data = await parseJsonOrThrow<{ username: string; token?: string }>(res);
  if (data.token) {
    setApiAuthToken(data.token);
  }
  return { username: data.username };
}

export async function logoutAdminAccount(): Promise<void> {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(),
    });
  } finally {
    setApiAuthToken(null);
  }
}

export async function fetchAdminStateRemote(): Promise<StationeryStoreState> {
  const res = await fetch('/api/admin/state', {
    method: 'GET',
    credentials: 'same-origin',
    headers: buildHeaders({ Accept: 'application/json' }),
    cache: 'no-store',
  });
  return parseJsonOrThrow<StationeryStoreState>(res);
}

export async function fetchAdminProfileRemote(): Promise<AdminProfile> {
  const res = await fetch('/api/admin/profile', {
    method: 'GET',
    credentials: 'same-origin',
    headers: buildHeaders({ Accept: 'application/json' }),
    cache: 'no-store',
  });
  const data = await parseJsonOrThrow<{ profile: AdminProfile }>(res);
  return data.profile;
}

export async function updateAdminProfileRemote(
  profile: Partial<AdminProfile>
): Promise<AdminProfile> {
  const res = await fetch('/api/admin/profile', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(profile),
  });
  const data = await parseJsonOrThrow<{ profile: AdminProfile }>(res);
  return data.profile;
}

export async function createDraftRemote(input: {
  operation: DraftOperation;
  product_id?: string | null;
  product?: Partial<ProductPayload>;
}): Promise<{ draft: ProductDraft; state: StationeryStoreState }> {
  const res = await fetch('/api/admin/drafts', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<{ draft: ProductDraft; state: StationeryStoreState }>(res);
}

export async function updateDraftRemote(
  draftId: string,
  input: { product: Partial<ProductPayload> }
): Promise<{ draft: ProductDraft; state: StationeryStoreState }> {
  const res = await fetch(`/api/admin/drafts/${encodeURIComponent(draftId)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<{ draft: ProductDraft; state: StationeryStoreState }>(res);
}

export async function publishDraftRemote(
  draftId: string
): Promise<{ state: StationeryStoreState; product: StationeryProduct | null }> {
  const res = await fetch(
    `/api/admin/drafts/${encodeURIComponent(draftId)}/publish`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(),
    }
  );
  return parseJsonOrThrow<{
    state: StationeryStoreState;
    product: StationeryProduct | null;
  }>(res);
}

export async function cancelDraftRemote(
  draftId: string
): Promise<{ state: StationeryStoreState }> {
  const res = await fetch(
    `/api/admin/drafts/${encodeURIComponent(draftId)}/cancel`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(),
    }
  );
  return parseJsonOrThrow<{ state: StationeryStoreState }>(res);
}

async function compressImageForUpload(file: File): Promise<File> {
  if (typeof document === 'undefined' || file.size <= 800 * 1024) {
    return file;
  }
  const dataUrl = await optimizeImageFileToDataUrl(file, 960, 0.8);
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'product-image';
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  return new File([blob], `${baseName}.${ext}`, { type: blob.type || 'image/jpeg' });
}

export async function uploadProductImageRemote(file: File): Promise<string> {
  const readyFile = await compressImageForUpload(file);
  const formData = new FormData();
  formData.append('image', readyFile);
  const res = await fetch('/api/admin/images', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders(),
    body: formData,
  });
  const data = await parseJsonOrThrow<{ image_url: string }>(res);
  return data.image_url;
}
