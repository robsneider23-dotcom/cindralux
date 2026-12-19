import { AlertTriangle, Clock3, Thermometer } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { PhotoItem } from '@shared/types';
import { api } from '@/lib/api';
import { useDashboard } from '@/lib/store';
import { useClock } from '@/hooks/useClock';
import {
  formatDateLong,
  formatTemp,
  formatTime,
  formatTimeInZone,
  formatWeekday,
  hourInZone,
  toDateKey,
} from '@/lib/format';
import { cx, withAlpha } from '@/lib/utils';
import { WeatherGlyph } from '../WeatherGlyph';
import { PhotoSlideshow } from './PhotoSlideshow';
import { IdleClimatePopup } from './IdleClimatePopup';
import { IdleNewsTicker } from './IdleNewsTicker';
import { Portal } from '../Portal';

/**
 * Farbvariablen fest auf Dunkel fixiert — unabhaengig vom Tag/Nacht-Theme des
 * uebrigen Dashboards.
 *
 * Das Farbsystem dreht Text- und Flaechenfarben im hellen Theme bewusst um
 * (dunkler Text auf hellem Grund), aber der Gradient, der die Lesbarkeit über
 * Fotos sichert, ist immer Schwarz. Tagsueber traf das dann aufeinander:
 * dunkler Text auf einem durch den Overlay ebenfalls verdunkelten Grund —
 * kaum lesbar. Ein Ruhebildschirm soll ohnehin immer dunkel sein, das ist
 * schonender fuer die Augen nachts und fuer das Display bei einem hellen,
 * grossflaechigen Vollbild tagsueber.
 */
/** Staedte der Weltuhr-Kachelreihe — Reihenfolge ist die Anzeigereihenfolge. */
const WORLD_CLOCK_CITIES: { name: string; timezone: string }[] = [
  { name: 'London', timezone: 'Europe/London' },
  { name: 'New York', timezone: 'America/New_York' },
  { name: 'Tokio', timezone: 'Asia/Tokyo' },
  { name: 'Kiew', timezone: 'Europe/Kyiv' },
  { name: 'Sydney', timezone: 'Australia/Sydney' },
  { name: 'Rom', timezone: 'Europe/Rome' },
];

const DARK_VARS: CSSProperties = {
  ['--surface-900' as string]: '5 5 5',
  ['--surface-800' as string]: '8 8 8',
  ['--ink-50' as string]: '250 250 250',
  ['--ink-100' as string]: '244 244 245',
  // Alle Stufen setzen: Tageszeit-Skins überschreiben jede einzelne, sonst wird z.B. zinc-200 dunkel.
  ['--ink-200' as string]: '228 228 231',
  ['--ink-300' as string]: '212 212 216',
  ['--ink-400' as string]: '161 161 170',
  ['--ink-500' as string]: '113 113 122',
  ['--ink-600' as string]: '82 82 91',
  ['--ink-700' as string]: '63 63 70',
  ['--ink-800' as string]: '39 39 42',
  ['--ink-900' as string]: '24 24 27',
  ['--accent' as string]: '255 90 31',
};

/**
 * Ruhebildschirm.
 *
 * Wenn das Panel eine Weile nicht bedient wurde, bleibt nur das Wesentliche:
 * Uhrzeit, Wetter und was heute noch ansteht. Dahinter läuft die Diashow.
 * Alles andere verschwindet — ein Panel im Flur soll im Ruhezustand ruhig sein.
 */
