'use client';

import {
  alertExpiryLabel,
  type WeatherAlert,
} from '../lib/alerts/model';
import { PANEL_Z, PANEL_CHROME } from '../lib/ui/panel-layers';

type Props = {
  alerts: WeatherAlert[];
  lastUpdated: string | null;
  error: string | null;
  loading: boolean;
  onRefresh: () => void;
  onClose: () => void;
  onSelectAlert: (alert: WeatherAlert) => void;
  /** Phase 21B: hover starts the radar load for this warning before the click. */
  onHoverAlert?: (alert: WeatherAlert) => void;
  selectedAlertId?: string | null;
  /** Viewport offset in rem for the top edge, measured from the ALERTS control. */
  anchorTop?: number;
};

function timeLabel(iso: string | null): string {
  if (!iso) return 'DATA UNAVAILABLE';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 'DATA UNAVAILABLE';
  return new Date(parsed).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function sourceLabel(alert: WeatherAlert): string {
  return alert.senderName || 'NWS active alerts';
}

type AlertGroup = { id: string; label: string; items: WeatherAlert[] };

/** Primary alert workflow: warnings, watches, advisories — active weather first. */
function groupedAlerts(alerts: WeatherAlert[]): AlertGroup[] {
  const warnings = alerts.filter((a) => a.category === 'warning');
  const watches = alerts.filter((a) => a.category === 'watch');
  const advisories = alerts.filter((a) => a.category === 'advisory' || a.category === 'statement' || a.category === 'other');
  return [
    { id: 'warnings', label: 'Warnings', items: warnings },
    { id: 'watches', label: 'Watches', items: watches },
    { id: 'advisories', label: 'Advisories', items: advisories },
  ].filter((g) => g.items.length > 0);
}

/**
 * Live-session fix: NWS emits one alert object per zone, so identical
 * event/office/expiry rows repeated 15× in the list. Collapse those to
 * one row with a ×N badge and the first real areaDesc as subtitle.
 * Group counts in section headers still show raw totals.
 */
function dedupeAlerts(items: WeatherAlert[]): Array<{ alert: WeatherAlert; count: number; areas: string[] }> {
  const byKey = new Map<string, { alert: WeatherAlert; count: number; areas: string[] }>();
  for (const alert of items) {
    const key = [alert.event, alert.senderName, alert.expires || '', alert.sent || ''].join('|');
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
      if (alert.areaDesc && !existing.areas.includes(alert.areaDesc)) existing.areas.push(alert.areaDesc);
    } else {
      byKey.set(key, { alert, count: 1, areas: alert.areaDesc ? [alert.areaDesc] : [] });
    }
  }
  return Array.from(byKey.values());
}

function renderAlert(alert: WeatherAlert, selectedAlertId: string | null, onSelectAlert: (alert: WeatherAlert) => void, onHoverAlert?: (alert: WeatherAlert) => void, count = 1, areas: string[] = []) {
  const selected = selectedAlertId === alert.id;
  return (
    <button
      type="button"
      key={alert.id}
      data-alert-row="true"
      data-alert-event={alert.event}
      data-alert-severity={alert.severity}
      data-alert-time={alert.sent || 'DATA UNAVAILABLE'}
      data-alert-source={sourceLabel(alert)}
      onClick={() => onSelectAlert(alert)}
      onMouseEnter={() => onHoverAlert?.(alert)}
      onFocus={() => onHoverAlert?.(alert)}
      className={`block w-full rounded-md border px-2 py-1.5 text-left transition ${selected ? 'border-sky-600 bg-sky-900/25' : 'border-slate-800 bg-[#111827] hover:border-slate-600 hover:bg-slate-900'}`}
      style={{ borderLeft: `3px solid ${alert.color}` }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate text-[11px] font-bold leading-tight text-white" title={alert.event}>
          {alert.event || 'DATA UNAVAILABLE'}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {count > 1 && (
            <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950" data-alert-dupe-count={count} title={`${count} zones with this warning`}>
              ×{count} zones
            </span>
          )}
          <div
            className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-black uppercase text-slate-200"
            data-alert-severity-badge="true"
          >
            {alert.severity || 'DATA UNAVAILABLE'}
          </div>
        </div>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] leading-tight text-slate-400">
        <span className="truncate font-mono" title={timeLabel(alert.sent)}>
          {timeLabel(alert.sent)}
        </span>
        <span className="truncate text-slate-500" title={sourceLabel(alert)}>
          {sourceLabel(alert)}
        </span>
      </div>
      <div className="mt-0.5 truncate text-[10px] font-semibold text-amber-300">
        {alertExpiryLabel(alert)}
      </div>
      {(areas.length > 0 ? areas : alert.areaDesc ? [alert.areaDesc] : []).length > 0 && (
        <div className="mt-0.5 truncate text-[10px] text-slate-400" title={(areas.length > 0 ? areas : [alert.areaDesc]).join(' · ')}>
          {(areas.length > 0 ? areas : [alert.areaDesc]).slice(0, 2).join(' · ')}
          {count > 2 ? ` +${count - 2} more zones` : ''}
        </div>
      )}
    </button>
  );
}

