'use client';

type Props = {
  broadcastMode: boolean;
  presenterMode: boolean;
  onToggleBroadcast: () => void;
  onTogglePresenter: () => void;
  onFullscreenAlert: () => void;
  onToggleFullscreen: () => void;
};

/** Simplified broadcast toolbar for meteorologists and streamers. */
export function BroadcastControls({ broadcastMode, presenterMode, onToggleBroadcast, onTogglePresenter, onFullscreenAlert, onToggleFullscreen }: Props) {
  if (!broadcastMode) return null;
  return (
    <div data-broadcast-controls="true" className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-slate-700 bg-[#0b1220]/95 px-2 py-1.5 text-[11px] font-bold shadow-lg">
      <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">Broadcast</span>
      <button type="button" onClick={onTogglePresenter} aria-pressed={presenterMode} className={`rounded-full border px-2.5 py-1 ${presenterMode ? 'border-sky-500 bg-sky-900/40 text-sky-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>{presenterMode ? 'Exit presenter' : 'Presenter mode'}</button>
      <button type="button" onClick={onFullscreenAlert} className="rounded-full border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800">Full-screen alert</button>
      <button type="button" onClick={onToggleFullscreen} className="rounded-full border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800">Browser fullscreen</button>
      <button type="button" onClick={onToggleBroadcast} className="rounded-full border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800">Exit broadcast</button>
    </div>
  );
}

export default BroadcastControls;