export function IdleScreen({
  onWake,
  shift,
}: {
  onWake: () => void;
  /** Einbrennschutz-Versatz in Pixeln — siehe useNightMode(). */
  shift?: { x: number; y: number };
}) {
  const { config, weather, calendar, trash, homeAssistant } = useDashboard();
  const showSeconds = config?.appearance.showSeconds ?? true;
  const now = useClock(showSeconds);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  /** Raum, dessen Sollwert-Popup gerade offen ist. */
  const [climateId, setClimateId] = useState<string | null>(null);

  const idle = config?.idle;
  const slideshow = idle?.slideshow;

  // Bilder erst laden, wenn der Ruhemodus wirklich beginnt.
  useEffect(() => {
    if (!slideshow?.enabled) return;
    api
      .activePhotos()
      .then(setPhotos)
      .catch(() => setPhotos([]));
  }, [slideshow?.enabled]);

  /** Was heute noch kommt — Vergangenes interessiert im Ruhezustand nicht. */
  const upcoming = useMemo(() => {
    const key = toDateKey(now);
    return (calendar?.events ?? [])
      .filter((event) => {
        if (toDateKey(new Date(event.start)) !== key) return false;
        return event.allDay || new Date(event.end) >= now;
      })
      .slice(0, 4);
  }, [calendar, now]);

  const urgentTrash = trash?.next?.isToday || trash?.next?.isTomorrow ? trash.next : null;
  const hasPhotos = photos.length > 0 && slideshow?.enabled;

  /** Konfigurierte Heizräume in derselben Reihenfolge wie im Smart-Home-Panel. */
  const roomTemperatures = useMemo(() => {
    const entities = new Map(
      (homeAssistant?.entities ?? []).map((entity) => [entity.entityId, entity]),
    );

    return (config?.smartHomeActions ?? [])
      .filter((action) => action.kind === 'climate' && action.entityId)
      .map((action) => {
        const entity = entities.get(action.entityId!);
        const finite = (value: unknown) =>
          typeof value === 'number' && Number.isFinite(value) ? value : undefined;
        return {
          id: action.id,
          label: action.label,
          temperature: finite(entity?.currentTemperature),
          // Manche Thermostate (z.B. Küche) melden keine Ist-Temperatur —
          // dann wenigstens den Sollwert zeigen statt eines Strichs.
          target: finite(entity?.temperature),
          available: entity?.state !== 'unavailable',
        };
      });
  }, [config?.smartHomeActions, homeAssistant?.entities]);

  const climateAction = climateId
    ? config?.smartHomeActions.find((action) => action.id === climateId)
    : undefined;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[75] overflow-hidden bg-surface-900 animate-fade-in"
        style={DARK_VARS}
        onPointerDown={(event) => {
          // Temperaturkacheln und Sollwert-Popup bedienen sich im Ruhemodus.
          if ((event.target as Element).closest?.('[data-keep-idle]')) return;
          onWake();
        }}
      >
        {hasPhotos && slideshow && (
          <PhotoSlideshow photos={photos} config={slideshow} className="absolute inset-0" />
        )}

        {/* Ohne Bilder trägt der Cindralux-Hintergrund die Fläche. */}
        {!hasPhotos && (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-40"
            style={{
              backgroundImage: config?.appearance.background
                ? `url(/cindralux/${config.appearance.background})`
                : undefined,
            }}
          />
        )}

        {/* Verlauf, damit die Schrift auf jedem Bild lesbar bleibt. */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.25) 38%, rgba(0,0,0,0.35) 62%, rgba(0,0,0,0.85) 100%)',
          }}
        />

        {/*
          Einbrennschutz: Nur der Text-/Ziffernbereich wandert — genau das ist
          die grossflaechige, kontrastreiche, sonst stundenlang unbewegte
          Flaeche. Der Bildhintergrund bewegt sich bereits über die Diashow.
          Dieselbe Transition-Dauer wie im uebrigen Dashboard (useNightMode).
        */}
        <div
          className="relative flex h-full flex-col justify-between p-[4vh]"
          style={{
            transform: shift ? `translate(${shift.x}px, ${shift.y}px)` : undefined,
            transition: 'transform 4s linear',
          }}
        >
          {/* Oben: Uhr und Datum */}
          {idle?.showClock !== false && (
            <div>
              <div className="digits text-[clamp(4rem,13vw,11rem)] font-extralight leading-none tracking-tight text-zinc-50">
                {String(now.getHours()).padStart(2, '0')}
                <span className="relative mx-2 inline-block text-accent/80">
                  :
                  {/* Sekunden sitzen in der Luecke zwischen den beiden Punkten
                      des Doppelpunkts — die Uhr bleibt optisch HH:MM, die
                      Sekunden sind nur ein leises Lebenszeichen darin.
                      Nicht top-1/2: Die Mitte des Glyphenkastens ist nicht die
                      Mitte der Luecke — der Doppelpunkt sitzt in seinem Kasten
                      etwas hoch. Per getBoundingClientRect() vermessen statt
                      geschaetzt: oberer Punkt endet bei 43.9% der Kastenhoehe,
                      unterer beginnt bei 72.1% — die Mitte der Luecke liegt
                      exakt bei 58%, nicht bei 55% (das klebte sichtbar am
                      oberen Punkt, ca. 5px zu hoch). */}
                  {showSeconds && (
                    <span className="digits absolute left-1/2 top-[58%] -translate-x-1/2 -translate-y-1/2 text-[clamp(0.75rem,1.6vw,1.35rem)] font-light leading-none text-accent/70">
                      {String(now.getSeconds()).padStart(2, '0')}
                    </span>
                  )}
                </span>
                {String(now.getMinutes()).padStart(2, '0')}
              </div>
              <div className="mt-3 text-[clamp(1rem,2vw,1.6rem)] font-light text-zinc-300">
                {formatWeekday(now)}, {formatDateLong(now)}
              </div>
            </div>
          )}

          {/* Zwischen Uhr und Temperaturen: Schlagzeilen. */}
          {idle?.news?.enabled !== false && <IdleNewsTicker />}

          {/* Mittig: Raumtemperaturen groß genug für den Blick aus der Entfernung. */}
          {roomTemperatures.length > 0 && (
            <section aria-label="Aktuelle Raumtemperaturen" className="w-full max-w-5xl self-center">
              <div className="mb-2 flex items-center gap-2 text-[clamp(0.7rem,1.1vw,0.9rem)] uppercase tracking-label text-zinc-300">
                <Thermometer size={17} strokeWidth={1.7} className="text-accent" />
                Raumtemperaturen
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {roomTemperatures.map((room) => (
                  <button
                    type="button"
                    data-temperature-room={room.id}
                    data-keep-idle
                    key={room.id}
                    onClick={() => setClimateId(room.id)}
                    aria-label={`${room.label}: Temperatur einstellen`}
                    className="touchable rounded-[6px] border border-white/15 bg-black/55 px-4 py-3 text-left shadow-lg backdrop-blur-md transition-colors active:border-accent/70 active:bg-black/75"
                  >
                    <div className="truncate text-[clamp(0.85rem,1.4vw,1.1rem)] font-medium text-zinc-200">
                      {room.label}
                    </div>
                    <div
                      className={cx(
                        'digits mt-1 whitespace-nowrap text-[clamp(2rem,4.2vw,3.8rem)] font-light leading-none',
                        room.available && room.temperature !== undefined
                          ? 'text-zinc-50'
                          : 'text-zinc-500',
                      )}
                    >
                      {!room.available
                        ? '— °C'
                        : room.temperature !== undefined
                          ? `${room.temperature.toFixed(1).replace('.0', '')} °C`
                          : room.target !== undefined
                            ? `${room.target.toFixed(1).replace('.0', '')} °C`
                            : '— °C'}
                    </div>
                    {room.available && room.temperature === undefined && room.target !== undefined && (
                      <div className="mt-1 text-2xs uppercase tracking-label text-zinc-400">
                        Soll · keine Messung
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Unten: Wetter, Termine und Weltuhren */}
          <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-8">
            {idle?.showAgenda !== false && (
              <div className="min-w-0 max-w-2xl">
                {urgentTrash && (
                  <div
                    className="mb-4 inline-flex items-center gap-3 rounded-[4px] border px-5 py-4"
                    style={{
                      borderColor: withAlpha(urgentTrash.color, 0.5),
                      background: withAlpha(urgentTrash.color, 0.14),
                      color: urgentTrash.color,
                    }}
                  >
                    <AlertTriangle size={24} strokeWidth={1.9} />
                    <span className="text-xl">
                      {urgentTrash.label} {urgentTrash.isToday ? 'heute' : 'morgen'}
                    </span>
                  </div>
                )}

                {upcoming.length > 0 ? (
                  <ul className="space-y-2">
                    {upcoming.map((event) => (
                      <li key={event.id} className="flex items-center gap-3">
                        <span
                          className="h-7 w-1 shrink-0 rounded-full"
                          style={{ background: event.calendarColor }}
                        />
                        <span className="digits w-24 shrink-0 text-[clamp(0.85rem,1.3vw,1.05rem)] text-zinc-300">
                          {event.allDay ? 'ganztägig' : formatTime(event.start)}
                        </span>
                        <span className="truncate text-[clamp(0.95rem,1.5vw,1.25rem)] text-zinc-50">
                          {event.title}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-zinc-400">
                    <Clock3 size={15} strokeWidth={1.6} />
                    Heute steht nichts mehr an.
                  </p>
                )}
              </div>
            )}

            {idle?.showWeather !== false && weather && (
              <div className="flex items-center gap-5">
                <WeatherGlyph icon={weather.icon} size={64} strokeWidth={1} />
                <div>
                  <div className="digits text-[clamp(2.5rem,5vw,4rem)] font-extralight leading-none text-zinc-50">
                    {formatTemp(weather.temperature)}
                  </div>
                  <div className="mt-2 text-sm text-zinc-300">{weather.description}</div>
                  <div className="digits mt-1 text-2xs text-zinc-500">
                    {formatTemp(weather.low)} / {formatTemp(weather.high)} · {weather.locationName}
                  </div>
                </div>
              </div>
            )}
          </div>

          {idle?.showWorldClocks && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {WORLD_CLOCK_CITIES.map((city) => {
                const hour = hourInZone(now, city.timezone);
                const isNight = hour < 6 || hour >= 20;
                return (
                  <div
                    key={city.timezone}
                    className="rounded-[6px] border border-zinc-50/10 bg-black/30 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-2xs uppercase tracking-label text-zinc-500">
                        {city.name}
                      </span>
                      <span
                        className={cx(
                          'h-1 w-1 shrink-0 rounded-full',
                          isNight ? 'bg-zinc-500' : 'bg-accent/85',
                        )}
                      />
                    </div>
                    <div className="digits mt-0.5 text-[clamp(0.9rem,1.8vw,1.4rem)] font-light text-zinc-50/90">
                      {formatTimeInZone(now, city.timezone)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          </div>
        </div>

        <p
          className={cx(
            'absolute inset-x-0 bottom-3 text-center text-3xs uppercase tracking-label text-zinc-600',
          )}
        >
          Bildschirm berühren
        </p>

        {climateAction && (
          <IdleClimatePopup
            key={climateAction.id}
            action={climateAction}
            entity={homeAssistant?.entities.find(
              (entity) => entity.entityId === climateAction.entityId,
            )}
            onClose={() => setClimateId(null)}
          />
        )}
      </div>
    </Portal>
  );
}
