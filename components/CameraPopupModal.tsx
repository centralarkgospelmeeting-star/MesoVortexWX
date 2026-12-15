'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraProperties } from './RadarMap';

type Props = {
  data: CameraProperties;
  onClose: () => void;
};

const STATE_COLORS: Record<string, string> = {
  AR: '#38bdf8', // sky-400
  TX: '#f59e0b', // amber-500
  TN: '#10b981', // emerald-500
  MO: '#ef4444', // red-500
  OK: '#a855f7', // purple-500
  IA: '#0ea5e9', // sky-500
  FL: '#f97316', // orange-500
  KY: '#8b5cf6', // violet-500
  GA: '#fb923c', // orange-400
};

function stateColor(state: string): string {
  return STATE_COLORS[state.toUpperCase()] || '#94a3b8';
}

export function CameraPopupModal({ data, onClose }: Props) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPip, setIsPip] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  // Priority: live video stream first, then still image
  const hasVideo = Boolean(data.videoUrl);
  const hasImage = Boolean(data.imageUrl);
  const hasAny = hasVideo || hasImage;
  const showVideo = hasVideo; // Prefer video over still image

  // Check Picture-in-Picture support
  useEffect(() => {
    setPipSupported(typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled);
  }, []);

  // Auto-play video when it loads
  useEffect(() => {
    const video = videoRef.current;
    if (video && isLoaded && !isError) {
      video.play().then(() => setIsPlaying(true)).catch(() => { /* autoplay may be blocked */ });
    }
  }, [isLoaded, isError]);

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => !prev);
  };

  const togglePictureInPicture = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (isPip) {
      await document.exitPictureInPicture();
      setIsPip(false);
    } else {
      try {
        await video.requestPictureInPicture();
        setIsPip(true);
      } catch { /* PiP not supported or blocked */ }
    }
  };

  const handleLoad = () => setIsLoaded(true);
  const handleError = () => setIsError(true);

  const streamTypeLabel = () => {
    if (hasVideo && data.videoType) {
      switch (data.videoType) {
        case 'hls': return 'HLS Live Stream';
        case 'dash': return 'DASH Live Stream';
        case 'mp4': return 'Live Stream';
        default: return 'Live Stream';
      }
    }
    return 'Live Image';
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#020617]/95 p-4 sm:p-6 font-sans"
         onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
         onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
         role="dialog" aria-modal="true" aria-label="Camera view"
         tabIndex={-1}
         onFocus={() => {}}>
      <div className="flex flex-col w-full max-w-full max-h-full overflow-hidden rounded-2xl border border-sky-700/70 bg-slate-950 shadow-2xl">

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className={`rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold ${stateColor(data.state)}`}>
              {data.state.toUpperCase()}
            </span>
            <h2 className="text-base font-black text-white truncate">{data.name}</h2>
            <span className={`rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold ${stateColor(data.state)}`}>
              {data.status || 'Live'}
            </span>
            {data.route && (
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                {data.route}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {hasVideo && (
              <>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(!isFullscreen)}
                  className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                  title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                >
                  {isFullscreen ? '✕ Exit' : '⛶ Fullscreen'}
                </button>
                <button
                  type="button"
                  onClick={togglePictureInPicture}
                  disabled={!pipSupported}
                  className={`rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700 ${isPip ? 'bg-amber-500/20 text-amber-200' : ''}`}
                  title={isPip ? 'Exit Picture-in-Picture' : 'Picture-in-Picture'}
                >
                  {isPip ? '✕ Exit PiP' : '📺 PiP'}
                </button>
              </>
            )}
            {data.externalUrl && (
              <button
                type="button"
                onClick={() => { data.externalUrl && window.open(data.externalUrl, '_blank'); }}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                title="Open official camera viewer"
              >
                ↗
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              aria-label="Close camera view"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Media content */}
        <div className="flex-1 flex items-center justify-center bg-[#020617] relative p-4 sm:p-6 overflow-hidden">
          {hasVideo && data.videoUrl && (
            <div className="relative w-full max-w-full aspect-video overflow-hidden bg-black rounded-lg">
              <video
                ref={videoRef}
                className="w-full h-full object-contain bg-black"
                onLoadedData={handleLoad}
                onError={handleError}
                playsInline
                muted
                poster={data.imageUrl || undefined}
              >
                <source src={data.videoUrl} type={data.videoType === 'hls' ? 'application/vnd.apple.mpegurl' : data.videoType === 'dash' ? 'application/dash+xml' : 'video/mp4'} />
                Your browser does not support the video tag.
              </video>
              {isError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-slate-300">
                  <span className="text-[10px] font-bold">Video stream unavailable</span>
                  <span className="text-[9px] text-slate-500 mt-1">The live feed could not be loaded.</span>
                  {data.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setIsError(false)}
                      className="mt-2 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                    >
                      Show still image instead
                    </button>
                  )}
                </div>
              )}
              {!isLoaded && !isError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60">
                  <span className="text-[10px] font-bold text-slate-400 animate-pulse">Loading stream…</span>
                </div>
              )}
            </div>
          )}
          {hasImage && !showVideo && (
            <img
              ref={imgRef}
              src={data.imageUrl || undefined}
              alt={data.name}
              className="w-full h-full max-w-full max-h-[80vh] object-contain bg-black rounded-lg"
              onLoad={handleLoad}
              onError={handleError}
            />
          )}
          {!hasAny && (
            <div className="flex flex-col items-center justify-center w-full h-full bg-black/50 rounded-lg text-center p-8">
              <span className="text-[10px] font-bold text-amber-300 mb-2">📹</span>
              <span className="text-[10px] text-slate-400">No camera image available</span>
              {data.externalUrl && (
                <button
                  type="button"
                  onClick={() => { data.externalUrl && window.open(data.externalUrl, '_blank'); }}
                  className="mt-2 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                >
                  Open official viewer
                </button>
              )}
            </div>
          )}
        </div>

        {/* Details */}
        <div className="grid grid-cols-2 gap-2 border-t border-white/10 bg-slate-900 px-4 py-3 sm:grid-cols-4">
          {data.route && (
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-2">
              <div className="text-[10px] uppercase text-slate-500">Route</div>
              <div className="text-sm font-bold text-white truncate">{data.route}</div>
            </div>
          )}
          {data.direction && (
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-2">
              <div className="text-[10px] uppercase text-slate-500">Direction</div>
              <div className="text-sm font-bold text-white">{data.direction}</div>
            </div>
          )}
          {data.lastUpdated && (
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-2">
              <div className="text-[10px] uppercase text-slate-500">Updated</div>
              <div className="text-sm font-bold text-white">{data.lastUpdated}</div>
            </div>
          )}
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2">
            <div className="text-[10px] uppercase text-slate-500">Source</div>
            <div className="text-sm font-bold text-white truncate">{data.attribution}</div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-white/10 bg-slate-900 px-4 py-3 text-[10px] leading-relaxed text-slate-500">
          {data.attribution}
          {data.externalUrl && (
            <a
              href={data.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 text-sm font-bold text-sky-300 hover:text-sky-200"
            >
              ↗ Open official camera viewer
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
