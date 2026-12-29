import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crop, Move, RotateCw, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { compressImageFile, encodeCanvasWithinBudget, loadNormalizedPreviewImage } from '../lib/image.js';

const ASPECT_OPTIONS = [
  { key: '1:1', label: '1:1 Square', ratio: 1 },
  { key: '4:5', label: '4:5 Portrait', ratio: 4 / 5 },
  { key: '16:9', label: '16:9 Banner', ratio: 16 / 9 },
  { key: 'free', label: 'Full / Free', ratio: null },
];

export function ImageCropModal({
  file,
  defaultAspect = '1:1',
  title = 'Adjust Image',
  maxOutputDim = 680,
  onCancel,
  onConfirm,
}) {
  const [imgObj, setImgObj] = useState(null);
  const [sourceMeta, setSourceMeta] = useState(null);
  const [aspectKey, setAspectKey] = useState(defaultAspect);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [processing, setProcessing] = useState(false);
  const [cropError, setCropError] = useState('');

  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    if (!file) return undefined;
    let active = true;
    let cleanupFn = () => {};
    setAspectKey(defaultAspect);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setImgObj(null);
    setSourceMeta(null);
    setCropError('');

    loadNormalizedPreviewImage(file, 1400)
      .then((res) => {
        if (!active) {
          res.cleanup();
          return;
        }
        cleanupFn = res.cleanup;
        setImgObj(res.img);
        setSourceMeta({
          origWidth: res.origWidth,
          origHeight: res.origHeight,
          downscaled: res.downscaled,
        });
      })
      .catch((err) => {
        if (!active) return;
        setImgObj(null);
        setCropError(err?.message || 'Could not open this image.');
      });

    return () => {
      active = false;
      cleanupFn();
    };
  }, [file, defaultAspect]);

  const frameSize = useMemo(() => {
    const maxW = 340;
    const maxH = 300;
    const selected = ASPECT_OPTIONS.find((a) => a.key === aspectKey);
    let ratio = selected?.ratio;
    if (!ratio && imgObj) {
      const rotated = Math.abs(rotation) % 180 === 90;
      const w = rotated ? imgObj.naturalHeight : imgObj.naturalWidth;
      const h = rotated ? imgObj.naturalWidth : imgObj.naturalHeight;
      ratio = h ? w / h : 1;
    }
    if (!ratio) ratio = 1;

    let fw = maxW;
    let fh = Math.round(fw / ratio);
    if (fh > maxH) {
      fh = maxH;
      fw = Math.round(fh * ratio);
    }
    return { width: Math.max(120, fw), height: Math.max(120, fh) };
  }, [aspectKey, imgObj, rotation]);

  const baseScale = useMemo(() => {
    if (!imgObj) return 1;
    const rotated = Math.abs(rotation) % 180 === 90;
    const iw = rotated ? imgObj.naturalHeight : imgObj.naturalWidth;
    const ih = rotated ? imgObj.naturalWidth : imgObj.naturalHeight;
    if (aspectKey === 'free') {
      return Math.min(frameSize.width / iw, frameSize.height / ih);
    }
    return Math.max(frameSize.width / iw, frameSize.height / ih);
  }, [imgObj, frameSize, rotation, aspectKey]);

  if (!file) return null;

  function handlePointerDown(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  }

  function handlePointerMove(e) {
    if (!dragRef.current.active) return;
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  function handleWheel(e) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.min(3, Math.max(0.5, Number((z + delta).toFixed(2)))));
  }

  function handleReset() {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  }

  async function handleUseOriginal() {
    setProcessing(true);
    setCropError('');
    try {
      const dataUrl = await compressImageFile(file, maxOutputDim, 0.78);
      onConfirm(dataUrl);
    } catch (err) {
      setCropError(err?.message || 'Unable to process image.');
    } finally {
      setProcessing(false);
    }
  }

  function handleApplyCrop() {
    if (!imgObj) return;
    setProcessing(true);
    setCropError('');
    try {
      const outScale = Math.min(
        3,
        maxOutputDim / Math.max(frameSize.width, frameSize.height)
      );
      const outW = Math.round(frameSize.width * outScale);
      const outH = Math.round(frameSize.height * outScale);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');

      const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
      if (!keepAlpha) {
        ctx.fillStyle = '#0b0d12';
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.save();
      ctx.translate(outW / 2 + offset.x * outScale, outH / 2 + offset.y * outScale);
      ctx.rotate((rotation * Math.PI) / 180);
      const drawScale = baseScale * zoom * outScale;
      ctx.scale(drawScale, drawScale);
      ctx.drawImage(imgObj, -imgObj.naturalWidth / 2, -imgObj.naturalHeight / 2);
      ctx.restore();

      const dataUrl = encodeCanvasWithinBudget(canvas, { keepAlpha, initialQuality: 0.78 });
      onConfirm(dataUrl);
    } catch (err) {
      setCropError(err?.message || 'Unable to crop image.');
    } finally {
      setProcessing(false);
    }
  }

  const totalPreviewScale = baseScale * zoom;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-[#131722] p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crop className="h-4 w-4 text-amber-400" />
            <h3 className="font-display text-lg font-black uppercase tracking-wide text-white">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {cropError && (
          <div className="rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300">
            {cropError}
          </div>
        )}

        {sourceMeta?.downscaled && !cropError && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300">
            High-res photo ({sourceMeta.origWidth}×{sourceMeta.origHeight}px) automatically optimized to fit cleanly (≤{maxOutputDim}px).
          </div>
        )}

        {/* Aspect ratio selector */}
        <div className="flex flex-wrap gap-1.5">
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => {
                setAspectKey(opt.key);
                setOffset({ x: 0, y: 0 });
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                aspectKey === opt.key
                  ? 'bg-amber-400 text-slate-950'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Interactive Crop Viewport */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#090b10] p-3">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ width: `${frameSize.width}px`, height: `${frameSize.height}px` }}
            className="relative overflow-hidden rounded-xl border-2 border-amber-400/80 bg-slate-950 touch-none cursor-grab active:cursor-grabbing select-none shadow-inner"
          >
            {imgObj ? (
              <img
                src={imgObj.src}
                alt="Crop preview"
                draggable={false}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  maxWidth: 'none',
                  maxHeight: 'none',
                  width: `${imgObj.naturalWidth}px`,
                  height: `${imgObj.naturalHeight}px`,
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${totalPreviewScale})`,
                  transformOrigin: 'center center',
                }}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                Loading image...
              </div>
            )}

            {/* Rule-of-thirds overlay grid */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-30">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="border border-white/40" />
              ))}
            </div>
          </div>
          <div className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-400">
            <Move className="h-3 w-3 text-amber-400" /> Drag image to reposition • Pinch/slider to zoom
          </div>
        </div>

        {/* Zoom & Rotate Controls */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-amber-400 cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <input
              type="range"
              min="0.5"
              max="3"
              step="0.02"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-amber-400 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.1).toFixed(2))))}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-amber-400 cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <span className="w-11 text-right text-xs font-bold text-slate-300 font-mono">
              {zoom.toFixed(1)}x
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5 text-amber-400" /> Rotate 90°
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>

            <button
              type="button"
              disabled={processing}
              onClick={handleUseOriginal}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              Use Original
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-700 py-2.5 text-xs font-bold uppercase text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!imgObj || processing}
            onClick={handleApplyCrop}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-4 w-4" /> Apply &amp; Save
          </button>
        </div>
      </div>
    </div>
  );
}
