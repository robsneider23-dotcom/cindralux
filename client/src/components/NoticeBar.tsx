import { Cake, Snowflake } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useCalendarData, useDashboard } from "@/lib/store";
import { useClock } from "@/hooks/useClock";
import { formatTemp, toDateKey } from "@/lib/format";

/**
 * Hinweisleiste unter der Kopfzeile. Zeigt nur, was heute wirklich zählt:
 * einen Geburtstag am Tag selbst und morgens bei Frost einen Glättehinweis.
 * Ohne Anlass zeichnet sie nichts und nimmt keinen Platz weg.
 */

const BIRTHDAY = /geburtstag|birthday|b-day/i;

/** "Henry geburtstag" -> "Henry". Bleibt nichts übrig, der ganze Titel. */
function birthdayName(title: string): string {
  const name = title.replace(BIRTHDAY, "").replace(/[\s:–-]+$|^[\s:–-]+/g, "").trim();
  return name || title;
}

export function NoticeBar() {
  const { config, weather } = useDashboard();
  const { data: calendar } = useCalendarData();
  const now = useClock(false);
  const extras = config?.extras;

  const birthdays = useMemo(() => {
    if (!extras?.birthdayBanner) return [];
    const todayKey = toDateKey(now);
    return (calendar?.events ?? [])
      .filter((event) => BIRTHDAY.test(event.title))
      .filter((event) => toDateKey(new Date(event.start)) === todayKey)
      .map((event) => ({ id: event.id, name: birthdayName(event.title) }));
  }, [calendar, extras?.birthdayBanner, now]);

  const hour = now.getHours();
  const frost =
    extras?.frostWarning === true &&
    weather !== null &&
    hour >= 5 &&
    hour < 11 &&
    weather.temperature <= 0;

  const notices: { key: string; icon: ReactNode; text: string; tone: string }[] = [];
  for (const birthday of birthdays) {
    notices.push({
      key: `b-${birthday.id}`,
      icon: <Cake size={24} strokeWidth={1.7} />,
      text: `${birthday.name} hat heute Geburtstag`,
      tone: "border-accent/40 bg-accent/[0.12] text-zinc-50",
    });
  }
  if (frost && weather) {
    notices.push({
      key: "frost",
      icon: <Snowflake size={24} strokeWidth={1.7} />,
      text: `Glättegefahr: ${formatTemp(weather.temperature)}, ${weather.description}`,
      tone: "border-signal-info/40 bg-signal-info/[0.12] text-zinc-50",
    });
  }

  if (notices.length === 0) return null;

  return (
    <div className="relative z-10 flex shrink-0 gap-2.5" role="status">
      {notices.map((notice) => (
        <div
          key={notice.key}
          className={`panel flex min-w-0 flex-1 items-center gap-3 border px-5 py-3 text-lg font-medium ${notice.tone}`}
        >
          <span className="shrink-0">{notice.icon}</span>
          <span className="truncate">{notice.text}</span>
        </div>
      ))}
    </div>
  );
}
