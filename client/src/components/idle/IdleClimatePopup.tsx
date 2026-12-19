import { Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { HomeAssistantAction, HomeAssistantEntityState } from '@shared/types';
import { api } from '@/lib/api';
import { useDashboard } from '@/lib/store';
import { cx } from '@/lib/utils';

/** Pause nach dem letzten Tipp, bevor der Sollwert an Home Assistant geht. */
const SEND_DELAY_MS = 700;
const STEP = 0.5;

const finite = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const format = (value: number | undefined) =>
  value === undefined ? '—' : value.toFixed(1).replace('.0', '');

/**
 * Sollwert-Popup im Ruhebildschirm.
 *
 * Bewusst nur die Temperatur: Wer im Vorbeigehen die Heizung verstellt, soll
 * nicht erst das ganze Dashboard aufwecken. `data-keep-idle` sorgt dafür,
 * dass Berührungen hier den Ruhemodus nicht beenden (siehe useIdle).
 *
 * Mehrere schnelle Tipps werden gesammelt und als ein Service-Call gesendet.
 * Der gewählte Wert bleibt sichtbar, solange das Popup offen ist — Home
 * Assistant meldet den neuen Sollwert oft erst Sekunden später zurück.
 */
export function IdleClimatePopup({
  action,
  entity,
  onClose,
}: {
  action: HomeAssistantAction;
  entity?: HomeAssistantEntityState;
  onClose: () => void;
}) {
  const { reloadHomeAssistant } = useDashboard();
  const reported = finite(entity?.temperature);
  const current = finite(entity?.currentTemperature);
  const min = Math.max(5, finite(entity?.minTemp) ?? 5);
  const max = Math.min(35, finite(entity?.maxTemp) ?? 35);
  const unavailable = entity?.state === 'unavailable';

  const [desired, setDesired] = useState<number | undefined>(undefined);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const sendTimer = useRef<number | undefined>(undefined);
  const latest = useRef<{ value?: number; flush?: () => void }>({});

  const shown = desired ?? reported;

  const send = async (temperature: number) => {
    setStatus({ text: 'Wird gesendet …' });
    try {
      const result = await api.callService({
        domain: action.domain,
        service: action.service,
        entityId: action.entityId,
        serviceData: { temperature },
      });
      if (!result.ok) throw new Error(result.message);
      setStatus({ text: `Eingestellt: ${format(temperature)} °C` });
      void reloadHomeAssistant();
    } catch (error) {
      setDesired(undefined);
      setStatus({
        text: error instanceof Error ? error.message : String(error),
        error: true,
      });
    }
  };

  const adjust = (delta: number) => {
    if (unavailable || shown === undefined) return;
    const next = Math.min(max, Math.max(min, Math.round((shown + delta) / STEP) * STEP));
    if (next === shown) return;
    setDesired(next);
    setStatus(null);
    latest.current.value = next;
    window.clearTimeout(sendTimer.current);
    sendTimer.current = window.setTimeout(() => {
      sendTimer.current = undefined;
      void send(next);
    }, SEND_DELAY_MS);
  };

  // Schließt jemand das Popup direkt nach dem letzten Tipp, geht der Wert
  // trotzdem raus statt verloren.
  latest.current.flush = () => {
    if (sendTimer.current === undefined || latest.current.value === undefined) return;
    window.clearTimeout(sendTimer.current);
    sendTimer.current = undefined;
    void send(latest.current.value);
  };
  useEffect(() => () => latest.current.flush?.(), []);

  const stepButton =
    'flex h-24 w-24 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-zinc-50 transition-colors active:bg-white/20 disabled:opacity-25';

  return (
    <div
      data-keep-idle
      className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${action.label}: Temperatur einstellen`}
        className="w-full max-w-md rounded-[10px] border border-white/15 bg-zinc-950/90 p-6 text-center shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="text-[clamp(1.1rem,2vw,1.5rem)] font-medium text-zinc-100">
          {action.label}
        </div>
        <div className="mt-1 text-sm text-zinc-400">
          Aktuell{' '}
          <span className="digits text-zinc-200">
            {current === undefined ? 'keine Messung' : `${format(current)} °C`}
          </span>
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <button
            type="button"
            className={stepButton}
            onClick={() => adjust(-STEP)}
            disabled={unavailable || shown === undefined || shown <= min}
            aria-label="Solltemperatur senken"
          >
            <Minus size={40} strokeWidth={1.8} />
          </button>
          <div>
            <div className="text-2xs uppercase tracking-label text-zinc-500">Soll</div>
            <div className="digits whitespace-nowrap text-[clamp(3rem,7vw,4.5rem)] font-light leading-none text-zinc-50">
              {format(shown)}
              <span className="text-[0.45em] text-zinc-400"> °C</span>
            </div>
          </div>
          <button
            type="button"
            className={stepButton}
            onClick={() => adjust(STEP)}
            disabled={unavailable || shown === undefined || shown >= max}
            aria-label="Solltemperatur erhöhen"
          >
            <Plus size={40} strokeWidth={1.8} />
          </button>
        </div>

        <p
          className={cx(
            'mt-5 min-h-[1.25rem] text-sm',
            status?.error ? 'text-red-400' : 'text-zinc-400',
          )}
          aria-live="polite"
        >
          {unavailable ? 'Thermostat nicht erreichbar' : (status?.text ?? '')}
        </p>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 h-14 w-full rounded-[6px] border border-white/15 bg-white/[0.08] text-lg text-zinc-100 active:bg-white/20"
        >
          Fertig
        </button>
      </div>
    </div>
  );
}
