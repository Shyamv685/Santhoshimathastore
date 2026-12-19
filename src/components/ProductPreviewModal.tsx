import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  X,
  ZoomIn,
} from 'lucide-react';
import { STORE_INFO, type StationeryProduct } from '../data/storeData';
import {
  formatINR,
  getOfferDiscountPercent,
  isOfferLive,
  normalizeProductImages,
} from '../utils/stationeryStore';
import { OfferPriceDisplay, useLiveNow } from './OfferPriceDisplay';

interface ProductPreviewModalProps {
  product: StationeryProduct;
  initialIndex?: number;
  onClose: () => void;
}

export const ProductPreviewModal: React.FC<ProductPreviewModalProps> = ({
  product,
  initialIndex = 0,
  onClose,
}) => {
  const images = normalizeProductImages(product);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1))
  );
  const [zoomActive, setZoomActive] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({
    x: 50,
    y: 50,
  });

  const touchStartXRef = React.useRef<number | null>(null);

  useEffect(() => {
    setActiveIndex(Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1)));
  }, [product.id, initialIndex, images.length]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (images.length > 1 && e.key === 'ArrowLeft') {
        setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (images.length > 1 && e.key === 'ArrowRight') {
        setActiveIndex((prev) => (prev + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [images.length, onClose]);

  const activeImage = images[activeIndex] ?? null;

  const statusTone =
    product.availability === 'Available'
      ? 'text-[#148357]'
      : product.availability === 'Out of Stock'
        ? 'text-[#d64a43]'
        : 'text-[#a87813]';

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setZoomOrigin({ x, y });
  };

  const hasTimedOffer = Boolean(product.offer_active && product.offer_ends_at);
  const nowMs = useLiveNow(hasTimedOffer);
  const dealLive = isOfferLive(product, nowMs);

  const whatsappMessage =
    dealLive && typeof product.offer_price === 'number'
      ? `Hello, I would like to enquire about "${product.name}" at the offer price of ${formatINR(
          product.offer_price
        )} (${getOfferDiscountPercent(product.price, product.offer_price)}% off M.R.P. ${formatINR(
          product.price
        )}) per ${product.unit}.`
      : `Hello, I would like to enquire about "${product.name}" (${formatINR(
          product.price
        )} per ${product.unit}).`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-preview-title"
      className="animate-backdrop-fade fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/65 p-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-pop my-auto w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-6">
          <p className="text-xs font-medium text-slate-500">
            {product.category}
            {images.length > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                <span className="tabular-nums">
                  {images.length} photo{images.length === 1 ? '' : 's'}
                </span>
              </>
            )}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product preview"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Amazon-style Gallery + Product Info Split */}
        <div className="grid grid-cols-1 items-stretch gap-6 p-4 sm:p-6 md:grid-cols-12">
          {/* Left: Gallery */}
          <div className="flex flex-col gap-3 md:col-span-7 md:flex-row">
            {/* Desktop vertical thumbnail strip (Amazon layout) */}
            {images.length > 1 && (
              <div
                aria-label="Product image thumbnails"
                className="order-2 flex gap-2 overflow-x-auto pb-1 md:order-1 md:w-16 md:shrink-0 md:flex-col md:overflow-y-auto md:overflow-x-visible md:pb-0 md:max-h-[420px]"
              >
                {images.map((url, idx) => {
                  const selected = idx === activeIndex;
                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      aria-label={`View image ${idx + 1} of ${images.length}`}
                      aria-current={selected ? 'true' : undefined}
                      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-slate-50 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] ${
                        selected
                          ? 'border-[#082b70] shadow-sm'
                          : 'border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <img
                        src={url}
                        alt={`${product.name} thumbnail ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Main zoomable preview image */}
            <div className="relative order-1 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 md:order-2">
              {activeImage ? (
                <div
                  className="relative flex aspect-square w-full cursor-zoom-in items-center justify-center overflow-hidden bg-white sm:aspect-[4/3] md:h-[420px] md:aspect-auto"
                  onMouseEnter={() => setZoomActive(true)}
                  onMouseLeave={() => setZoomActive(false)}
                  onMouseMove={handleMouseMove}
                  onTouchStart={(e) => {
                    touchStartXRef.current = e.touches[0].clientX;
                  }}
                  onTouchEnd={(e) => {
                    if (images.length > 1 && touchStartXRef.current !== null) {
                      const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
                      if (Math.abs(deltaX) > 40) {
                        const step = deltaX < 0 ? 1 : -1;
                        setActiveIndex((prev) => (prev + step + images.length) % images.length);
                      }
                    }
                    touchStartXRef.current = null;
                  }}
                >
                  <img
                    src={activeImage}
                    alt={`${product.name} preview ${activeIndex + 1}`}
                    referrerPolicy="no-referrer"
                    style={
                      zoomActive
                        ? {
                            transform: 'scale(2.15)',
                            transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                          }
                        : undefined
                    }
                    className="h-full w-full object-contain transition-transform duration-150 ease-out"
                  />

                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-3 right-3 hidden items-center gap-1 rounded-md bg-slate-900/70 px-2 py-1 text-[11px] font-medium text-white md:inline-flex"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                    <span>Hover to zoom</span>
                  </span>
                </div>
              ) : (
                <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-slate-50 text-slate-400 md:h-[420px] md:aspect-auto">
                  <BookOpen className="h-12 w-12" aria-hidden="true" />
                  <span className="text-xs font-medium text-slate-500">
                    No photo uploaded yet
                  </span>
                </div>
              )}

              {/* Prev / Next arrows & counter */}
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + images.length) % images.length)
                    }
                    aria-label="Previous image"
                    className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#082b70] shadow-md ring-1 ring-slate-200 transition-colors hover:bg-white"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((prev) => (prev + 1) % images.length)
                    }
                    aria-label="Next image"
                    className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#082b70] shadow-md ring-1 ring-slate-200 transition-colors hover:bg-white"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <span className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-slate-900/70 px-2 py-1 text-[11px] font-semibold text-white tabular-nums">
                    {activeIndex + 1} / {images.length}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Right: Contiguous Product Info */}
          <div className="flex flex-col md:col-span-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#d9232e]">
              {product.category}
            </p>
            <h2
              id="product-preview-title"
              className="mt-1.5 font-display text-2xl font-extrabold leading-tight tracking-tight text-[#082b70]"
            >
              {product.name}
            </h2>

            <div className="mt-4 border-y border-slate-100 py-3.5">
              <OfferPriceDisplay
                mrp={product.price}
                unit={product.unit}
                offerActive={product.offer_active}
                offerPrice={product.offer_price}
                offerLabel={product.offer_label}
                offerEndsAt={product.offer_ends_at}
                nowMs={nowMs}
                size="detail"
              />
            </div>

            <div className="mt-3.5 flex items-center gap-2 text-sm">
              <span className={`font-bold ${statusTone}`}>{product.availability}</span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-600 tabular-nums">
                {product.stock_quantity} in stock
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {product.description || 'Quality stationery for everyday use.'}
            </p>

            <div className="mt-auto pt-6">
              <a
                href={`${STORE_INFO.whatsappBaseUrl}?text=${encodeURIComponent(
                  whatsappMessage
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#082b70] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1455b8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
              >
                <span>Enquire on WhatsApp</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <p className="mt-2.5 text-center text-[11px] text-slate-500">
                Available at {STORE_INFO.name}, {STORE_INFO.locality}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
