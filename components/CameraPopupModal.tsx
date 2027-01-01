'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraProperties } from './RadarMap';

type Props = {
  data: CameraProperties;
  onClose: () => void;
  onOpen3D?: (state: string) => void;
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

export function CameraPopupModal({ data, onClose, onOpen3D }: Props) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPip, setIsPip] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const hlsRef = useRef<any>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  // MDOT cameras publish locations only; the stream is resolved lazily from
  // the official per-site page on popup open (see regional/ms-stream).
  const [msMedia, setMsMedia] = useState<{ videoUrl: string; imageUrl: string | null; mediaClass: string } | null>(null);
  // §17 nearby-weather overlay: nearest VERIFIED observation near the camera,
  // always labeled with station + distance + time (never camera-measured).
  const [nearbyWx, setNearbyWx] = useState<{
    stationId: string; stationName: string; distanceKm: number; source: string;
    observedAt: string; qc: string;
    tempC: number | null; dewpointC: number | null; humidityPct: number | null;
    windDirDeg: number | null; windKts: number | null; gustKts: number | null;
    pressureHpa: number | null; precipMm: number | null;
  } | null>(null);

  useEffect(() => {
    setNearbyWx(null);
    const { latitude: wLat, longitude: wLon } = data;
    if (wLat == null || wLon == null || !Number.isFinite(wLat) || !Number.isFinite(wLon)) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/cameras/weather?lat=${wLat}&lon=${wLon}`, { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const j = await res.json();
        if (!cancelled && j?.available) setNearbyWx(j);
      } catch { /* no strip when unavailable — honest by omission */ }
    })();
    return () => { cancelled = true; };
  }, [data.latitude, data.longitude, data.name]);

  useEffect(() => {
    setMsMedia(null);
    if (!data.msSiteId || data.videoUrl || data.imageUrl || data.faaCameraId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/cameras/regional/ms-stream?site=${data.msSiteId}`, { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const j = await res.json();
        if (!cancelled && j?.videoUrl) {
          setMsMedia({ videoUrl: j.videoUrl, imageUrl: j.imageUrl || null, mediaClass: j.mediaClass || 'LIVE_VIDEO' });
        }
      } catch { /* honest fallback: location-only card below */ }
    })();
    return () => { cancelled = true; };
  }, [data.msSiteId, data.videoUrl, data.imageUrl, data.faaCameraId]);

  // Priority: live video stream first, then still image. FAA directional
  // cameras carry no imageUrl in the feed — the newest still is resolved
  // lazily server-side so the map stays light (FAA §4 integration).
  const resolvedImageUrl = data.imageUrl
    || (data.faaCameraId ? `/api/cameras/faa/image?cameraId=${data.faaCameraId}` : null)
    || msMedia?.imageUrl
    || null;
  const effectiveVideoUrl = data.videoUrl || msMedia?.videoUrl || null;
  const effectiveVideoType = data.videoType || (msMedia ? 'hls' : null);
  const hasVideo = Boolean(effectiveVideoUrl);
  const hasImage = Boolean(resolvedImageUrl);
  const hasAny = hasVideo || hasImage;
  const showVideo = hasVideo; // Prefer video over still image
  const mediaClass = msMedia?.mediaClass || data.mediaClass || null;
  const isSnapshot = mediaClass === 'REFRESHING_SNAPSHOT';
  const [refreshNonce, setRefreshNonce] = useState(0);

  // REFRESHING_SNAPSHOTs genuinely update every few minutes: re-request the
  // still periodically so the frame advances honestly. Never applied to
  // video, and the interval (2 min) stays well above provider cadence.
  useEffect(() => {
    if (!isSnapshot || hasVideo) return;
    const t = setInterval(() => setRefreshNonce((n) => n + 1), 120_000);
    return () => clearInterval(t);
  }, [isSnapshot, hasVideo, data.faaCameraId, data.imageUrl]);
  // Axis MJPEG (.amp) is a multipart stream that <video> cannot play in
  // Chromium/Electron. It is rendered as a live <img> instead.
  const isMjpeg = Boolean(effectiveVideoUrl && (effectiveVideoType === 'mjpeg' || /\.amp(\?|$)|media\.amp/i.test(effectiveVideoUrl)));
  const isHls = Boolean(effectiveVideoUrl && (effectiveVideoType === 'hls' || /\.m3u8(\?|$)/i.test(effectiveVideoUrl)));

  // A retry nonce is appended to media URLs so a retry re-requests the proxy
  // (the proxy ignores it and still reads ?u=). The proxy cache then decides
  // whether to serve memory, stale, or go upstream again.
  const withNonce = (src: string | null | undefined): string | undefined => {
    if (!src) return undefined;
    return `${src}${src.includes('?') ? '&' : '?'}_r=${retryAttempt}_${refreshNonce}`;
  };
  const videoSrc = withNonce(effectiveVideoUrl);
  const imageSrc = withNonce(resolvedImageUrl);

  // Reset transient media state when the selected camera changes.
  useEffect(() => {
    setIsLoaded(false);
    setIsError(false);
    setRateLimited(false);
    setRetryAttempt(0);
    setRefreshNonce(0);
    setIsPlaying(false);
  }, [data.videoUrl, data.imageUrl, data.faaCameraId, data.msSiteId]);

  // Phase 34A: probe video manifests once. This detects provider rate limiting
  // before the <video> element swallows the HTTP status, and warms the proxy
  // cache so playback does not hit the provider cold.
  useEffect(() => {
    if (!effectiveVideoUrl) return;
    const isManifest = effectiveVideoType === 'hls' || effectiveVideoType === 'dash'
      || /\.(m3u8|mpd)(\?|$)/i.test(effectiveVideoUrl);
    if (!isManifest) return;
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8_000);
    fetch(effectiveVideoUrl, { cache: 'no-store', signal: ctrl.signal })
      .then((res) => {
        if (cancelled) return;
        if (res.status === 429 || res.headers.get('x-mesovortex-rate-limited') === '1') setRateLimited(true);
        void res.body?.cancel().catch(() => {});
      })
      .catch(() => { /* probe failure is non-fatal */ })
      .finally(() => clearTimeout(timer));
    return () => { cancelled = true; ctrl.abort(); clearTimeout(timer); };
  }, [effectiveVideoUrl, effectiveVideoType]);

  // Phase 34A: automatic retry with exponential backoff (3s, 6s, 12s). Never
  // leaves the user on a hard-failed player if the provider recovers.
  useEffect(() => {
    if (!isError || !(hasVideo || hasImage)) return;
    if (retryAttempt >= 3) return;
    const delay = Math.min(30_000, 3_000 * 2 ** retryAttempt);
    const timer = setTimeout(() => {
      setRetryAttempt((n) => n + 1);
      setIsError(false);
      setIsLoaded(false);
    }, delay);
    return () => clearTimeout(timer);
  }, [isError, hasVideo, hasImage, retryAttempt]);

  // Check Picture-in-Picture support
  useEffect(() => {
    setPipSupported(typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled);
  }, []);

  // Phase 34A: attach the live video source. Chromium/Electron has no native
  // HLS support, so MO/IA playlists are played through dynamically-imported
  // hls.js (loaded only when a camera modal is open). Native HLS (Safari) and
  // direct MP4 use the element's own src. MJPEG is rendered as an <img>.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectiveVideoUrl || isMjpeg) return;
    let disposed = false;
    let hls: any = null;
    const canNativeHls = video.canPlayType('application/vnd.apple.mpegurl') !== '';

    if (isHls && !canNativeHls) {
      import('hls.js')
        .then((mod) => {
          if (disposed) return;
          const Hls = mod.default;
          if (!Hls || typeof Hls.isSupported !== 'function' || !Hls.isSupported()) {
            setIsError(true);
            return;
          }
          hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            manifestLoadingTimeOut: 12_000,
            manifestLoadingMaxRetry: 2,
            levelLoadingTimeOut: 12_000,
            fragLoadingTimeOut: 15_000,
            fragLoadingMaxRetry: 3,
          });
          hlsRef.current = hls;
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (disposed) return;
            video.play().then(() => setIsPlaying(true)).catch(() => { /* autoplay may be blocked */ });
          });
          hls.on(Hls.Events.ERROR, (_event: unknown, detail: any) => {
            if (detail?.fatal) setIsError(true);
          });
          hls.attachMedia(video);
          hls.loadSource(videoSrc!);
        })
        .catch(() => setIsError(true));
    } else {
      video.src = videoSrc!;
      video.load();
      video.play().then(() => setIsPlaying(true)).catch(() => { /* autoplay may be blocked */ });
    }

    return () => {
      disposed = true;
      try { hls?.destroy(); } catch { /* ignore teardown errors */ }
      if (hlsRef.current === hls) hlsRef.current = null;
    };
  }, [videoSrc, effectiveVideoUrl, effectiveVideoType, retryAttempt, isHls, isMjpeg]);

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
    if (mediaClass === 'OFFLINE') return 'Offline';
    if (hasVideo && isMjpeg) return 'Live Stream (MJPEG)';
    if (hasVideo && effectiveVideoType) {
      switch (effectiveVideoType) {
        case 'hls': return 'HLS Live Stream';
        case 'dash': return 'DASH Live Stream';
        case 'mp4': return 'Live Stream';
        default: return 'Live Stream';
      }
    }
    // Honest taxonomy (spec §3): a still is a refreshing snapshot, never
    // described as continuous live video.
    if (isSnapshot) return 'Refreshing snapshot';
    if (mediaClass === 'LIVE_PANORAMA') return '360° Panorama';
    return 'Still image';
  };

  const mediaClassLabel = () => {
    switch (mediaClass) {
      case 'LIVE_VIDEO': return 'Live video';
      case 'LIVE_PANORAMA': return '360° panorama';
      case 'REFRESHING_SNAPSHOT': return 'Refreshing snapshot';
      case 'TIMELAPSE': return 'Timelapse';
      case 'OFFLINE': return 'Offline';
      case 'RESTRICTED': return 'Restricted';
      default: return null;
    }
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
            {(mediaClassLabel() || hasAny) && (
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                  mediaClass === 'OFFLINE'
                    ? 'border-red-900 bg-red-950/50 text-red-300'
                    : mediaClass === 'LIVE_PANORAMA'
                      ? 'border-violet-700 bg-violet-950/50 text-violet-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
                title={mediaClass === 'REFRESHING_SNAPSHOT' ? 'Periodically refreshed still image — not continuous video' : undefined}
              >
                {mediaClassLabel() || streamTypeLabel()}
              </span>
            )}
            {data.cameraType && (
              <span className={`rounded border border-slate-700 bg-amber-900/40 px-2 py-0.5 text-[10px] font-bold text-amber-200`}>
                {data.cameraType}
              </span>
            )}
            {data.route && (
              <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                {data.route}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {hasVideo && !isMjpeg && (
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
            {data.panoramaUrl && (
              <button
                type="button"
                onClick={() => { data.panoramaUrl && window.open(data.panoramaUrl, '_blank'); }}
                className="rounded border border-violet-700 bg-violet-950/40 px-2 py-1 text-[10px] font-bold text-violet-200 hover:bg-violet-900/40"
                title="Open official FAA 360° panorama viewer (clear-day imagery)"
              >
                360°
              </button>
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
            {data.state && onOpen3D && (
              <button
                type="button"
                onClick={() => onOpen3D(data.state)}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                title={`Open 3D radar volume for ${data.state.toUpperCase()}`}
              >
                3D Radar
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
          {hasVideo && !isMjpeg && effectiveVideoUrl && (
            <div className="relative w-full max-w-full aspect-video overflow-hidden bg-black rounded-lg">
              <video
                key={retryAttempt}
                ref={videoRef}
                className="w-full h-full object-contain bg-black"
                onLoadedData={handleLoad}
                onError={handleError}
                playsInline
                muted
                poster={resolvedImageUrl || undefined}
              >
                Your browser does not support the video tag.
              </video>
              {isError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-slate-300">
                  <span className="text-[10px] font-bold">
                    {rateLimited ? 'Provider temporarily rate limited' : 'Video stream unavailable'}
                  </span>
                  <span className="text-[9px] text-slate-500 mt-1">
                    {rateLimited
                      ? 'Serving cached frames when available. Retrying automatically…'
                      : retryAttempt < 3 ? `Retrying automatically (attempt ${retryAttempt + 1}/3)…` : 'The live feed could not be loaded.'}
                  </span>
                  {resolvedImageUrl && (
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
                  <span className="text-[10px] font-bold text-slate-400">Loading stream…</span>
                </div>
              )}
            </div>
          )}
          {hasVideo && isMjpeg && videoSrc && (
            <div className="relative w-full max-w-full aspect-video overflow-hidden bg-black rounded-lg">
              <img
                key={retryAttempt}
                src={videoSrc}
                alt={`${data.name} live MJPEG stream`}
                className="w-full h-full object-contain bg-black"
                onLoad={handleLoad}
                onError={handleError}
              />
              <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-red-400">● LIVE</span>
              {isError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-slate-300">
                  <span className="text-[10px] font-bold">
                    {rateLimited ? 'Provider temporarily rate limited' : 'Live stream unavailable'}
                  </span>
                  <span className="text-[9px] text-slate-500 mt-1">
                    {retryAttempt < 3 ? `Retrying automatically (attempt ${retryAttempt + 1}/3)…` : 'The live feed could not be loaded.'}
                  </span>
                  {resolvedImageUrl && (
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
            </div>
          )}
          {hasImage && !showVideo && (
            <img
              key={retryAttempt}
              ref={imgRef}
              src={imageSrc}
              alt={data.name}
              className="w-full h-full max-w-full max-h-[80vh] object-contain bg-black rounded-lg"
              onLoad={handleLoad}
              onError={handleError}
            />
          )}
          {!hasAny && (
            <div className="flex flex-col items-center justify-center w-full h-full bg-black/50 rounded-lg text-center p-8">
              <span className="text-[10px] font-bold text-amber-300 mb-2">📹</span>
              <span className="text-[10px] text-slate-400">
                {mediaClass === 'OFFLINE'
                  ? 'Camera offline — the provider reports no current image'
                  : 'No camera image available'}
              </span>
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

        {/* Nearby verified weather (§17) — clearly labeled as a nearby station, not camera-measured */}
        {nearbyWx && (
          <div className="border-t border-white/10 bg-slate-900/70 px-4 py-2" data-testid="camera-nearby-weather">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[10px]">
              <span className="font-black uppercase tracking-wider text-sky-300">Nearest observation</span>
              <span className="text-slate-200 font-bold">{nearbyWx.stationId} · {nearbyWx.stationName}</span>
              <span className="text-slate-400">{nearbyWx.distanceKm} km away · {nearbyWx.observedAt} · {nearbyWx.qc} · {nearbyWx.source}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
              {nearbyWx.tempC != null && <span>🌡️ {nearbyWx.tempC.toFixed(1)}°C</span>}
              {nearbyWx.dewpointC != null && <span>Dew {nearbyWx.dewpointC.toFixed(1)}°C</span>}
              {nearbyWx.humidityPct != null && <span>RH {Math.round(nearbyWx.humidityPct)}%</span>}
              {nearbyWx.windKts != null && (
                <span>Wind {nearbyWx.windDirDeg != null ? `${Math.round(nearbyWx.windDirDeg)}° ` : ''}{nearbyWx.windKts.toFixed(0)} kt{nearbyWx.gustKts != null ? ` G${nearbyWx.gustKts.toFixed(0)}` : ''}</span>
              )}
              {nearbyWx.pressureHpa != null && <span>{nearbyWx.pressureHpa.toFixed(1)} hPa</span>}
              {nearbyWx.precipMm != null && nearbyWx.precipMm > 0 && <span>Precip {nearbyWx.precipMm.toFixed(1)} mm</span>}
            </div>
          </div>
        )}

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
          {mediaClassLabel() && (
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-2">
              <div className="text-[10px] uppercase text-slate-500">Media</div>
              <div className="text-sm font-bold text-white">{mediaClassLabel()}</div>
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
          {isSnapshot && !hasVideo && (
            <span className="block mt-0.5 text-slate-400">
              Refreshing snapshot — a still image updated periodically by the provider, not continuous video.
              {data.lastUpdated ? ` Last capture: ${data.lastUpdated}.` : ''}
            </span>
          )}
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
