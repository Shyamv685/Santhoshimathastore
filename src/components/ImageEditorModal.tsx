import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  X,
  ZoomIn,
} from 'lucide-react';
import { canvasToImageFile, loadImageElement } from '../utils/imageProcessing';

interface ImageEditorModalProps {
  imageSrc: string;
  imageLabel?: string;
  onApply: (result: { dataUrl: string; file: File }) => Promise<void> | void;
  onCancel: () => void;
}

type AspectPresetId = 'free' | '1:1' | '4:3' | '3:4' | '16:9';

interface CropRect {
  x: number; // normalized 0..1 relative to canvas viewport
  y: number;
  w: number;
  h: number;
}

interface EditorAdjustments {
  rotation: number; // 0, 90, 180, 270
  straighten: number; // -45..45
  flipH: boolean;
  flipV: boolean;
  zoom: number; // 1..3
  brightness: number; // 50..150
  contrast: number; // 50..150
  saturation: number; // 0..200
  warmth: number; // 0..60 (sepia %)
}

const DEFAULT_ADJUSTMENTS: EditorAdjustments = {
  rotation: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  zoom: 1,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
};

const ASPECT_OPTIONS: { id: AspectPresetId; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
];

const FILTER_PRESETS: {
  label: string;
  values: Pick<EditorAdjustments, 'brightness' | 'contrast' | 'saturation' | 'warmth'>;
}[] = [
  { label: 'Original', values: { brightness: 100, contrast: 100, saturation: 100, warmth: 0 } },
  { label: 'Bright', values: { brightness: 114, contrast: 104, saturation: 106, warmth: 0 } },
  { label: 'Crisp', values: { brightness: 105, contrast: 118, saturation: 112, warmth: 0 } },
  { label: 'Warm', values: { brightness: 106, contrast: 104, saturation: 110, warmth: 24 } },
  { label: 'B&W', values: { brightness: 104, contrast: 116, saturation: 0, warmth: 0 } },
];

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const MIN_CROP_SIZE = 0.12;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  imageSrc,
  imageLabel = 'Product image',
  onApply,
  onCancel,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const [imgReady, setImgReady] = useState(false);
  const [imgError, setImgError] = useState('');
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'crop' | 'adjust'>('crop');
  const [aspectId, setAspectId] = useState<AspectPresetId>('free');
  const [adjustments, setAdjustments] = useState<EditorAdjustments>(DEFAULT_ADJUSTMENTS);
  const [crop, setCrop] = useState<CropRect>({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [baseSize, setBaseSize] = useState<{ w: number; h: number }>({ w: 800, h: 600 });

  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: CropRect;
    stageRect: DOMRect;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setImgReady(false);
    setImgError('');
    loadImageElement(imageSrc)
      .then((img) => {
        if (!active) return;
        loadedImgRef.current = img;
        setImgReady(true);
      })
      .catch(() => {
        if (!active) return;
        setImgError(
          'Unable to load this image for editing. Try uploading the JPG, PNG, or WebP file directly.'
        );
      });
    return () => {
      active = false;
    };
  }, [imageSrc]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const filterString = useMemo(
    () =>
      `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturation}%) sepia(${adjustments.warmth}%)`,
    [
      adjustments.brightness,
      adjustments.contrast,
      adjustments.saturation,
      adjustments.warmth,
    ]
  );

  // Computes oriented canvas dimensions that fit the rotated image cleanly
  const computeStageDimensions = useCallback(
    (img: HTMLImageElement, adj: EditorAdjustments) => {
      const quarterTurn = adj.rotation === 90 || adj.rotation === 270;
      const rw = quarterTurn ? img.naturalHeight : img.naturalWidth;
      const rh = quarterTurn ? img.naturalWidth : img.naturalHeight;
      const maxEdge = 1200;
      const scale = Math.min(1, maxEdge / Math.max(rw, rh));
      return {
        w: Math.max(1, Math.round(rw * scale)),
        h: Math.max(1, Math.round(rh * scale)),
      };
    },
    []
  );

  // Draws the transformed full image onto a target canvas
  const drawTransformedImage = useCallback(
    (
      canvas: HTMLCanvasElement,
      img: HTMLImageElement,
      adj: EditorAdjustments,
      cssFilter: string
    ) => {
      const dims = computeStageDimensions(img, adj);
      if (canvas.width !== dims.w) canvas.width = dims.w;
      if (canvas.height !== dims.h) canvas.height = dims.h;

      const ctx = canvas.getContext('2d');
      if (!ctx) return dims;

      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, dims.w, dims.h);
      ctx.filter = cssFilter;

      const quarterTurn = adj.rotation === 90 || adj.rotation === 270;
      const fitScale = Math.min(
        dims.w / (quarterTurn ? img.naturalHeight : img.naturalWidth),
        dims.h / (quarterTurn ? img.naturalWidth : img.naturalHeight)
      );
      const drawW = img.naturalWidth * fitScale * adj.zoom;
      const drawH = img.naturalHeight * fitScale * adj.zoom;
      const totalRad = ((adj.rotation + adj.straighten) * Math.PI) / 180;

      ctx.translate(dims.w / 2, dims.h / 2);
      ctx.rotate(totalRad);
      ctx.scale(adj.flipH ? -1 : 1, adj.flipV ? -1 : 1);
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      return dims;
    },
    [computeStageDimensions]
  );

  useEffect(() => {
    const img = loadedImgRef.current;
    const canvas = previewCanvasRef.current;
    if (!imgReady || !img || !canvas) return;
    const dims = drawTransformedImage(canvas, img, adjustments, filterString);
    setBaseSize(dims);
  }, [imgReady, adjustments, filterString, drawTransformedImage]);

  const applyAspectPreset = (id: AspectPresetId) => {
    setAspectId(id);
    const preset = ASPECT_OPTIONS.find((o) => o.id === id);
    if (!preset || !preset.ratio) {
      setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
      return;
    }
    const stageAspect = baseSize.w / Math.max(1, baseSize.h);
    // crop.w / crop.h in pixels = (cw * baseSize.w) / (ch * baseSize.h) = preset.ratio
    const targetNormRatio = preset.ratio / stageAspect;
    let w = 0.86;
    let h = w / targetNormRatio;
    if (h > 0.86) {
      h = 0.86;
      w = h * targetNormRatio;
    }
    setCrop({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      w,
      h,
    });
  };

  const handlePointerDown = (mode: DragMode) => (e: React.PointerEvent) => {
    if (!stageRef.current || !mode) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
      stageRect: stageRef.current.getBoundingClientRect(),
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !drag.mode) return;
    const dx = (e.clientX - drag.startX) / Math.max(1, drag.stageRect.width);
    const dy = (e.clientY - drag.startY) / Math.max(1, drag.stageRect.height);
    const s = drag.startCrop;

    if (drag.mode === 'move') {
      setCrop({
        x: clamp(s.x + dx, 0, 1 - s.w),
        y: clamp(s.y + dy, 0, 1 - s.h),
        w: s.w,
        h: s.h,
      });
      return;
    }

    const activePreset = ASPECT_OPTIONS.find((o) => o.id === aspectId);
    const stageAspect = baseSize.w / Math.max(1, baseSize.h);
    const lockedNormRatio = activePreset?.ratio ? activePreset.ratio / stageAspect : null;

    let x = s.x;
    let y = s.y;
    let w = s.w;
    let h = s.h;

    if (drag.mode === 'se') {
      w = clamp(s.w + dx, MIN_CROP_SIZE, 1 - s.x);
      h = lockedNormRatio ? w / lockedNormRatio : clamp(s.h + dy, MIN_CROP_SIZE, 1 - s.y);
      if (lockedNormRatio && s.y + h > 1) {
        h = 1 - s.y;
        w = h * lockedNormRatio;
      }
      if (lockedNormRatio && (w < MIN_CROP_SIZE || h < MIN_CROP_SIZE)) return;
    } else if (drag.mode === 'sw') {
      const right = s.x + s.w;
      w = clamp(s.w - dx, MIN_CROP_SIZE, right);
      h = lockedNormRatio ? w / lockedNormRatio : clamp(s.h + dy, MIN_CROP_SIZE, 1 - s.y);
      if (lockedNormRatio && s.y + h > 1) {
        h = 1 - s.y;
        w = h * lockedNormRatio;
      }
      if (lockedNormRatio && (w < MIN_CROP_SIZE || h < MIN_CROP_SIZE)) return;
      x = right - w;
    } else if (drag.mode === 'ne') {
      const bottom = s.y + s.h;
      w = clamp(s.w + dx, MIN_CROP_SIZE, 1 - s.x);
      h = lockedNormRatio ? w / lockedNormRatio : clamp(s.h - dy, MIN_CROP_SIZE, bottom);
      if (lockedNormRatio && bottom - h < 0) {
        h = bottom;
        w = h * lockedNormRatio;
      }
      if (lockedNormRatio && (w < MIN_CROP_SIZE || h < MIN_CROP_SIZE)) return;
      y = bottom - h;
    } else if (drag.mode === 'nw') {
      const right = s.x + s.w;
      const bottom = s.y + s.h;
      w = clamp(s.w - dx, MIN_CROP_SIZE, right);
      h = lockedNormRatio ? w / lockedNormRatio : clamp(s.h - dy, MIN_CROP_SIZE, bottom);
      if (lockedNormRatio && bottom - h < 0) {
        h = bottom;
        w = h * lockedNormRatio;
      }
      if (lockedNormRatio && (w < MIN_CROP_SIZE || h < MIN_CROP_SIZE)) return;
      x = right - w;
      y = bottom - h;
    }

    setCrop({
      x: clamp(x, 0, 1 - MIN_CROP_SIZE),
      y: clamp(y, 0, 1 - MIN_CROP_SIZE),
      w: clamp(w, MIN_CROP_SIZE, 1 - x),
      h: clamp(h, MIN_CROP_SIZE, 1 - y),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const outputDimensions = {
    w: Math.max(1, Math.round(crop.w * baseSize.w)),
    h: Math.max(1, Math.round(crop.h * baseSize.h)),
  };

  const handleResetAll = () => {
    setAdjustments(DEFAULT_ADJUSTMENTS);
    setAspectId('free');
    setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  };

  const handleApply = async () => {
    const img = loadedImgRef.current;
    if (!img) return;
    setImgError('');
    setSaving(true);
    try {
      const sourceCanvas = document.createElement('canvas');
      const dims = drawTransformedImage(sourceCanvas, img, adjustments, filterString);

      const sx = clamp(Math.round(crop.x * dims.w), 0, dims.w - 1);
      const sy = clamp(Math.round(crop.y * dims.h), 0, dims.h - 1);
      const sw = clamp(Math.round(crop.w * dims.w), 1, dims.w - sx);
      const sh = clamp(Math.round(crop.h * dims.h), 1, dims.h - sy);

      const outMaxEdge = 1000;
      const outScale = Math.min(1, outMaxEdge / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * outScale));
      const outH = Math.max(1, Math.round(sh * outScale));

      const outputCanvas = document.createElement('canvas');
      outputCanvas.width = outW;
      outputCanvas.height = outH;
      const outCtx = outputCanvas.getContext('2d');
      if (!outCtx) throw new Error('Could not prepare output canvas');
      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, outW, outH);
      outCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

      const result = await canvasToImageFile(outputCanvas, 'edited-product', 0.84);
      await onApply(result);
    } catch (err) {
      const message =
        err instanceof Error && /tainted|security/i.test(err.message)
          ? 'This external image blocks browser editing. Please upload the image file directly to crop or adjust it.'
          : err instanceof Error
            ? err.message
            : 'Could not save edited image.';
      setImgError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-editor-title"
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-950/75 p-2 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel();
      }}
    >
      <div className="my-auto flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#d9232e]">
              Image studio
            </p>
            <h2
              id="image-editor-title"
              className="truncate font-display text-lg font-extrabold text-[#082b70]"
            >
              Edit {imageLabel}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-xs font-medium text-slate-500 tabular-nums sm:inline">
              Output {outputDimensions.w} × {outputDimensions.h} px
            </span>
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              aria-label="Close image editor"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Interactive Canvas Stage */}
          <div className="flex flex-col items-center justify-center bg-slate-900 p-4 sm:p-6 lg:col-span-7">
            {!imgReady && !imgError && (
              <div className="grid h-72 w-full place-items-center text-sm text-slate-300">
                Loading image…
              </div>
            )}

            {imgReady && (
              <div
                ref={stageRef}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative w-full max-w-[440px] touch-none select-none overflow-hidden rounded-lg bg-slate-800 shadow-inner"
                style={{
                  aspectRatio: `${baseSize.w} / ${baseSize.h}`,
                  maxHeight: '55vh',
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  className="block h-full w-full object-contain"
                />

                {/* Darkened overlay outside crop rectangle using 4 panels */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 bg-slate-950/60"
                  style={{ height: `${crop.y * 100}%` }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/60"
                  style={{ height: `${(1 - crop.y - crop.h) * 100}%` }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 bg-slate-950/60"
                  style={{
                    top: `${crop.y * 100}%`,
                    height: `${crop.h * 100}%`,
                    width: `${crop.x * 100}%`,
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 bg-slate-950/60"
                  style={{
                    top: `${crop.y * 100}%`,
                    height: `${crop.h * 100}%`,
                    width: `${(1 - crop.x - crop.w) * 100}%`,
                  }}
                />

                {/* Draggable Crop Box */}
                <div
                  role="application"
                  aria-label="Crop frame. Drag to move or drag corners to resize."
                  onPointerDown={handlePointerDown('move')}
                  className="absolute cursor-move border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                >
                  {/* Rule-of-thirds guides */}
                  <div className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-white/40" />
                  <div className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-white/40" />
                  <div className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-white/40" />
                  <div className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-white/40" />

                  {/* Corner Handles */}
                  <button
                    type="button"
                    aria-label="Resize crop from top left"
                    onPointerDown={handlePointerDown('nw')}
                    className="absolute -left-2 -top-2 h-5 w-5 cursor-nwse-resize rounded-sm border-2 border-white bg-[#082b70] shadow"
                  />
                  <button
                    type="button"
                    aria-label="Resize crop from top right"
                    onPointerDown={handlePointerDown('ne')}
                    className="absolute -right-2 -top-2 h-5 w-5 cursor-nesw-resize rounded-sm border-2 border-white bg-[#082b70] shadow"
                  />
                  <button
                    type="button"
                    aria-label="Resize crop from bottom left"
                    onPointerDown={handlePointerDown('sw')}
                    className="absolute -bottom-2 -left-2 h-5 w-5 cursor-nesw-resize rounded-sm border-2 border-white bg-[#082b70] shadow"
                  />
                  <button
                    type="button"
                    aria-label="Resize crop from bottom right"
                    onPointerDown={handlePointerDown('se')}
                    className="absolute -bottom-2 -right-2 h-5 w-5 cursor-nwse-resize rounded-sm border-2 border-white bg-[#082b70] shadow"
                  />
                </div>
              </div>
            )}

            <p className="mt-3 text-center text-[11px] text-slate-300 sm:hidden tabular-nums">
              Output {outputDimensions.w} × {outputDimensions.h} px · Drag corners to crop
            </p>
            <p className="mt-3 hidden text-center text-[11px] text-slate-400 sm:block">
              Drag inside the box to reposition · Drag white corners to crop
            </p>
          </div>

          {/* Controls Panel */}
          <div className="flex flex-col border-t border-slate-200 bg-white lg:col-span-5 lg:border-l lg:border-t-0">
            {/* Mode Tabs */}
            <div className="flex border-b border-slate-200 p-2">
              <button
                type="button"
                onClick={() => setActiveTab('crop')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
                  activeTab === 'crop'
                    ? 'bg-[#082b70] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Crop &amp; Rotate</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('adjust')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
                  activeTab === 'adjust'
                    ? 'bg-[#082b70] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Adjust</span>
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
              {activeTab === 'crop' ? (
                <>
                  {/* Aspect Ratio */}
                  <div>
                    <span className="block text-xs font-bold text-slate-700">
                      Aspect ratio
                    </span>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {ASPECT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => applyAspectPreset(opt.id)}
                          className={`min-h-[38px] rounded-lg border text-xs font-semibold transition-colors ${
                            aspectId === opt.id
                              ? 'border-[#082b70] bg-[#eef4ff] text-[#082b70]'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Zoom */}
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="img-zoom"
                        className="flex items-center gap-1.5 font-bold text-slate-700"
                      >
                        <ZoomIn className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                        <span>Zoom</span>
                      </label>
                      <span className="font-semibold text-slate-600 tabular-nums">
                        {adjustments.zoom.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      id="img-zoom"
                      type="range"
                      min="1"
                      max="3"
                      step="0.05"
                      value={adjustments.zoom}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          zoom: Number(e.target.value),
                        }))
                      }
                      className="mt-2 h-2 w-full cursor-pointer accent-[#082b70]"
                    />
                  </div>

                  {/* Rotate & Flip */}
                  <div>
                    <span className="block text-xs font-bold text-slate-700">
                      Rotate &amp; flip
                    </span>
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustments((prev) => ({
                            ...prev,
                            rotation: (prev.rotation + 270) % 360,
                          }))
                        }
                        aria-label="Rotate left 90 degrees"
                        className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-lg border border-slate-200 text-[10px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        <span>Left</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustments((prev) => ({
                            ...prev,
                            rotation: (prev.rotation + 90) % 360,
                          }))
                        }
                        aria-label="Rotate right 90 degrees"
                        className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-lg border border-slate-200 text-[10px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <RotateCw className="h-4 w-4" aria-hidden="true" />
                        <span>Right</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustments((prev) => ({ ...prev, flipH: !prev.flipH }))
                        }
                        aria-pressed={adjustments.flipH}
                        aria-label="Flip horizontally"
                        className={`flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-lg border text-[10px] font-semibold transition-colors ${
                          adjustments.flipH
                            ? 'border-[#082b70] bg-[#eef4ff] text-[#082b70]'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <FlipHorizontal2 className="h-4 w-4" aria-hidden="true" />
                        <span>Flip H</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustments((prev) => ({ ...prev, flipV: !prev.flipV }))
                        }
                        aria-pressed={adjustments.flipV}
                        aria-label="Flip vertically"
                        className={`flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-lg border text-[10px] font-semibold transition-colors ${
                          adjustments.flipV
                            ? 'border-[#082b70] bg-[#eef4ff] text-[#082b70]'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <FlipVertical2 className="h-4 w-4" aria-hidden="true" />
                        <span>Flip V</span>
                      </button>
                    </div>
                  </div>

                  {/* Straighten */}
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="img-straighten" className="font-bold text-slate-700">
                        Straighten
                      </label>
                      <span className="font-semibold text-slate-600 tabular-nums">
                        {adjustments.straighten > 0 ? '+' : ''}
                        {adjustments.straighten}°
                      </span>
                    </div>
                    <input
                      id="img-straighten"
                      type="range"
                      min="-45"
                      max="45"
                      step="1"
                      value={adjustments.straighten}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          straighten: Number(e.target.value),
                        }))
                      }
                      className="mt-2 h-2 w-full cursor-pointer accent-[#082b70]"
                    />
                  </div>
                </>
              ) : (
                <>
                  {/* Quick Presets */}
                  <div>
                    <span className="block text-xs font-bold text-slate-700">
                      Quick presets
                    </span>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {FILTER_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            setAdjustments((prev) => ({ ...prev, ...preset.values }))
                          }
                          className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-[#082b70] hover:bg-[#eef4ff] hover:text-[#082b70]"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Brightness */}
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="img-brightness" className="font-bold text-slate-700">
                        Brightness
                      </label>
                      <span className="font-semibold text-slate-600 tabular-nums">
                        {adjustments.brightness}%
                      </span>
                    </div>
                    <input
                      id="img-brightness"
                      type="range"
                      min="50"
                      max="150"
                      step="1"
                      value={adjustments.brightness}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          brightness: Number(e.target.value),
                        }))
                      }
                      className="mt-2 h-2 w-full cursor-pointer accent-[#082b70]"
                    />
                  </div>

                  {/* Contrast */}
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="img-contrast" className="font-bold text-slate-700">
                        Contrast
                      </label>
                      <span className="font-semibold text-slate-600 tabular-nums">
                        {adjustments.contrast}%
                      </span>
                    </div>
                    <input
                      id="img-contrast"
                      type="range"
                      min="50"
                      max="150"
                      step="1"
                      value={adjustments.contrast}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          contrast: Number(e.target.value),
                        }))
                      }
                      className="mt-2 h-2 w-full cursor-pointer accent-[#082b70]"
                    />
                  </div>

                  {/* Saturation */}
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="img-saturation" className="font-bold text-slate-700">
                        Saturation
                      </label>
                      <span className="font-semibold text-slate-600 tabular-nums">
                        {adjustments.saturation}%
                      </span>
                    </div>
                    <input
                      id="img-saturation"
                      type="range"
                      min="0"
                      max="200"
                      step="1"
                      value={adjustments.saturation}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          saturation: Number(e.target.value),
                        }))
                      }
                      className="mt-2 h-2 w-full cursor-pointer accent-[#082b70]"
                    />
                  </div>

                  {/* Warmth */}
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="img-warmth" className="font-bold text-slate-700">
                        Warmth
                      </label>
                      <span className="font-semibold text-slate-600 tabular-nums">
                        {adjustments.warmth}%
                      </span>
                    </div>
                    <input
                      id="img-warmth"
                      type="range"
                      min="0"
                      max="60"
                      step="1"
                      value={adjustments.warmth}
                      onChange={(e) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          warmth: Number(e.target.value),
                        }))
                      }
                      className="mt-2 h-2 w-full cursor-pointer accent-[#082b70]"
                    />
                  </div>
                </>
              )}

              {imgError && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 p-3 text-xs font-semibold text-[#d9232e]"
                >
                  {imgError}
                </p>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <button
                type="button"
                onClick={handleResetAll}
                disabled={saving}
                className="min-h-[40px] rounded-lg px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900"
              >
                Reset all
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={saving}
                  className="min-h-[40px] flex-1 rounded-lg bg-white px-4 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-100 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={!imgReady || saving}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#082b70] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1455b8] disabled:opacity-60 sm:flex-none"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{saving ? 'Applying…' : 'Apply changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
