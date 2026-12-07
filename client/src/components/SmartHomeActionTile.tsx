import {
  Blinds,
  Clapperboard,
  CookingPot,
  Flame,
  Lamp,
  Lock,
  Minus,
  type LucideProps,
  Moon,
  Music4,
  Plus,
  Power,
} from "lucide-react";
import { useState } from "react";
import type {
  HomeAssistantAction,
  HomeAssistantEntityState,
  SmartHomeIcon,
} from "@shared/types";
import { cx, withAlpha } from "@/lib/utils";

const ICONS: Record<SmartHomeIcon, React.ComponentType<LucideProps>> = {
  "power-off": Power,
  lamp: Lamp,
  kitchen: CookingPot,
  movie: Clapperboard,
  night: Moon,
  blinds: Blinds,
  heating: Flame,
  music: Music4,
  coffee: CookingPot,
  lock: Lock,
};

export type TileState = "on" | "off" | "unavailable" | "unknown";

interface TileProps {
  action: HomeAssistantAction;
  state: TileState;
  /** Simulationsmodus — wird als dezenter Hinweis auf der Kachel gezeigt. */
  mock: boolean;
  onTrigger: (action: HomeAssistantAction) => Promise<void>;
  entity?: HomeAssistantEntityState;
  onSetTemperature: (action: HomeAssistantAction, temperature: number) => Promise<void>;
}

/**
 * Große Touch-Kachel. Der aktive Zustand ist bewusst kräftig: aus zwei Metern
 * Entfernung muss auf einen Blick erkennbar sein, was an ist.
 */
