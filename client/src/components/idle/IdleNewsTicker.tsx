import { Newspaper, X } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState } from 'react';
import type { NewsItem, NewsResponse } from '@shared/types';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { cx } from '@/lib/utils';

/** Server cacht 10 Minuten — öfter fragen bringt nichts. */
const REFRESH_MS = 10 * 60_000;
/** Sekunden Laufzeit je Meldung, damit das Tempo bei jeder Anzahl gleich bleibt. */
const SECONDS_PER_ITEM = 14;

/**
 * Laufleiste mit Schlagzeilen im Ruhebildschirm.
 *
 * Leiste und Popup tragen `data-keep-idle`: Wer eine Meldung antippt und liest,
 * soll nicht das ganze Dashboard aufwecken (siehe useIdle / IdleScreen).
 */
export function IdleNewsTicker() {
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [open, setOpen] = useState<NewsItem | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .news()
        .then((result) => alive && setNews(result))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const items = news?.items ?? [];
  if (items.length === 0) return null;

  return (
    <>
      <div
        data-keep-idle
        className="flex items-stretch overflow-hidden rounded-[6px] border border-zinc-50/10 bg-black/45 backdrop-blur-md"
      >
        <div className="flex shrink-0 items-center gap-2.5 border-r border-zinc-50/10 px-4 text-sm uppercase tracking-label text-accent">
          <Newspaper size={22} strokeWidth={1.7} />
          News
        </div>
        <div
          className="min-w-0 flex-1 overflow-hidden"
          style={{ maskImage: 'linear-gradient(90deg, transparent, black 3%, black 97%, transparent)' }}
        >
          {/* Zweimal hintereinander, damit die Animation bei -50 % nahtlos neu beginnt. */}
          <div
            className="flex w-max animate-ticker"
            style={{
              ['--ticker-duration' as string]: `${items.length * SECONDS_PER_ITEM}s`,
              animationPlayState: open ? 'paused' : 'running',
            }}
          >
            {[0, 1].map((copy) =>
              items.map((item) => (
                <button
                  type="button"
                  key={`${copy}-${item.id}`}
                  aria-hidden={copy === 1}
                  tabIndex={copy === 1 ? -1 : undefined}
                  onClick={() => setOpen(item)}
                  className="touchable flex shrink-0 items-center gap-3 px-6 py-4 text-[clamp(1.15rem,2.3vw,1.8rem)] text-zinc-50 active:text-accent"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent/80" />
                  <span className="text-[0.6em] uppercase tracking-label text-accent/90">{item.source}</span>
                  <span className="whitespace-nowrap">{item.title}</span>
                </button>
              )),
            )}
          </div>
        </div>
      </div>

      {open && <NewsPopup item={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function NewsPopup({ item, onClose }: { item: NewsItem; onClose: () => void }) {
  return (
    // Liegt im Einbrennschutz-Bereich: dessen transform macht fixed zu 'voller Bereich', das reicht.
    <div
      data-keep-idle
      className="fixed inset-0 z-20 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
        className="flex max-h-[86vh] w-full max-w-3xl flex-col rounded-[10px] border border-white/15 bg-zinc-950/92 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-4 border-b border-white/10 p-5">
          <div className="min-w-0 flex-1">
            <div className="text-sm uppercase tracking-label text-accent">
              {item.source}
              {item.topline && <span className="text-zinc-400"> · {item.topline}</span>}
            </div>
            <h2 className="mt-1 text-[clamp(1.3rem,2.6vw,2rem)] font-medium leading-tight text-zinc-50">
              {item.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Meldung schließen"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-zinc-100 active:bg-white/20"
          >
            <X size={28} strokeWidth={1.8} />
          </button>
        </div>

        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-5 py-4">
          {item.blocks.length === 0 ? (
            <p className="text-lg text-zinc-400">Zu dieser Meldung gibt es keinen Text.</p>
          ) : (
            item.blocks.map((block, index) =>
              block.kind === 'headline' ? (
                <h3 key={index} className="mb-2 mt-5 text-xl font-medium text-zinc-100">
                  {block.text}
                </h3>
              ) : (
                <p
                  key={index}
                  className={cx(
                    'mb-3 text-[clamp(1rem,1.6vw,1.2rem)] leading-relaxed text-zinc-300',
                    index === 0 && 'text-zinc-100',
                  )}
                >
                  {block.text}
                </p>
              ),
            )
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-white/10 px-5 py-3 text-2xs uppercase tracking-label text-zinc-500">
          {item.link && <QrCode text={item.link} />}
          <div>
            {item.link && <div className="mb-1 text-sm normal-case tracking-normal text-zinc-300">Ganzen Artikel am Handy lesen: Code scannen.</div>}
            Quelle: {item.source}
            {item.date && ` · ${formatTime(item.date)} Uhr`} · Anrisstext aus dem RSS-Feed
          </div>
        </div>
      </div>
    </div>
  );
}

/** QR-Code als SVG — weiß hinterlegt, sonst lesen ihn Handykameras auf dunklem Grund schlecht. */
function QrCode({ text }: { text: string }) {
  const qr = useMemo(() => {
    try {
      const code = qrcode(0, 'M');
      code.addData(text);
      code.make();
      const size = code.getModuleCount();
      let path = '';
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
        }
      }
      return { size, path };
    } catch {
      return null; // Adresse zu lang für einen QR-Code — dann eben ohne.
    }
  }, [text]);
  if (!qr) return null;
  return (
    <svg
      viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`}
      className="h-28 w-28 shrink-0 rounded-[4px] bg-white"
      role="img"
      aria-label="QR-Code zum Artikel"
    >
      <path d={qr.path} fill="#000" />
    </svg>
  );
}