export function WeatherWiseAlertsPanel({
  alerts,
  lastUpdated,
  error,
  loading,
  onRefresh,
  onClose,
  onSelectAlert,
  onHoverAlert,
  selectedAlertId = null,
  anchorTop = 4,
}: Props) {
  const groups = groupedAlerts(alerts);
  const total = alerts.length;

  return (
    <div
      data-alerts-panel="true"
      data-alerts-side="right"
      suppressHydrationWarning
      className={`fixed right-3 ${PANEL_Z.rail} flex ${PANEL_CHROME.railWidth} ${PANEL_CHROME.maxWidth} flex-col rounded-md border border-slate-700 bg-[#111827] text-slate-100 shadow-lg font-sans select-none`}
      style={{ top: `${anchorTop}rem`, maxHeight: `calc(100vh - ${anchorTop + 1}rem)` }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[13px] font-black text-white">Active Alerts</span>
          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950" data-alert-total={total}>
            {total}
          </span>
          {loading && <span className="truncate text-[10px] font-semibold text-slate-400">syncing…</span>}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onRefresh} title="Refresh alerts" className="rounded p-1 text-[11px] text-slate-400 transition hover:bg-slate-800 hover:text-white" aria-label="Refresh alerts">↻</button>
          <button type="button" onClick={onClose} className={PANEL_CHROME.closeButton} aria-label="Close alerts">✕</button>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto px-2 py-2" data-alert-feed="true">
        {groups.map((group) => (
          <section key={group.id} data-alert-group={group.id} className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
              <span>{group.label}</span>
              <span className="rounded-full bg-slate-800 px-1.5 text-slate-300">{group.items.length}</span>
            </div>
            {dedupeAlerts(group.items).map(({ alert, count, areas }) => renderAlert(alert, selectedAlertId, onSelectAlert, onHoverAlert, count, areas))}
          </section>
        ))}

        {alerts.length === 0 && !loading && (
          <div className="py-4 text-center text-[11px] text-slate-500">
            No active alerts match the selected categories.
          </div>
        )}
        {alerts.length === 0 && loading && (
          <div className="py-4 text-center text-[11px] text-slate-500">Loading NWS alerts…</div>
        )}
      </div>

      <div className="border-t border-slate-800 px-3 py-2 text-[10px] text-slate-500">
        <div className="flex items-center justify-between gap-2">
          <span>
            Source: NWS active alerts
            {lastUpdated ? ` · updated ${new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
          </span>
          <span>Auto-refresh 30 s</span>
        </div>
        {error && <div className="mt-1 font-semibold text-amber-300" data-alert-error="true">{error}</div>}
      </div>
    </div>
  );
}

export default WeatherWiseAlertsPanel;