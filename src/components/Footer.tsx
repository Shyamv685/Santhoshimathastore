import React from 'react';
import { STORE_INFO } from '../data/storeData';

export const Footer: React.FC = () => {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-[#061d4d] text-slate-300">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] pr-20 pt-6 text-xs sm:flex-row sm:items-center sm:px-6 sm:pr-24 sm:text-[13px] lg:px-8 lg:pr-24">
        <p className="flex items-center gap-2.5">
          <img
            src={STORE_INFO.logoUrl}
            alt="Santhoshi Matha Store Logo"
            width={40}
            height={32}
            className="h-8 w-10 shrink-0 rounded-lg bg-white p-0.5 object-contain object-center ring-1 ring-white/30"
          />
          <span>
            &copy; {year}{' '}
            <strong className="font-semibold text-white">{STORE_INFO.name}</strong>. All
            rights reserved.
          </span>
        </p>
        <p className="text-slate-300">{STORE_INFO.tagline}</p>
      </div>
    </footer>
  );
};
