import React, { useState } from 'react';
import { Check, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import { STATIONERY_CATEGORIES, type StationeryProduct } from '../data/storeData';
import type { ProductDraft } from '../utils/stationeryStore';

interface ManageCategoriesModalProps {
  categories: string[];
  products: StationeryProduct[];
  drafts: ProductDraft[];
  onAdd: (name: string) => void;
  onRename: (oldName: string, newName: string) => void;
  onRemove: (name: string) => void;
  onClose: () => void;
}

export const ManageCategoriesModal: React.FC<ManageCategoriesModalProps> = ({
  categories,
  products,
  drafts,
  onAdd,
  onRename,
  onRemove,
  onClose,
}) => {
  const [newName, setNewName] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmDeleteCategory, setConfirmDeleteCategory] = useState<string | null>(null);
  const [blockedDelete, setBlockedDelete] = useState<{ name: string; message: string } | null>(null);
  const [error, setError] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBlockedDelete(null);
    setConfirmDeleteCategory(null);
    try {
      onAdd(newName);
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add section');
    }
  };

  const handleSaveRename = (oldName: string) => {
    setError('');
    setBlockedDelete(null);
    setConfirmDeleteCategory(null);
    try {
      onRename(oldName, editValue);
      setEditingCategory(null);
      setEditValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename section');
    }
  };

  const handleConfirmDelete = (name: string) => {
    setError('');
    setBlockedDelete(null);
    try {
      onRemove(name);
      setConfirmDeleteCategory(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete section';
      setConfirmDeleteCategory(null);
      setBlockedDelete({ name, message: msg });
    }
  };

  const handleDeleteClick = (cat: string, inUse: boolean, message: string) => {
    setError('');
    setEditingCategory(null);
    setEditValue('');
    if (inUse) {
      setConfirmDeleteCategory(null);
      setBlockedDelete((prev) => (prev?.name === cat ? null : { name: cat, message }));
      return;
    }
    setBlockedDelete(null);
    setConfirmDeleteCategory((prev) => (prev === cat ? null : cat));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-categories-title"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#d9232e]">
              Store organization
            </p>
            <h2
              id="manage-categories-title"
              className="mt-0.5 font-display text-xl font-extrabold text-[#082b70]"
            >
              Manage sections &amp; categories
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Add, rename, or delete sections like <strong>Gifts</strong>, <strong>Toys</strong>,
              or <strong>Festival Combos</strong>. Empty sections can be deleted anytime;
              sections with published products appear automatically on the shop page.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manage sections dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Add new category form */}
        <form onSubmit={handleAdd} className="mt-5 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (error) setError('');
            }}
            maxLength={60}
            placeholder="e.g. Gifts, Photo Frames, Toys…"
            aria-label="New section or category name"
            className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
          />
          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#082b70] px-4 text-xs font-bold text-white transition-colors hover:bg-[#1455b8] whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            <span>Add section</span>
          </button>
        </form>

        {error && (
          <p role="alert" className="mt-2.5 text-xs font-semibold text-[#d9232e]">
            {error}
          </p>
        )}

        {/* Section list */}
        <div className="mt-5 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {categories.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-500">
              No sections yet. Add a section above to get started.
            </p>
          ) : (
            categories.map((cat) => {
              const key = cat.toLowerCase();
              const productCount = products.filter(
                (p) => p.category.trim().toLowerCase() === key
              ).length;
              const draftCount = drafts.filter(
                (d) =>
                  d.status === 'pending' &&
                  typeof d.payload.category === 'string' &&
                  d.payload.category.trim().toLowerCase() === key
              ).length;
              const isDefault = (STATIONERY_CATEGORIES as readonly string[]).some(
                (c) => c.toLowerCase() === key
              );
              const isEditing = editingCategory === cat;
              const isConfirmingDelete = confirmDeleteCategory === cat;
              const inUse = productCount > 0 || draftCount > 0;
              const blockedMessage =
                productCount > 0
                  ? `Cannot delete "${cat}" because ${productCount} published product${productCount === 1 ? ' uses' : 's use'} it. Move or rename those products first.`
                  : `Cannot delete "${cat}" because ${draftCount} pending draft${draftCount === 1 ? ' uses' : 's use'} it. Update or discard those drafts first.`;
              const showBlockedNotice = blockedDelete?.name === cat;

              return (
                <div key={cat} className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2.5">
                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          maxLength={60}
                          autoFocus
                          aria-label={`Rename ${cat}`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveRename(cat);
                            } else if (e.key === 'Escape') {
                              setEditingCategory(null);
                              setEditValue('');
                            }
                          }}
                          className="h-8 flex-1 rounded-md border border-[#1455b8] px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1455b8]/20"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRename(cat)}
                          aria-label="Save section name"
                          className="flex h-8 w-8 items-center justify-center rounded-md bg-[#082b70] text-white hover:bg-[#1455b8]"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCategory(null);
                            setEditValue('');
                          }}
                          aria-label="Cancel rename"
                          className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-600 hover:bg-slate-200"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{cat}</p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {productCount} item{productCount === 1 ? '' : 's'}
                            {draftCount > 0
                              ? ` · ${draftCount} draft${draftCount === 1 ? '' : 's'}`
                              : ''}
                            {isDefault ? ' · Default' : ' · Custom'}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isConfirmingDelete ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleConfirmDelete(cat)}
                                aria-label={`Confirm delete ${cat}`}
                                className="inline-flex h-8 items-center gap-1 rounded-md bg-[#d9232e] px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-red-700"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCategory(null)}
                                aria-label={`Cancel delete ${cat}`}
                                className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategory(cat);
                                  setEditValue(cat);
                                  setConfirmDeleteCategory(null);
                                  setBlockedDelete(null);
                                  setError('');
                                }}
                                aria-label={`Rename ${cat}`}
                                title={`Rename ${cat}`}
                                className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#082b70]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteClick(cat, inUse, blockedMessage)}
                                aria-label={`Delete ${cat}`}
                                title={
                                  inUse
                                    ? 'Move or remove items in this section before deleting'
                                    : `Delete ${cat}`
                                }
                                className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                                  inUse
                                    ? 'border-slate-200 bg-slate-50 text-slate-400 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700'
                                    : 'border-slate-200 bg-white text-[#d34d4d] hover:border-red-200 hover:bg-red-50'
                                }`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  {showBlockedNotice && (
                    <p
                      role="alert"
                      className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-amber-900"
                    >
                      {blockedDelete.message}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
