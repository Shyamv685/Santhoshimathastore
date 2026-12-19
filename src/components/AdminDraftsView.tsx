import React, { useState } from 'react';
import { BookOpen, Check, FileEdit, Plus, Trash2 } from 'lucide-react';
import { normalizeProductImages, type ProductDraft } from '../utils/stationeryStore';
import { OfferPriceDisplay } from './OfferPriceDisplay';

interface AdminDraftsViewProps {
  drafts: ProductDraft[];
  nowMs: number;
  onAddProduct: () => void;
  onEditDraft: (draft: ProductDraft) => void;
  onReviewDraft: (draft: ProductDraft) => void;
  onDiscardDraft: (draft: ProductDraft) => Promise<void>;
}

function getOperationMeta(op: ProductDraft['operation']): { label: string; className: string } {
  if (op === 'create') {
    return { label: 'New product draft', className: 'text-[#082b70]' };
  }
  if (op === 'update') {
    return { label: 'Update draft', className: 'text-amber-700' };
  }
  return { label: 'Delete draft', className: 'text-[#d9232e]' };
}

export const AdminDraftsView: React.FC<AdminDraftsViewProps> = ({
  drafts,
  nowMs,
  onAddProduct,
  onEditDraft,
  onReviewDraft,
  onDiscardDraft,
}) => {
  const [confirmDiscardId, setConfirmDiscardId] = useState<string | null>(null);
  const [discardingId, setDiscardingId] = useState<string | null>(null);

  const handleConfirmDiscard = async (draft: ProductDraft) => {
    setDiscardingId(draft.id);
    try {
      await onDiscardDraft(draft);
      setConfirmDiscardId(null);
    } finally {
      setDiscardingId(null);
    }
  };

  return (
    <section id="admin-drafts" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
            Private workspace
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#082b70] sm:text-3xl">
            Saved drafts
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Items kept here stay hidden from customers until you review and publish them.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddProduct}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#082b70] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#1455b8] sm:w-auto whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add product</span>
        </button>
      </div>

      {drafts.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-slate-100 text-slate-400">
            <FileEdit className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-base font-bold text-[#082b70]">
            No pending drafts
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 sm:text-sm">
            When adding or editing a product, click <strong>Save as draft</strong> to keep it
            here before publishing to the Stationery Shop.
          </p>
          <button
            type="button"
            onClick={onAddProduct}
            className="mt-5 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#082b70] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1455b8]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create a product draft</span>
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4">
          {drafts.map((draft) => {
            const meta = getOperationMeta(draft.operation);
            const imgs = normalizeProductImages(draft.payload);
            const createdLabel = new Date(draft.created_at).toLocaleString('en-IN', {
              dateStyle: 'medium',
              timeStyle: 'short',
            });
            const isConfirming = confirmDiscardId === draft.id;

            return (
              <article
                key={draft.id}
                className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:p-5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  {draft.operation !== 'delete' && imgs[0] ? (
                    <img
                      src={imgs[0]}
                      alt={draft.product_name}
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 shrink-0 rounded-lg bg-slate-100 object-cover"
                    />
                  ) : (
                    <span
                      className={`grid h-16 w-16 shrink-0 place-items-center rounded-lg ${
                        draft.operation === 'delete'
                          ? 'bg-red-50 text-[#d9232e]'
                          : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {draft.operation === 'delete' ? (
                        <Trash2 className="h-6 w-6" aria-hidden="true" />
                      ) : (
                        <BookOpen className="h-6 w-6" aria-hidden="true" />
                      )}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
                      <span className={`font-extrabold uppercase tracking-wider ${meta.className}`}>
                        {meta.label}
                      </span>
                      <span className="text-slate-400 tabular-nums">Saved {createdLabel}</span>
                    </div>

                    <h2 className="mt-1 truncate font-display text-base font-bold text-[#082b70]">
                      {draft.product_name || draft.payload.name || 'Untitled draft'}
                    </h2>

                    {draft.operation === 'delete' ? (
                      <p className="mt-1 text-xs text-slate-600">
                        This product will be removed from the Stationery Shop once published.
                      </p>
                    ) : (
                      <div className="mt-1 space-y-1">
                        <p className="text-xs text-slate-500">
                          {draft.payload.category} · Stock: {draft.payload.stock_quantity} ·{' '}
                          {draft.payload.availability}
                          {imgs.length > 1 ? ` · ${imgs.length} photos` : ''}
                        </p>
                        <div className="w-fit">
                          <OfferPriceDisplay
                            mrp={draft.payload.price ?? 0}
                            unit={draft.payload.unit || 'piece'}
                            offerActive={draft.payload.offer_active}
                            offerPrice={draft.payload.offer_price}
                            offerLabel={draft.payload.offer_label}
                            offerEndsAt={draft.payload.offer_ends_at}
                            nowMs={nowMs}
                            size="card"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscardId(null)}
                        className="min-h-[38px] rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        disabled={discardingId === draft.id}
                        onClick={() => void handleConfirmDiscard(draft)}
                        className="min-h-[38px] rounded-lg bg-[#d9232e] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b91c27] disabled:opacity-60"
                      >
                        {discardingId === draft.id ? 'Removing…' : 'Confirm discard'}
                      </button>
                    </>
                  ) : (
                    <>
                      {draft.operation !== 'delete' && (
                        <button
                          type="button"
                          onClick={() => onEditDraft(draft)}
                          className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                        >
                          Edit draft
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onReviewDraft(draft)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#082b70] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1455b8]"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Review &amp; publish</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscardId(draft.id)}
                        aria-label={`Discard draft for ${draft.product_name}`}
                        className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#d34d4d] transition-colors hover:border-red-200 hover:bg-red-50"
                      >
                        Discard
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
