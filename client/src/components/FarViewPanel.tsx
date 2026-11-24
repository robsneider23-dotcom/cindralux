import { useMemo } from "react";
import { useCalendarData, useDashboard, useTrashData } from "@/lib/store";
import { useClock } from "@/hooks/useClock";
import { formatDateLong, formatTemp, formatTime, formatWeekday, relativeDayLabel } from "@/lib/format";
import { cx } from "@/lib/utils";

/**
 * Fernansicht: das, was man aus drei Metern Entfernung lesen will — Uhrzeit,
 * der nächste Termin, Wetter und Müll. Alles andere öffnet sich weiterhin
 * über die Startleiste.
 */
export function FarViewPanel({ className }: { className?: string }) {
  const now = useClock(false);
  const { weather } = useDashboard();
  const { data: calendar } = useCalendarData();
  const { data: trash } = useTrashData();

  const next = useMemo(
    () =>
      (calendar?.events ?? [])
        .filter((event) => new Date(event.end) > now)
        .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())[0] ?? null,
    [calendar, now],
  );
  const pickup = trash?.upcoming[0] ?? null;

  const nextWhen = next
    ? `${relativeDayLabel(new Date(next.start), now)}${next.allDay ? ", ganztägig" : `, ${formatTime(next.start)}`}`
    : null;

  return (
    <section className={cx("panel flex min-h-0 flex-col justify-between p-10", className)} aria-label="Fernansicht">
      <div className="flex items-end justify-between gap-10">
        <div>
          <div className="digits text-[clamp(6rem,16vw,15rem)] font-light leading-[0.85] text-zinc-50">
            {formatTime(now)}
          </div>
          <div className="mt-4 text-[clamp(1.4rem,2.4vw,2.2rem)] text-zinc-300">{formatDateLong(now)}</div>
        </div>
        {weather && (
          <div className="text-right">
            <div className="digits text-[clamp(4rem,9vw,8rem)] font-light leading-none text-zinc-50">
              {formatTemp(weather.temperature)}
            </div>
            <div className="mt-2 text-[clamp(1.2rem,2vw,1.8rem)] text-zinc-300">{weather.description}</div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-8">
        <div className="rounded-2xl border border-accent/30 bg-accent/[0.08] p-8">
          <div className="label">Als Nächstes</div>
          {next ? (
            <>
              <div className="mt-3 truncate text-[clamp(2rem,3.6vw,3.4rem)] font-medium leading-tight text-zinc-50">
                {next.title}
              </div>
              <div className="mt-2 text-[clamp(1.2rem,2vw,1.8rem)] text-zinc-300">{nextWhen}</div>
            </>
          ) : (
            <div className="mt-3 text-[clamp(1.6rem,2.8vw,2.6rem)] text-zinc-300">Keine Termine</div>
          )}
        </div>
        <div className="rounded-2xl border border-white/[0.09] bg-white/[0.03] p-8">
          <div className="label">Müll</div>
          {pickup ? (
            <>
              <div className="mt-3 flex items-center gap-4 text-[clamp(2rem,3.6vw,3.4rem)] font-medium leading-tight text-zinc-50">
                <span className="h-12 w-3 shrink-0 rounded-full" style={{ background: pickup.color }} />
                {pickup.label}
              </div>
              <div className="mt-2 text-[clamp(1.2rem,2vw,1.8rem)] text-zinc-300">
                {pickup.isToday ? "heute" : pickup.isTomorrow ? "morgen" : `${formatWeekday(`${pickup.date}T12:00:00`)}, in ${pickup.daysUntil} Tagen`}
              </div>
            </>
          ) : (
            <div className="mt-3 text-[clamp(1.6rem,2.8vw,2.6rem)] text-zinc-300">Keine Abfuhr geplant</div>
          )}
        </div>
      </div>
    </section>
  );
}
