import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Crop,
  ExternalLink,
  Eye,
  EyeOff,
  FileEdit,
  FolderKanban,
  ImagePlus,
  LayoutGrid,
  Lock,
  Plus,
  Search,
  Star,
  Trash2,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  AVAILABILITY_OPTIONS,
  PRODUCT_UNITS,
  STORE_INFO,
  type AvailabilityStatus,
  type StationeryProduct,
} from '../data/storeData';
import {
  cancelDraftRemote,
  createDraftRemote,
  fetchAdminProfileRemote,
  fetchAdminSession,
  fetchAdminStateRemote,
  fetchOtpServiceStatus,
  loginAdminAccount,
  logoutAdminAccount,
  logoutServerSession,
  publishDraftRemote,
  setupAdminAccount,
  updateAdminProfileRemote,
  updateDraftRemote,
  uploadProductImageRemote,
  verifyServerLogin,
} from '../utils/cloudflareApi';
import {
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_OFFER_LABEL,
  FIXED_ADMIN_USERNAME,
  MAX_PRODUCT_IMAGES,
  OFFER_LABEL_PRESETS,
  addCategoryToState,
  cancelDraftInState,
  createDraftInState,
  formatINR,
  getAdminInitials,
  getAllStoreCategories,
  getDefaultAdminProfile,
  getInventoryStats,
  getOfferDiscountPercent,
  getOfferTimeRemaining,
  groupProductsByCategory,
  hasOfferExpired,
  hasPendingDraftForProduct,
  isOfferLive,
  loadAdminSession,
  loadLocalAdminProfile,
  maskEmail,
  normalizeProductImages,
  publishDraftInState,
  removeCategoryFromState,
  renameCategoryInState,
  saveAdminSession,
  saveLocalAdminProfile,
  updateDraftInState,
  validateImageFile,
  verifyAdminCredentials,
  type AdminProfile,
  type ProductDraft,
  type StationeryStoreState,
} from '../utils/stationeryStore';
import { optimizeImageFileToDataUrl } from '../utils/imageProcessing';
import { AdminDraftsView } from './AdminDraftsView';
import { AdminProfileView } from './AdminProfileView';
import { ImageEditorModal } from './ImageEditorModal';
import { ManageCategoriesModal } from './ManageCategoriesModal';
import type { AppRoute } from './Navbar';
import { OfferPriceDisplay, useLiveNow } from './OfferPriceDisplay';
import { PasswordOtpPanel } from './PasswordOtpPanel';

interface AdminPageProps {
  storeState: StationeryStoreState;
  backendMode: 'cloudflare' | 'local';
  imagesEnabled: boolean;
  onUpdateStore: (next: StationeryStoreState) => void;
  onNavigate: (route: AppRoute, hash?: string) => void;
}

interface EditorFormState {
  product_id: string;
  name: string;
  category: string;
  description: string;
  price: string;
  unit: string;
  stock_quantity: string;
  availability: AvailabilityStatus;
  image_urls: string[];
  offer_active: boolean;
  offer_price: string;
  offer_label: string;
  offer_ends_at: string; // value for <input type="datetime-local"> or ''
}

const EMPTY_FORM: EditorFormState = {
  product_id: '',
  name: '',
  category: '',
  description: '',
  price: '',
  unit: 'piece',
  stock_quantity: '',
  availability: 'Available',
  image_urls: [],
  offer_active: false,
  offer_price: '',
  offer_label: DEFAULT_OFFER_LABEL,
  offer_ends_at: '',
};

const TIMER_DURATION_PRESETS: { label: string; hours: number }[] = [
  { label: '1 hr', hours: 1 },
  { label: '6 hrs', hours: 6 },
  { label: '12 hrs', hours: 12 },
  { label: '24 hrs', hours: 24 },
  { label: '3 days', hours: 72 },
  { label: '7 days', hours: 168 },
];

function toDateTimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  storeState,
  backendMode,
  imagesEnabled,
  onUpdateStore,
  onNavigate,
}) => {
  const [adminUser, setAdminUser] = useState<string | null>(() =>
    backendMode === 'local' ? loadAdminSession() : null
  );
  const [authLoading, setAuthLoading] = useState<boolean>(backendMode === 'cloudflare');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState<string | undefined>(undefined);
  const [setupEmail, setSetupEmail] = useState(DEFAULT_ADMIN_EMAIL);
  const [showForgotOtp, setShowForgotOtp] = useState(false);
  const [showChangePwModal, setShowChangePwModal] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showUsername, setShowUsername] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<'products' | 'drafts' | 'profile'>('products');
  const [adminProfile, setAdminProfile] = useState<AdminProfile>(() =>
    backendMode === 'local' ? loadLocalAdminProfile() : getDefaultAdminProfile()
  );
  const [sessionStartedAt, setSessionStartedAt] = useState<string>(() =>
    new Date().toISOString()
  );

  const [tableSearch, setTableSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [availabilityFilter, setAvailabilityFilter] = useState<string>('');
  const [inventoryViewMode, setInventoryViewMode] = useState<'grouped' | 'list'>('grouped');
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editorForm, setEditorForm] = useState<EditorFormState>(EMPTY_FORM);
  const [editorError, setEditorError] = useState('');
  const [editingImageIndex, setEditingImageIndex] = useState<number | null>(null);
  const [isDraggingImages, setIsDraggingImages] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<StationeryProduct | null>(null);
  const [previewDraft, setPreviewDraft] = useState<ProductDraft | null>(null);
  const [previewDraftImgIdx, setPreviewDraftImgIdx] = useState(0);
  const [publishError, setPublishError] = useState('');

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (backendMode !== 'cloudflare') {
      setAdminUser(loadAdminSession());
      setAdminProfile(loadLocalAdminProfile());
      setAuthLoading(false);
      setNeedsSetup(false);
      fetchOtpServiceStatus()
        .then((status) => {
          if (status.maskedEmail) {
            setMaskedEmail(status.maskedEmail);
          }
        })
        .catch(() => {
          // Ignore if server status endpoint is unavailable
        });
      return;
    }

    let active = true;
    setAuthLoading(true);
    fetchAdminSession()
      .then(async (status) => {
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        if (status.maskedEmail) {
          setMaskedEmail(status.maskedEmail);
        }
        if (status.authenticated && status.username) {
          setAdminUser(status.username);
          setSessionStartedAt(new Date().toISOString());
          const remoteState = await fetchAdminStateRemote();
          if (active) {
            onUpdateStore(remoteState);
          }
          try {
            const remoteProfile = await fetchAdminProfileRemote();
            if (active) {
              setAdminProfile(remoteProfile);
            }
          } catch {
            // Keep default profile if admin_profile table hasn't been migrated yet
          }
        } else {
          setAdminUser(null);
        }
      })
      .catch(() => {
        if (active) {
          setAdminUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setAuthLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [backendMode, onUpdateStore]);

  // Auto-sign out after 15 minutes of inactivity for admin session security
  useEffect(() => {
    if (!adminUser) return;
    const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
    let timer = 0;

    const triggerAutoLogout = () => {
      if (backendMode === 'cloudflare') {
        void logoutAdminAccount();
      } else {
        saveAdminSession(null);
      }
      setAdminUser(null);
      setActiveTab('products');
      setShowChangePwModal(false);
      setEditorOpen(false);
      setEditingDraftId(null);
      setPreviewDraft(null);
      setDeleteTarget(null);
      setShowUsername(false);
      setShowPassword(false);
      setToastMessage('Signed out after 15 minutes of inactivity for security.');
    };

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(triggerAutoLogout, IDLE_TIMEOUT_MS);
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      window.clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [adminUser, backendMode]);

  const stats = useMemo(() => getInventoryStats(storeState), [storeState]);

  const pendingDrafts = useMemo(
    () => storeState.drafts.filter((d) => d.status === 'pending'),
    [storeState.drafts]
  );

  const hasTimedOffers = useMemo(
    () =>
      storeState.products.some((p) => Boolean(p.offer_active && p.offer_ends_at)) ||
      pendingDrafts.some((d) => Boolean(d.payload.offer_active && d.payload.offer_ends_at)) ||
      Boolean(editorForm.offer_active && editorForm.offer_ends_at) ||
      Boolean(previewDraft?.payload.offer_active && previewDraft?.payload.offer_ends_at),
    [
      storeState.products,
      pendingDrafts,
      editorForm.offer_active,
      editorForm.offer_ends_at,
      previewDraft,
    ]
  );
  const nowMs = useLiveNow(hasTimedOffers);

  const activeOfferCount = useMemo(
    () => storeState.products.filter((p) => isOfferLive(p, nowMs)).length,
    [storeState.products, nowMs]
  );

  const allCategories = useMemo(
    () => getAllStoreCategories(storeState),
    [storeState]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of storeState.products) {
      const key = p.category.trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [storeState.products]);

  const filteredProducts = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return [...storeState.products]
      .filter((p) => {
        if (q && !`${p.name} ${p.category} ${p.description}`.toLowerCase().includes(q)) {
          return false;
        }
        if (categoryFilter === '__offers__') {
          if (!isOfferLive(p, nowMs)) return false;
        } else if (
          categoryFilter &&
          p.category.trim().toLowerCase() !== categoryFilter.toLowerCase()
        ) {
          return false;
        }
        if (availabilityFilter === '__low_stock__') {
          if (p.stock_quantity <= 0 || p.stock_quantity > 5) return false;
        } else if (availabilityFilter && p.availability !== availabilityFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aOffer = isOfferLive(a, nowMs) ? 1 : 0;
        const bOffer = isOfferLive(b, nowMs) ? 1 : 0;
        if (aOffer !== bOffer) return bOffer - aOffer;
        return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      });
  }, [storeState.products, tableSearch, categoryFilter, availabilityFilter, nowMs]);

  const groupedProducts = useMemo(
    () => groupProductsByCategory(filteredProducts, nowMs),
    [filteredProducts, nowMs]
  );

  const hasInventoryFilters = Boolean(
    tableSearch.trim() || categoryFilter || availabilityFilter
  );

  const clearInventoryFilters = () => {
    setTableSearch('');
    setCategoryFilter('');
    setAvailabilityFilter('');
  };

  const showToast = (msg: string) => setToastMessage(msg);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    if (lockedUntil && Date.now() < lockedUntil) {
      const waitSeconds = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 1000));
      setLoginError(`Too many failed attempts. Try again in ${waitSeconds} second(s).`);
      return;
    }
    const cleanUsername = loginUsername.trim();

    if (backendMode === 'cloudflare') {
      setIsBusy(true);
      try {
        const result = needsSetup
          ? await setupAdminAccount(
              cleanUsername,
              loginPassword,
              setupEmail.trim() || DEFAULT_ADMIN_EMAIL
            )
          : await loginAdminAccount(cleanUsername, loginPassword);
        setAdminUser(result.username);
        setSessionStartedAt(new Date().toISOString());
        setNeedsSetup(false);
        setShowForgotOtp(false);
        setLoginUsername('');
        setLoginPassword('');
        setShowUsername(false);
        setShowPassword(false);
        setFailedAttempts(0);
        setLockedUntil(null);
        const remoteState = await fetchAdminStateRemote();
        onUpdateStore(remoteState);
        try {
          const remoteProfile = await fetchAdminProfileRemote();
          setAdminProfile(remoteProfile);
        } catch {
          // Keep default profile if D1 table isn't created yet
        }
        showToast(
          needsSetup
            ? 'Admin account created and signed in'
            : 'Signed in to admin console'
        );
      } catch (err) {
        setLoginError(err instanceof Error ? err.message : 'Sign in failed');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    setIsBusy(true);
    try {
      const serverCheck = await verifyServerLogin(cleanUsername, loginPassword);
      if (serverCheck.configured) {
        if (!serverCheck.ok) {
          setLoginError(serverCheck.error || 'Invalid username or password');
          return;
        }
        saveAdminSession(FIXED_ADMIN_USERNAME);
        setAdminUser(FIXED_ADMIN_USERNAME);
        setSessionStartedAt(new Date().toISOString());
        setAdminProfile(loadLocalAdminProfile());
        setShowForgotOtp(false);
        setLoginUsername('');
        setLoginPassword('');
        setShowUsername(false);
        setShowPassword(false);
        setFailedAttempts(0);
        setLockedUntil(null);
        showToast('Signed in to admin console');
        return;
      }
    } catch {
      // Fall through to local preview verification if server auth route is unavailable
    } finally {
      setIsBusy(false);
    }

    if (!verifyAdminCredentials(cleanUsername, loginPassword)) {
      const nextAttempts = failedAttempts + 1;
      if (nextAttempts >= 5) {
        setFailedAttempts(0);
        setLockedUntil(Date.now() + 60 * 1000);
        setLoginError('Too many failed attempts. Sign-in is locked for 60 seconds.');
      } else {
        setFailedAttempts(nextAttempts);
        setLoginError('Invalid username or password');
      }
      return;
    }
    saveAdminSession(FIXED_ADMIN_USERNAME);
    setAdminUser(FIXED_ADMIN_USERNAME);
    setSessionStartedAt(new Date().toISOString());
    setAdminProfile(loadLocalAdminProfile());
    setShowForgotOtp(false);
    setLoginUsername('');
    setLoginPassword('');
    setShowUsername(false);
    setShowPassword(false);
    setFailedAttempts(0);
    setLockedUntil(null);
    showToast('Signed in to admin console');
  };

  const handleLogout = async () => {
    if (backendMode === 'cloudflare') {
      await logoutAdminAccount();
    } else {
      await logoutServerSession();
      saveAdminSession(null);
    }
    setAdminUser(null);
    setActiveTab('products');
    setShowChangePwModal(false);
    setEditorOpen(false);
    setEditingDraftId(null);
    setPreviewDraft(null);
    setDeleteTarget(null);
    setShowUsername(false);
    setShowPassword(false);
    showToast('Signed out');
  };

  const handlePasswordChanged = (message: string) => {
    void logoutServerSession();
    saveAdminSession(null);
    setAdminUser(null);
    setActiveTab('products');
    setShowChangePwModal(false);
    setShowForgotOtp(false);
    setEditorOpen(false);
    setEditingDraftId(null);
    setPreviewDraft(null);
    setDeleteTarget(null);
    setLoginUsername('');
    setLoginPassword('');
    setShowUsername(false);
    setShowPassword(false);
    setLoginError('');
    showToast(message);
  };

  const handleSaveProfile = async (next: Partial<AdminProfile>) => {
    if (backendMode === 'cloudflare') {
      const saved = await updateAdminProfileRemote(next);
      setAdminProfile(saved);
      setMaskedEmail(maskEmail(saved.email));
    } else {
      const saved = saveLocalAdminProfile(next);
      setAdminProfile(saved);
      setMaskedEmail(maskEmail(saved.email));
    }
    showToast('Admin profile saved');
  };

  const openEditor = (product?: StationeryProduct, presetCategory?: string) => {
    setEditorError('');
    setEditingImageIndex(null);
    setEditingDraftId(null);
    if (product) {
      setEditorForm({
        product_id: product.id,
        name: product.name,
        category: product.category,
        description: product.description,
        price: String(product.price),
        unit: product.unit,
        stock_quantity: String(product.stock_quantity),
        availability: product.availability,
        image_urls: normalizeProductImages(product),
        offer_active: Boolean(product.offer_active),
        offer_price:
          product.offer_price !== null && product.offer_price !== undefined
            ? String(product.offer_price)
            : '',
        offer_label: product.offer_label || DEFAULT_OFFER_LABEL,
        offer_ends_at: toDateTimeLocalValue(product.offer_ends_at),
      });
    } else {
      setEditorForm({
        ...EMPTY_FORM,
        category: presetCategory || '',
      });
    }
    setEditorOpen(true);
  };

  const handleAddCategory = (name: string) => {
    const res = addCategoryToState(storeState, name);
    onUpdateStore(res.state);
    showToast(`Added section "${res.category}"`);
  };

  const handleRenameCategory = (oldName: string, newName: string) => {
    const res = renameCategoryInState(storeState, oldName, newName);
    onUpdateStore(res.state);
    if (categoryFilter.toLowerCase() === oldName.toLowerCase()) {
      setCategoryFilter(res.category);
    }
    showToast(`Renamed section to "${res.category}"`);
  };

  const handleRemoveCategory = (name: string) => {
    const next = removeCategoryFromState(storeState, name);
    onUpdateStore(next);
    if (categoryFilter.toLowerCase() === name.toLowerCase()) {
      setCategoryFilter('');
    }
    showToast(`Removed section "${name}"`);
  };

  const openDraftEditor = (draft: ProductDraft) => {
    setEditorError('');
    setEditingImageIndex(null);
    setEditingDraftId(draft.id);
    const p = draft.payload;
    setEditorForm({
      product_id: draft.operation === 'update' ? draft.product_id : '',
      name: p.name ?? '',
      category: p.category ?? '',
      description: p.description ?? '',
      price: p.price !== undefined && p.price !== null ? String(p.price) : '',
      unit: p.unit || 'piece',
      stock_quantity:
        p.stock_quantity !== undefined && p.stock_quantity !== null
          ? String(p.stock_quantity)
          : '',
      availability: p.availability || 'Available',
      image_urls: normalizeProductImages(p),
      offer_active: Boolean(p.offer_active),
      offer_price:
        p.offer_price !== null && p.offer_price !== undefined
          ? String(p.offer_price)
          : '',
      offer_label: p.offer_label || DEFAULT_OFFER_LABEL,
      offer_ends_at: toDateTimeLocalValue(p.offer_ends_at),
    });
    setEditorOpen(true);
  };

  const processSelectedImageFiles = async (fileList: FileList | File[]) => {
    setEditorError('');
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remainingSlots = MAX_PRODUCT_IMAGES - editorForm.image_urls.length;
    if (remainingSlots <= 0) {
      setEditorError(`Maximum ${MAX_PRODUCT_IMAGES} images allowed per product.`);
      return;
    }

    const accepted = files.slice(0, remainingSlots);
    const skippedCount = files.length - accepted.length;

    setIsBusy(true);
    const uploadedUrls: string[] = [];
    try {
      for (const file of accepted) {
        validateImageFile(file);
        if (backendMode === 'cloudflare') {
          const url = await uploadProductImageRemote(file);
          uploadedUrls.push(url);
        } else {
          const dataUrl = await optimizeImageFileToDataUrl(file);
          uploadedUrls.push(dataUrl);
        }
      }
      if (uploadedUrls.length > 0) {
        setEditorForm((prev) => ({
          ...prev,
          image_urls: [...prev.image_urls, ...uploadedUrls].slice(0, MAX_PRODUCT_IMAGES),
        }));
      }
      if (skippedCount > 0) {
        setEditorError(
          `Added ${uploadedUrls.length} image(s). Maximum ${MAX_PRODUCT_IMAGES} photos allowed per product.`
        );
      }
    } catch (err) {
      if (uploadedUrls.length > 0) {
        setEditorForm((prev) => ({
          ...prev,
          image_urls: [...prev.image_urls, ...uploadedUrls].slice(0, MAX_PRODUCT_IMAGES),
        }));
      }
      setEditorError(err instanceof Error ? err.message : 'Invalid image file');
    } finally {
      setIsBusy(false);
    }
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processSelectedImageFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleMoveImage = (index: number, direction: -1 | 1) => {
    setEditorForm((prev) => {
      const next = [...prev.image_urls];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, image_urls: next };
    });
  };

  const handleSetMainImage = (index: number) => {
    if (index === 0) return;
    setEditorForm((prev) => {
      const next = [...prev.image_urls];
      const [picked] = next.splice(index, 1);
      if (!picked) return prev;
      next.unshift(picked);
      return { ...prev, image_urls: next };
    });
  };

  const handleRemoveImage = (index: number) => {
    setEditorForm((prev) => ({
      ...prev,
      image_urls: prev.image_urls.filter((_, idx) => idx !== index),
    }));
  };

  const handleApplyEditedImage = async ({
    dataUrl,
    file,
  }: {
    dataUrl: string;
    file: File;
  }) => {
    if (editingImageIndex === null) return;
    const idx = editingImageIndex;
    let nextUrl = dataUrl;
    if (backendMode === 'cloudflare') {
      nextUrl = await uploadProductImageRemote(file);
    }
    setEditorForm((prev) => {
      if (idx < 0 || idx >= prev.image_urls.length) return prev;
      const next = [...prev.image_urls];
      next[idx] = nextUrl;
      return { ...prev, image_urls: next };
    });
    setEditingImageIndex(null);
    showToast('Image updated');
  };

  const submitEditorForm = async (openPreviewAfter: boolean) => {
    setEditorError('');

    let offerEndsAtIso: string | null = null;
    if (editorForm.offer_active && editorForm.offer_ends_at.trim()) {
      const parsed = new Date(editorForm.offer_ends_at);
      if (Number.isNaN(parsed.getTime())) {
        setEditorError('Enter a valid offer end date and time');
        return;
      }
      offerEndsAtIso = parsed.toISOString();
    }

    const productData = {
      name: editorForm.name,
      category: editorForm.category,
      description: editorForm.description,
      price: Number(editorForm.price),
      unit: editorForm.unit,
      stock_quantity: Number(editorForm.stock_quantity),
      availability: editorForm.availability,
      image_url: editorForm.image_urls[0] ?? null,
      image_urls: editorForm.image_urls,
      offer_active: editorForm.offer_active,
      offer_price: editorForm.offer_active ? Number(editorForm.offer_price) : null,
      offer_label: editorForm.offer_active
        ? editorForm.offer_label.trim() || DEFAULT_OFFER_LABEL
        : null,
      offer_ends_at: editorForm.offer_active ? offerEndsAtIso : null,
    };

    const payload = {
      operation: (editorForm.product_id ? 'update' : 'create') as 'update' | 'create',
      product_id: editorForm.product_id || null,
      product: productData,
    };
    setPreviewDraftImgIdx(0);

    try {
      let savedDraft: ProductDraft;
      if (backendMode === 'cloudflare') {
        setIsBusy(true);
        const result = editingDraftId
          ? await updateDraftRemote(editingDraftId, { product: productData })
          : await createDraftRemote(payload);
        onUpdateStore(result.state);
        savedDraft = result.draft;
      } else {
        const result = editingDraftId
          ? updateDraftInState(storeState, editingDraftId, { product: productData })
          : createDraftInState(storeState, payload);
        onUpdateStore(result.state);
        savedDraft = result.draft;
      }

      setEditorOpen(false);
      setEditingDraftId(null);
      setPublishError('');
      if (openPreviewAfter) {
        setPreviewDraft(savedDraft);
      } else {
        showToast(
          editingDraftId
            ? 'Draft updated and kept private'
            : 'Saved as draft — review anytime in Drafts'
        );
      }
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Could not save draft');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitEditorForm(true);
  };

  const handleConfirmCreateDeleteDraft = async () => {
    if (!deleteTarget) return;
    try {
      if (backendMode === 'cloudflare') {
        setIsBusy(true);
        const { draft, state: nextState } = await createDraftRemote({
          operation: 'delete',
          product_id: deleteTarget.id,
        });
        onUpdateStore(nextState);
        setDeleteTarget(null);
        setPublishError('');
        setPreviewDraft(draft);
      } else {
        const { state: nextState, draft } = createDraftInState(storeState, {
          operation: 'delete',
          product_id: deleteTarget.id,
        });
        onUpdateStore(nextState);
        setDeleteTarget(null);
        setPublishError('');
        setPreviewDraft(draft);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create delete draft');
      setDeleteTarget(null);
    } finally {
      setIsBusy(false);
    }
  };

  const handlePublishDraft = async () => {
    if (!previewDraft) return;
    setPublishError('');
    try {
      if (backendMode === 'cloudflare') {
        setIsBusy(true);
        const { state: nextState } = await publishDraftRemote(previewDraft.id);
        onUpdateStore(nextState);
      } else {
        const { state: nextState } = publishDraftInState(storeState, previewDraft.id);
        onUpdateStore(nextState);
      }
      setPreviewDraft(null);
      showToast('Published to Stationery Shop');
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDiscardDraftById = async (draft: ProductDraft) => {
    if (backendMode === 'cloudflare') {
      const { state: nextState } = await cancelDraftRemote(draft.id);
      onUpdateStore(nextState);
    } else {
      const nextState = cancelDraftInState(storeState, draft.id);
      onUpdateStore(nextState);
    }
    showToast('Draft discarded. Published information is unchanged.');
  };

  const handleCancelDraft = async () => {
    if (!previewDraft) return;
    setPublishError('');
    try {
      setIsBusy(true);
      await handleDiscardDraftById(previewDraft);
      setPreviewDraft(null);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Could not discard draft');
    } finally {
      setIsBusy(false);
    }
  };

  const toastEl = toastMessage ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 rounded-xl bg-[#082b70] px-4 py-3 text-center text-xs font-semibold text-white shadow-xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:max-w-sm sm:text-left"
    >
      {toastMessage}
    </div>
  ) : null;

  // Before login: show ONLY the secure centered sign-in screen (no sidebar, topbar, or workspace shell)
  if (authLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f5f7fb] p-4 sm:p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-14 w-[70px] overflow-hidden rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
            <img
              src={STORE_INFO.logoUrl}
              alt="Santhoshi Matha Store Logo"
              width={70}
              height={56}
              className="h-full w-full object-contain object-center"
            />
          </div>
          <p className="text-sm font-medium text-slate-600">Checking admin session…</p>
        </div>
        {toastEl}
      </div>
    );
  }

  if (!adminUser) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f5f7fb] p-4 sm:p-8">
        {showForgotOtp && !needsSetup ? (
          <PasswordOtpPanel
            backendMode={backendMode}
            maskedEmail={maskedEmail}
            onSuccess={handlePasswordChanged}
            onCancel={() => setShowForgotOtp(false)}
          />
        ) : (
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="h-20 w-24 overflow-hidden rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
                <img
                  src={STORE_INFO.logoUrl}
                  alt="Santhoshi Matha Store Logo"
                  width={96}
                  height={76}
                  className="h-full w-full object-contain object-center"
                />
              </div>
              <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
                Santhoshi Matha Store
              </p>
              <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#082b70]">
                {needsSetup ? 'Set up admin account' : 'Admin sign in'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {needsSetup
                  ? 'Set the password for the single admin account. Multiple admin accounts are permanently disabled.'
                  : 'Sign in with your admin username and password to manage the published stationery catalogue.'}
              </p>
            </div>

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-username"
                  className="block text-xs font-bold text-slate-700"
                >
                  Username
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-username"
                    name="username"
                    type={showUsername ? 'text' : 'password'}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    placeholder="Enter admin username"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-3.5 pr-11 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUsername((prev) => !prev)}
                    aria-label={showUsername ? 'Hide username' : 'Show username'}
                    aria-pressed={showUsername}
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
                  >
                    {showUsername ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Single admin account only — multiple accounts are not allowed.
                </p>
              </div>

              {needsSetup && (
                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Recovery email (for OTP password resets)
                  </label>
                  <input
                    id="admin-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-bold text-slate-700"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    minLength={needsSetup ? 8 : undefined}
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    required
                    placeholder="Enter password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-3.5 pr-11 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="mt-2 min-h-[44px] w-full rounded-lg bg-[#082b70] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1455b8] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
              >
                {isBusy
                  ? 'Please wait…'
                  : needsSetup
                    ? 'Create admin & sign in'
                    : 'Sign in securely'}
              </button>

              {!needsSetup && (
                <button
                  type="button"
                  onClick={() => {
                    setLoginError('');
                    setShowForgotOtp(true);
                  }}
                  className="w-full pt-1 text-center text-xs font-semibold text-[#1455b8] hover:underline"
                >
                  Forgot password? Reset with Email OTP
                </button>
              )}

              {loginError && (
                <p role="alert" className="text-xs font-semibold text-[#d9232e]">
                  {loginError}
                </p>
              )}

              <p className="flex items-center justify-center gap-1.5 border-t border-slate-100 pt-3 text-[11px] font-medium text-slate-500">
                <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Protected admin page · Auto-locks after 15 min idle</span>
              </p>
            </form>
          </div>
        )}
        {toastEl}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#f5f7fb] lg:flex-row">
      {/* Sidebar (only shown after sign-in) */}
      <aside className="flex w-full shrink-0 flex-col bg-[#09265f] px-4 py-3.5 text-white sm:px-6 lg:sticky lg:top-0 lg:h-dvh lg:w-64 lg:self-start lg:overflow-y-auto lg:px-5 lg:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5 lg:block">
          <a
            href="/#home"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('home', 'home');
            }}
            className="flex min-w-0 items-center gap-2.5 text-white focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:gap-3"
          >
            <span className="block h-11 w-[54px] shrink-0 overflow-hidden rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-white/30 sm:h-12 sm:w-[60px]">
              <img
                src={STORE_INFO.logoUrl}
                alt="Santhoshi Matha Store Logo"
                width={60}
                height={48}
                className="h-full w-full object-contain object-center"
              />
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-sm font-extrabold tracking-wider">
                SM STORE
              </strong>
              <small className="block text-[10px] tracking-[0.16em] text-blue-200">
                ADMIN CONSOLE
              </small>
            </span>
          </a>

          <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
            <button
              type="button"
              onClick={() => onNavigate('home', 'home')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-blue-100 transition-colors hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Main website</span>
              <span className="sm:hidden">Site</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('stationery')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
            >
              <span>Shop</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <p className="mt-10 hidden px-2 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-300 lg:block">
          Workspace
        </p>

        {/* Mobile / Tablet Navigation Tabs */}
        <nav
          aria-label="Mobile admin navigation"
          className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto lg:hidden"
        >
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'products'
                ? 'bg-[#173e83] text-white'
                : 'text-blue-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Products</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('drafts')}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'drafts'
                ? 'bg-[#173e83] text-white'
                : 'text-blue-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Drafts
              {pendingDrafts.length > 0 ? ` (${pendingDrafts.length})` : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'profile'
                ? 'bg-[#173e83] text-white'
                : 'text-blue-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <UserCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Profile</span>
          </button>
        </nav>

        <nav
          aria-label="Admin navigation"
          className="mt-3 hidden flex-col gap-1.5 lg:flex"
        >
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
              activeTab === 'products'
                ? 'bg-[#173e83] font-semibold text-white'
                : 'font-medium text-blue-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span>Products</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('drafts')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
              activeTab === 'drafts'
                ? 'bg-[#173e83] font-semibold text-white'
                : 'font-medium text-blue-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <FileEdit className="h-4 w-4" aria-hidden="true" />
            <span>Drafts</span>
            {pendingDrafts.length > 0 && (
              <span className="ml-auto text-xs font-extrabold tabular-nums text-amber-300">
                {pendingDrafts.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
              activeTab === 'profile'
                ? 'bg-[#173e83] font-semibold text-white'
                : 'font-medium text-blue-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <UserCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Admin profile</span>
          </button>
          <a
            href="/stationery"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('stationery');
            }}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-blue-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span>View customer shop</span>
          </a>
        </nav>

        {/* Sidebar Bottom Admin Profile Chip + Main Website */}
        <div className="mt-auto hidden border-t border-white/15 pt-4 lg:block">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className="mb-3 flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/10"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-white/15 text-xs font-extrabold text-white ring-1 ring-white/25">
              {adminProfile.avatar_url ? (
                <img
                  src={adminProfile.avatar_url}
                  alt={adminProfile.display_name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                getAdminInitials(adminProfile.display_name)
              )}
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block truncate text-xs font-bold text-white">
                {adminProfile.display_name}
              </strong>
              <small className="block truncate text-[10px] text-blue-200">
                {adminProfile.role_title}
              </small>
            </span>
          </button>

          <span className="block px-2 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-300">
            Secure admin area
          </span>
          <a
            href="/#home"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('home', 'home');
            }}
            className="mt-2 inline-flex items-center gap-1.5 px-2 text-xs font-medium text-blue-200 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Main website</span>
          </a>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Topbar (only shown after sign-in) */}
        <div className="flex min-h-[56px] flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:h-16 sm:flex-nowrap sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-1.5 text-xs sm:text-sm">
            <span className="hidden font-medium uppercase tracking-wider text-slate-400 sm:inline">
              {activeTab === 'profile'
                ? 'Account /'
                : activeTab === 'drafts'
                  ? 'Workspace /'
                  : 'Inventory /'}
            </span>
            <strong className="truncate font-bold text-slate-800">
              {activeTab === 'profile'
                ? 'Admin profile'
                : activeTab === 'drafts'
                  ? 'Saved drafts'
                  : 'Product management'}
            </strong>
          </div>
        </div>

        {activeTab === 'drafts' && (
          <AdminDraftsView
            drafts={pendingDrafts}
            nowMs={nowMs}
            onAddProduct={() => openEditor()}
            onEditDraft={openDraftEditor}
            onReviewDraft={(draft) => {
              setPublishError('');
              setPreviewDraftImgIdx(0);
              setPreviewDraft(draft);
            }}
            onDiscardDraft={async (draft) => {
              try {
                await handleDiscardDraftById(draft);
              } catch (err) {
                showToast(
                  err instanceof Error ? err.message : 'Could not discard draft'
                );
              }
            }}
          />
        )}

        {activeTab === 'profile' && (
          <AdminProfileView
            profile={adminProfile}
            backendMode={backendMode}
            imagesEnabled={imagesEnabled}
            sessionStartedAt={sessionStartedAt}
            stats={{
              publishedCount: stats.publishedCount,
              pendingDraftCount: stats.pendingDraftCount,
              activeOfferCount,
              outOfStockCount: stats.outOfStockCount,
            }}
            onSaveProfile={handleSaveProfile}
            onOpenChangePassword={() => setShowChangePwModal(true)}
            onLogout={() => void handleLogout()}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}

        {/* Dashboard View */}
        {activeTab === 'products' && (
        <section id="dashboard" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
            <div className="flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
                  Inventory overview
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#082b70] sm:text-3xl">
                  Store products
                </h1>
                <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                  Organize stationery, gifts, and store sections. Changes stay in Drafts until published.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => setManageCategoriesOpen(true)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-[#082b70] transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] sm:w-auto whitespace-nowrap"
                >
                  <FolderKanban className="h-4 w-4" aria-hidden="true" />
                  <span>Manage sections</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openEditor(
                      undefined,
                      categoryFilter && categoryFilter !== '__offers__'
                        ? categoryFilter
                        : undefined
                    )
                  }
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#082b70] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#1455b8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] sm:w-auto whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add product</span>
                </button>
              </div>
            </div>

            {/* KPI Stats */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-6 lg:grid-cols-4 sm:gap-4">
              <button
                type="button"
                onClick={clearInventoryFilters}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#082b70]/40 hover:bg-slate-50/70 sm:p-5"
              >
                <span className="block text-xs font-medium text-slate-500">
                  Published products
                </span>
                <strong
                  data-testid="stat-published"
                  className="mt-1.5 block font-display text-2xl font-extrabold text-[#082b70] tabular-nums sm:mt-2 sm:text-3xl"
                >
                  {stats.publishedCount}
                </strong>
              </button>
              <button
                type="button"
                onClick={() =>
                  setCategoryFilter((prev) => (prev === '__offers__' ? '' : '__offers__'))
                }
                className={`rounded-xl border p-4 text-left transition-colors sm:p-5 ${
                  categoryFilter === '__offers__'
                    ? 'border-[#cc0c39] bg-[#fff5f5]'
                    : 'border-slate-200 bg-white hover:border-[#cc0c39]/40 hover:bg-[#fffafa]'
                }`}
              >
                <span className="block text-xs font-medium text-[#cc0c39]">
                  Live offers
                </span>
                <strong
                  data-testid="stat-offers"
                  className="mt-1.5 block font-display text-2xl font-extrabold text-[#cc0c39] tabular-nums sm:mt-2 sm:text-3xl"
                >
                  {activeOfferCount}
                </strong>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('drafts')}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#082b70]/40 hover:bg-slate-50/70 sm:p-5"
              >
                <span className="block text-xs font-medium text-slate-500">
                  Pending drafts
                </span>
                <strong
                  data-testid="stat-drafts"
                  className="mt-1.5 block font-display text-2xl font-extrabold text-[#082b70] tabular-nums sm:mt-2 sm:text-3xl"
                >
                  {stats.pendingDraftCount}
                </strong>
              </button>
              <button
                type="button"
                onClick={() =>
                  setAvailabilityFilter((prev) =>
                    prev === 'Out of Stock' ? '' : 'Out of Stock'
                  )
                }
                className={`rounded-xl border p-4 text-left transition-colors sm:p-5 ${
                  availabilityFilter === 'Out of Stock'
                    ? 'border-[#082b70] bg-[#eef4ff]'
                    : 'border-slate-200 bg-white hover:border-[#082b70]/40 hover:bg-slate-50/70'
                }`}
              >
                <span className="block text-xs font-medium text-slate-500">
                  Out of stock
                </span>
                <strong
                  data-testid="stat-out"
                  className="mt-1.5 block font-display text-2xl font-extrabold text-[#082b70] tabular-nums sm:mt-2 sm:text-3xl"
                >
                  {stats.outOfStockCount}
                </strong>
              </button>
            </div>

            {/* Pending Drafts Banner */}
            {pendingDrafts.length > 0 && (
              <div className="mt-5 flex flex-col items-stretch justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                <div className="flex items-center gap-2.5 text-xs font-medium text-amber-900 sm:text-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>
                    You have <strong className="tabular-nums">{pendingDrafts.length}</strong>{' '}
                    saved draft{pendingDrafts.length === 1 ? '' : 's'} waiting for review.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('drafts')}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100/70 sm:flex-none whitespace-nowrap"
                  >
                    View all drafts
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPublishError('');
                      setPreviewDraftImgIdx(0);
                      setPreviewDraft(pendingDrafts[0]);
                    }}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg bg-amber-900 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-amber-950 sm:flex-none whitespace-nowrap"
                  >
                    Review latest
                  </button>
                </div>
              </div>
            )}

            {/* Table Card */}
            <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="space-y-4 border-b border-slate-200 p-4 sm:p-5">
                <div className="flex flex-col items-start justify-between gap-3 lg:flex-row lg:items-center">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#082b70]">
                      Product inventory
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      Showing {filteredProducts.length} of {storeState.products.length} product
                      {storeState.products.length === 1 ? '' : 's'}
                      {inventoryViewMode === 'grouped'
                        ? ` across ${groupedProducts.length} section${groupedProducts.length === 1 ? '' : 's'}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:w-auto">
                    <label className="relative flex-1 sm:w-60 sm:flex-none">
                      <span className="sr-only">Search inventory</span>
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={tableSearch}
                        onChange={(e) => setTableSearch(e.target.value)}
                        placeholder="Search products or sections…"
                        aria-label="Search inventory products"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                      />
                    </label>

                    <select
                      value={availabilityFilter}
                      onChange={(e) => setAvailabilityFilter(e.target.value)}
                      aria-label="Filter by stock status"
                      className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                    >
                      <option value="">All stock statuses</option>
                      <option value="Available">Available</option>
                      <option value="__low_stock__">Low stock (1–5)</option>
                      <option value="Out of Stock">Out of Stock</option>
                      <option value="Temporarily Unavailable">Temporarily Unavailable</option>
                    </select>

                    <div
                      role="group"
                      aria-label="Inventory view layout"
                      className="inline-flex h-10 shrink-0 items-center rounded-lg bg-slate-100 p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => setInventoryViewMode('grouped')}
                        className={`h-9 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                          inventoryViewMode === 'grouped'
                            ? 'bg-white text-[#082b70] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Grouped
                      </button>
                      <button
                        type="button"
                        onClick={() => setInventoryViewMode('list')}
                        className={`h-9 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                          inventoryViewMode === 'list'
                            ? 'bg-white text-[#082b70] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        List
                      </button>
                    </div>
                  </div>
                </div>

                {/* Section / Category Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                        categoryFilter === ''
                          ? 'bg-[#082b70] text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      All ({storeState.products.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('__offers__')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap tabular-nums ${
                        categoryFilter === '__offers__'
                          ? 'bg-[#cc0c39] text-white'
                          : 'bg-red-50 text-[#cc0c39] hover:bg-red-100'
                      }`}
                    >
                      Offers ({activeOfferCount})
                    </button>
                    {allCategories.map((cat) => {
                      const count = categoryCounts.get(cat.toLowerCase()) ?? 0;
                      const isActive =
                        categoryFilter.toLowerCase() === cat.toLowerCase();
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(isActive ? '' : cat)}
                          className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                            isActive
                              ? 'bg-[#082b70] text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {cat} ({count})
                        </button>
                      );
                    })}
                  </div>

                  {hasInventoryFilters && (
                    <button
                      type="button"
                      onClick={clearInventoryFilters}
                      className="text-xs font-semibold text-[#1455b8] hover:underline whitespace-nowrap"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden">
                {filteredProducts.length > 0 ? (
                  (inventoryViewMode === 'grouped'
                    ? groupedProducts
                    : [{ category: '', products: filteredProducts, liveOfferCount: 0 }]
                  ).map((group) => (
                    <div key={group.category || 'all'}>
                      {inventoryViewMode === 'grouped' && group.category && (
                        <div className="flex items-center justify-between gap-2 border-y border-slate-200 bg-slate-50 px-4 py-2.5">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-[#082b70]">
                              {group.category}
                            </span>
                            <span className="ml-2 text-[11px] text-slate-500 tabular-nums">
                              {group.products.length} item
                              {group.products.length === 1 ? '' : 's'}
                              {group.liveOfferCount > 0
                                ? ` · ${group.liveOfferCount} offer${group.liveOfferCount === 1 ? '' : 's'}`
                                : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEditor(undefined, group.category)}
                            className="text-[11px] font-bold text-[#1455b8] hover:underline whitespace-nowrap"
                          >
                            + Add item
                          </button>
                        </div>
                      )}
                      <div className="divide-y divide-slate-100">
                        {group.products.map((product) => {
                          const hasDraft = hasPendingDraftForProduct(
                            storeState.drafts,
                            product.id
                          );
                          const productImgs = normalizeProductImages(product);
                          const dealLive = isOfferLive(product, nowMs);
                          const dealExpired = hasOfferExpired(product, nowMs);
                          const dealTimer = getOfferTimeRemaining(
                            product.offer_ends_at,
                            nowMs
                          );
                          return (
                            <article key={product.id} className="p-4">
                              <div className="flex items-start gap-3">
                                {productImgs[0] ? (
                                  <img
                                    src={productImgs[0]}
                                    alt={product.name}
                                    referrerPolicy="no-referrer"
                                    className="h-12 w-12 shrink-0 rounded-lg bg-slate-100 object-cover"
                                  />
                                ) : (
                                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                                    <BookOpen className="h-5 w-5" aria-hidden="true" />
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <strong className="truncate text-sm font-bold text-slate-900">
                                      {product.name}
                                    </strong>
                                    <span className="shrink-0 text-right tabular-nums">
                                      {dealLive && typeof product.offer_price === 'number' ? (
                                        <>
                                          <span className="block text-sm font-extrabold text-[#cc0c39]">
                                            {formatINR(product.offer_price)}
                                          </span>
                                          <span className="block text-[10px] text-slate-400 line-through">
                                            {formatINR(product.price)}
                                          </span>
                                        </>
                                      ) : (
                                        <span className="text-sm font-extrabold text-[#082b70]">
                                          {formatINR(product.price)}
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-xs text-slate-500">
                                    {product.category} · per {product.unit}
                                    {productImgs.length > 1
                                      ? ` · ${productImgs.length} photos`
                                      : ''}
                                  </p>
                                  {dealLive && typeof product.offer_price === 'number' && (
                                    <p className="mt-1 text-[11px] font-bold text-[#cc0c39] tabular-nums">
                                      -{getOfferDiscountPercent(product.price, product.offer_price)}%{' '}
                                      {product.offer_label || DEFAULT_OFFER_LABEL}
                                      {dealTimer && !dealTimer.expired ? ` · ${dealTimer.text}` : ''}
                                    </p>
                                  )}
                                  {dealExpired && (
                                    <p className="mt-1 text-[11px] font-semibold text-slate-400">
                                      Offer ended · Showing normal price
                                    </p>
                                  )}
                                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                    <span className="text-slate-600 tabular-nums">
                                      Stock:{' '}
                                      <strong className="text-slate-900">
                                        {product.stock_quantity}
                                      </strong>
                                    </span>
                                    <span className="text-slate-600">
                                      {product.availability}
                                    </span>
                                    <span
                                      className={`font-bold ${
                                        hasDraft ? 'text-amber-700' : 'text-[#16835b]'
                                      }`}
                                    >
                                      {hasDraft ? 'Draft pending' : 'Published'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="mt-3 grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditor(product)}
                                  aria-label={`Edit ${product.name}`}
                                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(product)}
                                  aria-label={`Delete ${product.name}`}
                                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#d34d4d] transition-colors hover:border-red-200 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9232e]"
                                >
                                  Delete
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="px-4 py-10 text-center">
                    <p className="text-sm text-slate-500">
                      {hasInventoryFilters
                        ? 'No products match the selected filters.'
                        : 'No products found. Add your first store product.'}
                    </p>
                    {categoryFilter && categoryFilter !== '__offers__' && (
                      <button
                        type="button"
                        onClick={() => openEditor(undefined, categoryFilter)}
                        className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#082b70] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1455b8]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add product to {categoryFilter}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Tablet & Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[700px] border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Section</th>
                      <th className="px-4 py-3">Price</th>
                      <th className="px-4 py-3">Stock</th>
                      <th className="px-4 py-3">Availability</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-[13px]">
                    {filteredProducts.length > 0 ? (
                      (inventoryViewMode === 'grouped'
                        ? groupedProducts
                        : [{ category: '', products: filteredProducts, liveOfferCount: 0 }]
                      ).map((group) => (
                        <React.Fragment key={group.category || 'all'}>
                          {inventoryViewMode === 'grouped' && group.category && (
                            <tr className="bg-slate-50/90">
                              <td colSpan={7} className="px-4 py-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-[#082b70]">
                                      {group.category}
                                    </span>
                                    <span className="text-[11px] text-slate-500 tabular-nums">
                                      · {group.products.length} item
                                      {group.products.length === 1 ? '' : 's'}
                                      {group.liveOfferCount > 0
                                        ? ` · ${group.liveOfferCount} live offer${group.liveOfferCount === 1 ? '' : 's'}`
                                        : ''}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => openEditor(undefined, group.category)}
                                    className="text-[11px] font-bold text-[#1455b8] hover:underline whitespace-nowrap"
                                  >
                                    + Add to {group.category}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )}
                          {group.products.map((product) => {
                            const hasDraft = hasPendingDraftForProduct(
                              storeState.drafts,
                              product.id
                            );
                            const productImgs = normalizeProductImages(product);
                            const dealLive = isOfferLive(product, nowMs);
                            const dealExpired = hasOfferExpired(product, nowMs);
                            const dealTimer = getOfferTimeRemaining(
                              product.offer_ends_at,
                              nowMs
                            );
                            return (
                              <tr
                                key={product.id}
                                className={`transition-colors hover:bg-slate-50/70 ${
                                  dealLive ? 'bg-[#fffafa]' : ''
                                }`}
                              >
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center gap-3">
                                    {productImgs[0] ? (
                                      <img
                                        src={productImgs[0]}
                                        alt={product.name}
                                        referrerPolicy="no-referrer"
                                        className="h-9 w-9 shrink-0 rounded-lg bg-slate-100 object-cover"
                                      />
                                    ) : (
                                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                                        <BookOpen className="h-4 w-4" aria-hidden="true" />
                                      </span>
                                    )}
                                    <div className="min-w-0">
                                      <strong className="block font-semibold text-slate-900">
                                        {product.name}
                                      </strong>
                                      <span className="text-[11px] text-slate-500">
                                        per {product.unit}
                                        {productImgs.length > 1
                                          ? ` · ${productImgs.length} photos`
                                          : ''}
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 text-slate-600">
                                  {product.category}
                                </td>
                                <td className="px-4 py-3.5 tabular-nums">
                                  {dealLive && typeof product.offer_price === 'number' ? (
                                    <div>
                                      <div className="flex items-baseline gap-1.5">
                                        <span className="font-bold text-[#cc0c39]">
                                          {formatINR(product.offer_price)}
                                        </span>
                                        <span className="text-[11px] text-slate-400 line-through">
                                          {formatINR(product.price)}
                                        </span>
                                      </div>
                                      <span className="block text-[10px] font-bold text-[#cc0c39]">
                                        -{getOfferDiscountPercent(product.price, product.offer_price)}%
                                        {dealTimer && !dealTimer.expired ? ` · ${dealTimer.text}` : ''}
                                      </span>
                                    </div>
                                  ) : (
                                    <div>
                                      <span className="font-semibold text-slate-900">
                                        {formatINR(product.price)}
                                      </span>
                                      {dealExpired && (
                                        <span className="block text-[10px] font-medium text-slate-400">
                                          Offer ended
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3.5 text-slate-700 tabular-nums">
                                  {product.stock_quantity}
                                </td>
                                <td className="px-4 py-3.5 text-slate-700">
                                  {product.availability}
                                </td>
                                <td className="px-4 py-3.5">
                                  <span
                                    className={`text-xs font-bold ${
                                      hasDraft ? 'text-amber-700' : 'text-[#16835b]'
                                    }`}
                                  >
                                    {hasDraft ? 'Draft pending' : 'Published'}
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 text-right">
                                  <div className="inline-flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openEditor(product)}
                                      aria-label={`Edit ${product.name}`}
                                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(product)}
                                      aria-label={`Delete ${product.name}`}
                                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#d34d4d] transition-colors hover:border-red-200 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9232e]"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                          <div>
                            <p>
                              {hasInventoryFilters
                                ? 'No products match the selected filters.'
                                : 'No products found. Add your first store product.'}
                            </p>
                            {categoryFilter && categoryFilter !== '__offers__' && (
                              <button
                                type="button"
                                onClick={() => openEditor(undefined, categoryFilter)}
                                className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#082b70] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1455b8]"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Add product to {categoryFilter}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Product Editor Modal */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-modal-title"
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEditorOpen(false);
              setEditingDraftId(null);
            }
          }}
        >
          <div className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
                  {editingDraftId ? 'Draft editor' : 'Product editor'}
                </p>
                <h2
                  id="editor-modal-title"
                  className="mt-1 font-display text-xl font-extrabold text-[#082b70]"
                >
                  {editingDraftId
                    ? 'Edit saved draft'
                    : editorForm.product_id
                      ? 'Edit product'
                      : 'Add a product'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditorOpen(false);
                  setEditingDraftId(null);
                }}
                aria-label="Close product editor"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveDraft} className="mt-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="prod-name"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Product name *
                  </label>
                  <input
                    id="prod-name"
                    name="name"
                    type="text"
                    maxLength={120}
                    required
                    value={editorForm.name}
                    onChange={(e) =>
                      setEditorForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="prod-category"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Section / Category *
                    </label>
                    <button
                      type="button"
                      onClick={() => setManageCategoriesOpen(true)}
                      className="text-[11px] font-bold text-[#1455b8] hover:underline whitespace-nowrap"
                    >
                      + Manage sections
                    </button>
                  </div>
                  <input
                    id="prod-category"
                    name="category"
                    type="text"
                    maxLength={60}
                    list="categoryOptions"
                    required
                    placeholder="e.g. Stationery, Gifts, Notebooks…"
                    value={editorForm.category}
                    onChange={(e) =>
                      setEditorForm((prev) => ({ ...prev, category: e.target.value }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                  <datalist id="categoryOptions">
                    {allCategories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="prod-description"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Description
                  </label>
                  <textarea
                    id="prod-description"
                    name="description"
                    rows={3}
                    maxLength={500}
                    value={editorForm.description}
                    onChange={(e) =>
                      setEditorForm((prev) => ({ ...prev, description: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-price"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Price (₹) *
                  </label>
                  <input
                    id="prod-price"
                    name="price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={editorForm.price}
                    onChange={(e) =>
                      setEditorForm((prev) => ({ ...prev, price: e.target.value }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 tabular-nums focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-unit"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Unit *
                  </label>
                  <select
                    id="prod-unit"
                    name="unit"
                    required
                    value={editorForm.unit}
                    onChange={(e) =>
                      setEditorForm((prev) => ({ ...prev, unit: e.target.value }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="prod-stock"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Stock quantity *
                  </label>
                  <input
                    id="prod-stock"
                    name="stock_quantity"
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={editorForm.stock_quantity}
                    onChange={(e) => {
                      const nextStock = e.target.value;
                      const trimmed = nextStock.trim();
                      const numeric = Number(trimmed);
                      setEditorForm((prev) => {
                        let nextAvailability = prev.availability;
                        if (trimmed !== '' && Number.isFinite(numeric)) {
                          if (numeric === 0 && prev.availability === 'Available') {
                            nextAvailability = 'Out of Stock';
                          } else if (numeric > 0 && prev.availability === 'Out of Stock') {
                            nextAvailability = 'Available';
                          }
                        }
                        return {
                          ...prev,
                          stock_quantity: nextStock,
                          availability: nextAvailability,
                        };
                      });
                    }}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 tabular-nums focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-availability"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Availability *
                  </label>
                  <select
                    id="prod-availability"
                    name="availability"
                    value={editorForm.availability}
                    onChange={(e) =>
                      setEditorForm((prev) => ({
                        ...prev,
                        availability: e.target.value as AvailabilityStatus,
                      }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                  >
                    {AVAILABILITY_OPTIONS.map((status) => {
                      const isZeroStock =
                        editorForm.stock_quantity.trim() !== '' &&
                        Number(editorForm.stock_quantity) === 0;
                      return (
                        <option
                          key={status}
                          value={status}
                          disabled={status === 'Available' && isZeroStock}
                        >
                          {status}
                        </option>
                      );
                    })}
                  </select>
                  {editorForm.stock_quantity.trim() !== '' &&
                    Number(editorForm.stock_quantity) === 0 && (
                      <p className="mt-1 text-[11px] font-medium text-amber-700">
                        Stock is 0 — switched to Out of Stock. Enter 1+ to enable Available.
                      </p>
                    )}
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="prod-image"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Product images (single or multiple)
                    </label>
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {editorForm.image_urls.length} / {MAX_PRODUCT_IMAGES}
                    </span>
                  </div>

                  {/* Upload / Dropzone */}
                  {editorForm.image_urls.length < MAX_PRODUCT_IMAGES && (
                    <label
                      htmlFor="prod-image"
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingImages(true);
                      }}
                      onDragLeave={() => setIsDraggingImages(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingImages(false);
                        if (e.dataTransfer.files?.length) {
                          void processSelectedImageFiles(e.dataTransfer.files);
                        }
                      }}
                      className={`mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                        isDraggingImages
                          ? 'border-[#1455b8] bg-[#eef4ff]'
                          : 'border-slate-300 bg-slate-50 hover:border-[#1455b8] hover:bg-slate-100/70'
                      }`}
                    >
                      <ImagePlus
                        className="h-6 w-6 text-[#082b70]"
                        aria-hidden="true"
                      />
                      <span className="mt-1.5 text-xs font-bold text-[#082b70]">
                        {isBusy
                          ? 'Processing images…'
                          : 'Click to upload or drag & drop photos'}
                      </span>
                      <span className="mt-0.5 text-[11px] text-slate-500">
                        JPG, PNG or WebP · Max 5 MB each · Add 1 photo or up to{' '}
                        {MAX_PRODUCT_IMAGES} for gallery preview
                      </span>
                      <input
                        id="prod-image"
                        name="images"
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleImageChange}
                        disabled={isBusy}
                        className="sr-only"
                      />
                    </label>
                  )}

                  {/* Uploaded Thumbnails Manager */}
                  {editorForm.image_urls.length > 0 && (
                    <div className="mt-3">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                        {editorForm.image_urls.map((imgUrl, idx) => (
                          <div
                            key={`${imgUrl.slice(0, 32)}-${idx}`}
                            className={`overflow-hidden rounded-xl border bg-white ${
                              idx === 0
                                ? 'border-[#082b70] ring-1 ring-[#082b70]/20'
                                : 'border-slate-200'
                            }`}
                          >
                            <div className="relative aspect-square bg-slate-50">
                              <img
                                src={imgUrl}
                                alt={`Product photo ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                              <span
                                className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  idx === 0
                                    ? 'bg-[#082b70] text-white'
                                    : 'bg-slate-900/65 text-white tabular-nums'
                                }`}
                              >
                                {idx === 0 ? 'Main' : `#${idx + 1}`}
                              </span>
                            </div>

                            <div className="flex flex-col gap-1 p-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingImageIndex(idx)}
                                className="inline-flex min-h-[30px] w-full items-center justify-center gap-1 rounded-md bg-[#eef4ff] px-2 py-1 text-[11px] font-bold text-[#082b70] transition-colors hover:bg-[#dce8ff]"
                              >
                                <Crop className="h-3 w-3" aria-hidden="true" />
                                <span>Edit / Crop</span>
                              </button>

                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveImage(idx, -1)}
                                    aria-label={`Move photo ${idx + 1} left`}
                                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                                  >
                                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === editorForm.image_urls.length - 1}
                                    onClick={() => handleMoveImage(idx, 1)}
                                    aria-label={`Move photo ${idx + 1} right`}
                                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                                  >
                                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>

                                <div className="flex items-center gap-0.5">
                                  {idx > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleSetMainImage(idx)}
                                      title="Set as main cover photo"
                                      aria-label={`Set photo ${idx + 1} as main`}
                                      className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-amber-600 hover:bg-amber-50"
                                    >
                                      <Star className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveImage(idx)}
                                    title="Remove photo"
                                    aria-label={`Remove photo ${idx + 1}`}
                                    className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-[#d9232e] hover:bg-red-50"
                                  >
                                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 text-[11px] text-slate-500">
                        First image is shown as the main cover on the Stationery Shop card.
                        Use Edit / Crop to crop, rotate, zoom, or adjust colors.
                      </p>
                    </div>
                  )}
                </div>

                {/* Festival / Limited-Time Offer Section */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold text-[#082b70]">
                        Festival / Limited-time offer
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Only shows on the shop after you publish, and auto-reverts to
                        normal price when the timer ends.
                      </p>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={editorForm.offer_active}
                        onChange={(e) =>
                          setEditorForm((prev) => ({
                            ...prev,
                            offer_active: e.target.checked,
                            offer_label: prev.offer_label || DEFAULT_OFFER_LABEL,
                          }))
                        }
                        className="h-4 w-4 rounded border-slate-300 accent-[#cc0c39]"
                      />
                      <span>Activate offer</span>
                    </label>
                  </div>

                  {editorForm.offer_active && (
                    <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="prod-offer-price"
                            className="block text-xs font-bold text-slate-700"
                          >
                            Offer price (₹) *
                          </label>
                          <input
                            id="prod-offer-price"
                            type="number"
                            min="0"
                            step="0.01"
                            required={editorForm.offer_active}
                            value={editorForm.offer_price}
                            onChange={(e) =>
                              setEditorForm((prev) => ({
                                ...prev,
                                offer_price: e.target.value,
                              }))
                            }
                            placeholder="e.g. 49"
                            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-[#cc0c39] focus:outline-none focus:ring-2 focus:ring-[#cc0c39]/20"
                          />
                          {Number(editorForm.price) > 0 &&
                            editorForm.offer_price !== '' &&
                            Number(editorForm.offer_price) < Number(editorForm.price) && (
                              <p className="mt-1 text-[11px] font-bold text-[#cc0c39] tabular-nums">
                                {getOfferDiscountPercent(
                                  Number(editorForm.price),
                                  Number(editorForm.offer_price)
                                )}
                                % off normal M.R.P.
                              </p>
                            )}
                        </div>

                        <div>
                          <label
                            htmlFor="prod-offer-label"
                            className="block text-xs font-bold text-slate-700"
                          >
                            Deal badge text
                          </label>
                          <input
                            id="prod-offer-label"
                            type="text"
                            maxLength={40}
                            value={editorForm.offer_label}
                            onChange={(e) =>
                              setEditorForm((prev) => ({
                                ...prev,
                                offer_label: e.target.value,
                              }))
                            }
                            placeholder={DEFAULT_OFFER_LABEL}
                            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#cc0c39] focus:outline-none focus:ring-2 focus:ring-[#cc0c39]/20"
                          />
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {OFFER_LABEL_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  setEditorForm((prev) => ({
                                    ...prev,
                                    offer_label: preset,
                                  }))
                                }
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                  editorForm.offer_label === preset
                                    ? 'border-[#cc0c39] bg-red-50 text-[#cc0c39]'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Auto-end timer */}
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="prod-offer-ends"
                            className="flex items-center gap-1.5 text-xs font-bold text-slate-700"
                          >
                            <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                            <span>Auto-end timer (optional)</span>
                          </label>
                          {editorForm.offer_ends_at && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditorForm((prev) => ({ ...prev, offer_ends_at: '' }))
                              }
                              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:underline"
                            >
                              Clear timer (manual end)
                            </button>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {TIMER_DURATION_PRESETS.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                const target = new Date(
                                  Date.now() + preset.hours * 3600 * 1000
                                );
                                setEditorForm((prev) => ({
                                  ...prev,
                                  offer_ends_at: toDateTimeLocalValue(
                                    target.toISOString()
                                  ),
                                }));
                              }}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-[#082b70] hover:bg-[#eef4ff] hover:text-[#082b70]"
                            >
                              +{preset.label}
                            </button>
                          ))}
                        </div>

                        <input
                          id="prod-offer-ends"
                          type="datetime-local"
                          value={editorForm.offer_ends_at}
                          onChange={(e) =>
                            setEditorForm((prev) => ({
                              ...prev,
                              offer_ends_at: e.target.value,
                            }))
                          }
                          className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#082b70] focus:outline-none focus:ring-2 focus:ring-[#082b70]/20 sm:w-auto"
                        />
                        <p className="mt-1 text-[11px] text-slate-500">
                          {editorForm.offer_ends_at
                            ? 'Offer automatically ends and reverts to normal price at this time.'
                            : 'No timer set — offer stays active until you turn it off and publish.'}
                        </p>
                      </div>

                      {/* Live Amazon-style deal preview */}
                      {Number(editorForm.price) > 0 &&
                        editorForm.offer_price !== '' &&
                        Number(editorForm.offer_price) < Number(editorForm.price) && (
                          <div className="rounded-lg border border-slate-200 bg-white p-3">
                            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Customer price preview
                            </p>
                            <OfferPriceDisplay
                              mrp={Number(editorForm.price)}
                              unit={editorForm.unit}
                              offerActive
                              offerPrice={Number(editorForm.offer_price)}
                              offerLabel={editorForm.offer_label || DEFAULT_OFFER_LABEL}
                              offerEndsAt={
                                editorForm.offer_ends_at
                                  ? new Date(editorForm.offer_ends_at).toISOString()
                                  : null
                              }
                              nowMs={nowMs}
                              size="card"
                            />
                          </div>
                        )}
                    </div>
                  )}
                </div>
              </div>

              {editorError && (
                <p role="alert" className="mt-4 text-xs font-semibold text-[#d9232e]">
                  {editorError}
                </p>
              )}

              <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditorOpen(false);
                    setEditingDraftId(null);
                  }}
                  className="min-h-[44px] w-full rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200 sm:min-h-[42px] sm:w-auto"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void submitEditorForm(false)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#082b70]/35 bg-white px-4 py-2 text-xs font-bold text-[#082b70] transition-colors hover:bg-[#eef4ff] disabled:opacity-60 sm:min-h-[42px] sm:w-auto"
                >
                  <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{editingDraftId ? 'Update draft' : 'Save as draft'}</span>
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="min-h-[44px] w-full rounded-lg bg-[#082b70] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1455b8] disabled:opacity-60 sm:min-h-[42px] sm:w-auto"
                >
                  Save &amp; preview →
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-[#d9232e]">
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="delete-modal-title"
                  className="font-display text-lg font-extrabold text-[#082b70]"
                >
                  Create delete draft?
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Create a draft to remove <strong>“{deleteTarget.name}”</strong>? The
                  published item will remain visible until you confirm publishing.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] w-full rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 sm:min-h-[40px] sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmCreateDeleteDraft}
                className="min-h-[42px] w-full rounded-lg bg-[#d9232e] px-4 py-2 text-xs font-bold text-white hover:bg-[#b91c27] sm:min-h-[40px] sm:w-auto"
              >
                Review removal →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Before Publishing Preview Modal */}
      {previewDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewDraft(null);
          }}
        >
          <div className="my-auto w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
                  Review before publishing
                </p>
                <h2
                  id="preview-modal-title"
                  className="mt-1 font-display text-xl font-extrabold text-[#082b70]"
                >
                  Confirm product changes
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDraft(null)}
                aria-label="Close preview modal"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-600 sm:text-sm">
              This is a preview of the proposed customer-facing information. Nothing is
              public until you confirm.
            </p>

            {/* Preview Content */}
            <div className="mt-4 flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row">
              {previewDraft.operation === 'delete' ? (
                <div>
                  <h3 className="font-display text-base font-bold text-[#d9232e]">
                    Delete product
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    This product will be removed from the customer catalogue after
                    publishing.
                  </p>
                  <p className="mt-2 text-sm font-bold text-slate-900">
                    {previewDraft.product_name || 'Selected product'}
                  </p>
                </div>
              ) : (
                <>
                  {(() => {
                    const draftImgs = normalizeProductImages(previewDraft.payload);
                    const safeIdx = Math.min(
                      previewDraftImgIdx,
                      Math.max(0, draftImgs.length - 1)
                    );
                    const activeImg = draftImgs[safeIdx] ?? null;
                    return (
                      <div className="flex w-full shrink-0 flex-col gap-2 sm:w-36">
                        {activeImg ? (
                          <img
                            src={activeImg}
                            alt={previewDraft.payload.name || 'Product preview'}
                            referrerPolicy="no-referrer"
                            className="h-32 w-full rounded-lg bg-slate-100 object-cover sm:h-32"
                          />
                        ) : (
                          <div className="grid h-32 w-full place-items-center rounded-lg bg-slate-100 text-slate-400">
                            <BookOpen className="h-9 w-9" aria-hidden="true" />
                          </div>
                        )}
                        {draftImgs.length > 1 && (
                          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                            {draftImgs.map((u, idx) => (
                              <button
                                key={`${u.slice(0, 24)}-${idx}`}
                                type="button"
                                onClick={() => setPreviewDraftImgIdx(idx)}
                                aria-label={`Preview draft image ${idx + 1}`}
                                className={`h-9 w-9 shrink-0 overflow-hidden rounded border-2 ${
                                  idx === safeIdx
                                    ? 'border-[#082b70]'
                                    : 'border-slate-200 hover:border-slate-400'
                                }`}
                              >
                                <img
                                  src={u}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#d9232e]">
                      {previewDraft.payload.category}
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold text-[#082b70]">
                      {previewDraft.payload.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {previewDraft.payload.description ||
                        'Quality stationery for everyday use.'}
                    </p>
                    <div className="mt-2">
                      <OfferPriceDisplay
                        mrp={previewDraft.payload.price ?? 0}
                        unit={previewDraft.payload.unit || 'piece'}
                        offerActive={previewDraft.payload.offer_active}
                        offerPrice={previewDraft.payload.offer_price}
                        offerLabel={previewDraft.payload.offer_label}
                        offerEndsAt={previewDraft.payload.offer_ends_at}
                        nowMs={nowMs}
                        size="card"
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                      Stock: {previewDraft.payload.stock_quantity} ·{' '}
                      {previewDraft.payload.availability}
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                Publishing will immediately update the customer stationery page. This
                action is recorded in product history.
              </span>
            </div>

            {publishError && (
              <p role="alert" className="mt-3 text-xs font-semibold text-[#d9232e]">
                {publishError}
              </p>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleCancelDraft}
                className="min-h-[44px] w-full rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-red-50 hover:text-[#d9232e] disabled:opacity-60 sm:min-h-[42px] sm:w-auto"
              >
                Discard draft
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setPreviewDraft(null);
                  showToast('Kept in Drafts — you can publish anytime.');
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#082b70]/35 bg-white px-4 py-2 text-xs font-bold text-[#082b70] transition-colors hover:bg-[#eef4ff] disabled:opacity-60 sm:min-h-[42px] sm:w-auto"
              >
                <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Keep in drafts</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handlePublishDraft}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#082b70] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1455b8] disabled:opacity-60 sm:min-h-[42px] sm:w-auto"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Confirm &amp; Publish</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Crop & Adjust Studio Modal */}
      {editingImageIndex !== null && editorForm.image_urls[editingImageIndex] && (
        <ImageEditorModal
          imageSrc={editorForm.image_urls[editingImageIndex]}
          imageLabel={`photo #${editingImageIndex + 1}`}
          onApply={handleApplyEditedImage}
          onCancel={() => setEditingImageIndex(null)}
        />
      )}

      {/* Change Password Modal (Email OTP) */}
      {showChangePwModal && (
        <PasswordOtpPanel
          asModal
          backendMode={backendMode}
          maskedEmail={maskedEmail}
          onSuccess={handlePasswordChanged}
          onCancel={() => setShowChangePwModal(false)}
        />
      )}

      {/* Manage Sections & Categories Modal */}
      {manageCategoriesOpen && (
        <ManageCategoriesModal
          categories={allCategories}
          products={storeState.products}
          drafts={storeState.drafts}
          onAdd={handleAddCategory}
          onRename={handleRenameCategory}
          onRemove={handleRemoveCategory}
          onClose={() => setManageCategoriesOpen(false)}
        />
      )}

      {/* Toast */}
      {toastEl}
    </div>
  );
};