export function SmartHomeActionTile({
  action,
  state,
  mock,
  onTrigger,
  entity,
  onSetTemperature,
}: TileProps) {
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);

  if (action.kind === "climate") {
    return (
      <ClimateActionTile
        action={action}
        entity={entity}
        mock={mock}
        onSetTemperature={onSetTemperature}
      />
    );
  }

  const Icon = ICONS[action.icon] ?? Lamp;
  const accent = action.accent ?? "rgb(255, 90, 31)";
  const isOn = state === "on";
  const unavailable = state === "unavailable";

  const trigger = async () => {
    if (busy || unavailable) return;
    setBusy(true);
    try {
      await onTrigger(action);
      // Kurze Quittung, damit auch Szenen ohne Zustand eine Rückmeldung geben.
      setFlash(true);
      window.setTimeout(() => setFlash(false), 620);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={trigger}
      disabled={unavailable}
      aria-pressed={action.kind === "toggle" ? isOn : undefined}
      className={cx(
        "touchable group flex h-full min-h-[104px] flex-col justify-between overflow-hidden short:min-h-0",
        "rounded-[3px] border p-3.5 text-left shadow-tile short:p-2.5",
        unavailable && "cursor-not-allowed opacity-40",
        isOn ? "border-transparent" : "border-white/[0.07]",
      )}
      style={{
        background: isOn
          ? `linear-gradient(155deg, ${withAlpha(accent, 0.34)}, ${withAlpha(accent, 0.08)} 74%), #0d0d0d`
          : "linear-gradient(180deg, rgba(255,255,255,0.028), rgba(0,0,0,0.25))",
        boxShadow: isOn
          ? `inset 0 0 0 1px ${withAlpha(accent, 0.55)}, 0 0 40px -10px ${withAlpha(accent, 0.95)}`
          : undefined,
      }}
    >
      {/* Leuchtkante am oberen Rand — aus der Entfernung der klarste Marker. */}
      {isOn && (
        <span
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: accent,
            boxShadow: `0 0 14px 1px ${withAlpha(accent, 0.9)}`,
          }}
        />
      )}

      {/* Quittungs-Aufblitzen */}
      <span
        className={cx(
          "pointer-events-none absolute inset-0 transition-opacity duration-500 ease-calm",
          flash ? "opacity-100" : "opacity-0",
        )}
        style={{
          background: `radial-gradient(90% 70% at 50% 0%, ${withAlpha(accent, 0.4)}, transparent 70%)`,
        }}
      />

      <div className="relative flex w-full items-start justify-between gap-2 short:items-center">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[3px] transition-colors duration-200 short:h-8 short:w-8"
          style={{
            background: isOn
              ? withAlpha(accent, 0.3)
              : "rgba(255,255,255,0.04)",
            color: isOn ? accent : "#a1a1aa",
            boxShadow: isOn
              ? `0 0 20px -6px ${withAlpha(accent, 0.9)}`
              : "none",
          }}
        >
          <Icon
            size={20}
            strokeWidth={1.5}
            className={cx(busy && "animate-pulse")}
          />
        </span>

        {/* Zustandsanzeige */}
        {action.kind === "toggle" ? (
          <span
            className={cx(
              "mt-1 flex h-8 w-14 shrink-0 items-center rounded-full border px-[4px] transition-all duration-300 ease-calm",
              isOn ? "justify-end" : "justify-start",
            )}
            style={{
              borderColor: isOn
                ? withAlpha(accent, 0.6)
                : "rgba(255,255,255,0.1)",
              background: isOn ? withAlpha(accent, 0.2) : "rgba(0,0,0,0.4)",
            }}
          >
            <span
              className="block h-[22px] w-[22px] rounded-full transition-colors duration-300"
              style={{
                background: isOn ? accent : "#71717a",
                boxShadow: isOn ? `0 0 12px ${withAlpha(accent, 0.9)}` : "none",
              }}
            />
          </span>
        ) : (
          <span className="mt-1.5 text-2xs uppercase tracking-wide2 text-zinc-400 transition-colors group-active:text-accent-soft">
            Szene
          </span>
        )}
      </div>

      <div className="relative mt-2.5 min-w-0 short:mt-1.5">
        <div
          className={cx(
            "truncate text-[clamp(0.85rem,1.15vw,1rem)] font-medium leading-tight",
            isOn ? "text-zinc-50" : "text-zinc-200",
          )}
        >
          {action.label}
        </div>
        {/* Zusatzzeile entfaellt auf flachen Schirmen — dort zaehlt nur das Label. */}
        <div className="mt-1 flex items-center gap-1.5 short:hidden">
          <span className="truncate text-2xs text-zinc-400">
            {unavailable
              ? "Nicht erreichbar"
              : (action.hint ?? `${action.domain}.${action.service}`)}
          </span>
          {mock && !unavailable && (
            <span
              className="shrink-0 text-3xs text-zinc-500"
              title="Simulationsmodus"
            >
              sim
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function ClimateActionTile({
  action,
  entity,
  mock,
  onSetTemperature,
}: Pick<TileProps, "action" | "entity" | "mock" | "onSetTemperature">) {
  const [busy, setBusy] = useState(false);
  const unavailable = entity?.state === "unavailable";
  const target = typeof entity?.temperature === "number" && Number.isFinite(entity.temperature)
    ? entity.temperature
    : undefined;
  const current = typeof entity?.currentTemperature === "number" && Number.isFinite(entity.currentTemperature)
    ? entity.currentTemperature
    : undefined;
  const configuredMin = typeof entity?.minTemp === "number" && Number.isFinite(entity.minTemp)
    ? entity.minTemp
    : 5;
  const configuredMax = typeof entity?.maxTemp === "number" && Number.isFinite(entity.maxTemp)
    ? entity.maxTemp
    : 35;
  const min = Math.max(5, configuredMin);
  const max = Math.min(35, configuredMax);
  const accent = action.accent ?? "rgb(255, 90, 31)";

  const adjust = async (delta: number) => {
    if (busy || unavailable || target === undefined) return;
    const next = Math.min(max, Math.max(min, Math.round((target + delta) * 2) / 2));
    if (next === target) return;
    setBusy(true);
    try {
      await onSetTemperature(action, next);
    } finally {
      setBusy(false);
    }
  };

  const format = (value: number | undefined) =>
    value === undefined ? "—" : value.toFixed(1).replace(".0", "");

  return (
    <div
      data-smart-home-action={action.id}
      tabIndex={-1}
      className={cx(
        "touchable relative flex h-full min-h-[132px] flex-col overflow-hidden rounded-[3px] border border-white/[0.07] p-3 shadow-tile outline-none transition-[box-shadow,border-color] short:min-h-[116px] short:p-2.5 focus:border-accent/70 focus:ring-2 focus:ring-accent/45",
        unavailable && "opacity-40",
      )}
      style={{
        background: `linear-gradient(155deg, ${withAlpha(accent, 0.18)}, rgba(0,0,0,0.28) 72%)`,
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[clamp(0.9rem,1.15vw,1.05rem)] font-medium text-zinc-100">
            {action.label}
          </div>
          <div className="mt-1 text-2xs text-zinc-400">
            Ist <span className="digits text-zinc-200">{format(current)} °C</span>
          </div>
        </div>
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px]"
          style={{ background: withAlpha(accent, 0.2), color: accent }}
        >
          <Flame size={19} strokeWidth={1.6} className={cx(busy && "animate-pulse")} />
        </span>
      </div>

      <div className="mt-auto pt-2.5">
        <div className="text-center">
          <div className="text-3xs uppercase tracking-wide2 text-zinc-500">Soll</div>
          <div className="digits mt-0.5 whitespace-nowrap text-xl font-semibold text-zinc-50">
            {format(target)} °C
          </div>
          {mock && <div className="text-3xs text-zinc-500">Simulation</div>}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void adjust(-0.5)}
            disabled={busy || unavailable || target === undefined || target <= min}
            aria-label={`${action.label} Solltemperatur senken`}
            className="flex h-11 min-w-0 items-center justify-center rounded-[3px] border border-white/[0.12] bg-black/25 text-zinc-100 active:bg-white/10 disabled:opacity-30"
          >
            <Minus size={22} strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => void adjust(0.5)}
            disabled={busy || unavailable || target === undefined || target >= max}
            aria-label={`${action.label} Solltemperatur erhöhen`}
            className="flex h-11 min-w-0 items-center justify-center rounded-[3px] border border-white/[0.12] bg-black/25 text-zinc-100 active:bg-white/10 disabled:opacity-30"
          >
            <Plus size={22} strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  );
}
