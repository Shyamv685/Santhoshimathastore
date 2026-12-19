import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import {
  DEFAULT_OFFER_LABEL,
  formatDealAmount,
  getOfferDiscountPercent,
  getOfferTimeRemaining,
  isOfferLive,
} from '../utils/stationeryStore';

/**
 * Ticks every second only when `enabled` is true so pages with no timed offers
 * avoid unnecessary re-renders while active countdowns auto-expire on the exact second.
 */
export function useLiveNow(enabled: boolean): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [enabled]);
  return nowMs;
}

interface OfferPriceDisplayProps {
  mrp: number;
  unit: string;
  offerActive?: boolean;
  offerPrice?: number | null;
  offerLabel?: string | null;
  offerEndsAt?: string | null;
  nowMs?: number;
  size?: 'card' | 'detail';
  showUnit?: boolean;
}

export const OfferPriceDisplay: React.FC<OfferPriceDisplayProps> = ({
  mrp,
  unit,
  offerActive,
  offerPrice,
  offerLabel,
  offerEndsAt,
  nowMs = Date.now(),
  size = 'detail',
  showUnit = true,
}) => {
  const live = isOfferLive(
    {
      price: mrp,
      offer_active: offerActive,
      offer_price: offerPrice,
      offer_ends_at: offerEndsAt,
    },
    nowMs
  );

  if (!live || offerPrice === null || offerPrice === undefined) {
    return (
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={`font-display font-extrabold text-[#082b70] tabular-nums ${
            size === 'detail' ? 'text-3xl' : 'text-lg'
          }`}
        >
          <span className={size === 'detail' ? 'mr-0.5 align-top text-base font-bold' : ''}>
            ₹
          </span>
          {formatDealAmount(mrp)}
        </span>
        {showUnit && (
          <span className={size === 'detail' ? 'text-sm text-slate-500' : 'text-xs text-slate-500'}>
            per {unit}
          </span>
        )}
      </div>
    );
  }

  const discountPct = getOfferDiscountPercent(mrp, offerPrice);
  const label = (offerLabel || DEFAULT_OFFER_LABEL).trim();
  const remaining = getOfferTimeRemaining(offerEndsAt, nowMs);

  return (
    <div className="flex flex-col items-start">
      {/* Amazon-style crimson deal tag */}
      <span
        className={`inline-block rounded bg-[#cc0c39] font-bold tracking-tight text-white ${
          size === 'detail' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10px]'
        }`}
      >
        {label}
      </span>

      {/* -XX% ₹Price row */}
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span
          className={`font-medium text-[#cc0c39] tabular-nums ${
            size === 'detail' ? 'text-2xl' : 'text-base'
          }`}
        >
          -{discountPct}%
        </span>
        <span
          className={`font-display font-extrabold leading-none text-slate-900 tabular-nums ${
            size === 'detail' ? 'text-3xl' : 'text-xl'
          }`}
        >
          <sup
            className={`mr-0.5 font-semibold ${
              size === 'detail' ? 'text-sm' : 'text-[11px]'
            }`}
          >
            ₹
          </sup>
          {formatDealAmount(offerPrice)}
        </span>
        {showUnit && (
          <span className={size === 'detail' ? 'text-sm text-slate-500' : 'text-[11px] text-slate-500'}>
            / {unit}
          </span>
        )}
      </div>

      {/* M.R.P. strikethrough */}
      <p
        className={`mt-0.5 text-slate-500 tabular-nums ${
          size === 'detail' ? 'text-xs' : 'text-[11px]'
        }`}
      >
        M.R.P.:{' '}
        <span className="line-through">₹{formatDealAmount(mrp)}</span>
      </p>

      {/* Auto-end countdown timer when scheduled */}
      {remaining && !remaining.expired && (
        <p
          className={`mt-1 inline-flex items-center gap-1 font-semibold text-[#b80b34] tabular-nums ${
            size === 'detail' ? 'text-xs' : 'text-[11px]'
          }`}
        >
          <Clock className={size === 'detail' ? 'h-3.5 w-3.5' : 'h-3 w-3'} aria-hidden="true" />
          <span>Ends in {remaining.text}</span>
        </p>
      )}
    </div>
  );
};
