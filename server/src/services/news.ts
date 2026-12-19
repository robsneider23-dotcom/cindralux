import type { NewsItem, NewsResponse, NewsTopic } from '../../../shared/types.ts';
import { describeError, fetchWithTimeout } from '../lib/http.ts';
import { loadConfig } from './config.ts';

/**
 * Schlagzeilen für die Laufleiste im Ruhebildschirm.
 *
 * Quellen sind die öffentlichen RSS-Feeds der Redaktionen (Nachrichten, KI, Tech, Auto, Gastro). Die liefern nur
 * Schlagzeile und Anrisstext, keinen Volltext — mehr zeigt das Popup daher
 * auch nicht. HTML aus den Feeds wird hier zu reinem Text; der Client rendert
 * nie Fremd-HTML.
 */
// Bewusst keine tagesschau (Wunsch des Nutzers).
const FEEDS: { source: string; topic: NewsTopic; url: string }[] = [
  { source: 'WELT', topic: 'general', url: 'https://www.welt.de/feeds/topnews.rss' },
  { source: 'n-tv', topic: 'general', url: 'https://www.n-tv.de/rss' },
  { source: 'SZ', topic: 'general', url: 'https://rss.sueddeutsche.de/rss/Topthemen' },
  { source: 'KI · The Decoder', topic: 'ai', url: 'https://the-decoder.de/feed/' },
  { source: 'Tech · heise', topic: 'tech', url: 'https://www.heise.de/rss/heise.rdf' },
  { source: 'Auto · n-tv', topic: 'auto', url: 'https://www.n-tv.de/auto/rss' },
  { source: 'Gastro · AHGZ', topic: 'gastro', url: 'https://www.ahgz.de/feed' },
  { source: 'Gastro · Gastgewerbe-Magazin', topic: 'gastro', url: 'https://www.gastgewerbe-magazin.de/feed' },
];
const PER_FEED = 5;
const CACHE_MS = 10 * 60_000;

let cache: { at: number; items: NewsItem[] } | null = null;

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  shy: '', ndash: '–', mdash: '—', bdquo: '„', ldquo: '“', rdquo: '”', hellip: '…',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const point = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Tags weg, Entities auflösen, Leerraum glätten. */
export function htmlToText(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Inhalt eines XML-Elements; CDATA wird ausgepackt, sonst Entities einmal aufgelöst. */
function tag(xml: string, name: string): string | undefined {
  const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  if (!match) return undefined;
  const raw = match[1]!.trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return cdata ? cdata[1] : decodeEntities(raw);
}

// shortcut: RSS per Regex statt XML-Parser — reicht für die drei bekannten Feeds, bei neuen Quellen (Atom o.ä.) einen Parser nehmen.
export function parseRss(xml: string, source: string, topic: NewsTopic = 'general'): NewsItem[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  return items.flatMap((item, index): NewsItem[] => {
    const title = htmlToText(tag(item, 'title') ?? '');
    if (!title) return [];
    // SZ packt den Anriss in dc:abstract, n-tv/WELT in description bzw. content:encoded.
    const teaser = [tag(item, 'dc:abstract'), tag(item, 'description'), tag(item, 'content:encoded')]
      .map((value) => htmlToText(value ?? ''))
      .reduce((best, value) => (value.length > best.length ? value : best), '');
    const date = tag(item, 'pubDate');
    const parsed = date ? new Date(date) : undefined;
    const link = (tag(item, 'link') ?? '').trim();
    return [{
      id: `${source}:${tag(item, 'guid') ?? tag(item, 'link') ?? index}`,
      source,
      topic,
      // Nur http(s): der Link landet als QR-Code auf dem Bildschirm.
      link: /^https?:\/\//i.test(link) ? link : undefined,
      topline: htmlToText(tag(item, 'category') ?? '') || undefined,
      title,
      date: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : undefined,
      blocks: teaser ? [{ kind: 'text', text: teaser }] : [],
    }];
  });
}

/** Abwechselnd aus jeder Quelle, damit keine Redaktion die Leiste dominiert. */
function interleave(lists: NewsItem[][]): NewsItem[] {
  const out: NewsItem[] = [];
  for (let i = 0; i < Math.max(0, ...lists.map((list) => list.length)); i++) {
    for (const list of lists) if (list[i]) out.push(list[i]!);
  }
  return out;
}

async function fetchFeed(feed: (typeof FEEDS)[number]): Promise<NewsItem[]> {
  const response = await fetchWithTimeout(feed.url, { headers: { accept: 'application/rss+xml, application/xml, text/xml' } }, 10_000, { maxBytes: 2 * 1024 * 1024 });
  if (!response.ok) throw new Error(`${feed.source}: HTTP ${response.status}`);
  return parseRss(await response.text(), feed.source, feed.topic).slice(0, PER_FEED);
}

export async function getNews(): Promise<NewsResponse> {
  const topics = (await loadConfig()).idle.news;
  // Der Cache hält alle Themen; gefiltert wird erst bei der Ausgabe.
  const answer = (message?: string): NewsResponse => {
    const items = (cache?.items ?? []).filter((item) => topics[item.topic]);
    return {
      items,
      source: [...new Set(items.map((item) => item.source))].join(', '),
      fetchedAt: cache ? new Date(cache.at).toISOString() : undefined,
      message,
    };
  };
  if (cache && Date.now() - cache.at < CACHE_MS) return answer();
  const results = await Promise.allSettled(FEEDS.map(fetchFeed));
  for (const result of results) {
    if (result.status === 'rejected') console.warn(`[news] ${describeError(result.reason)}`);
  }
  const items = interleave(results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])));
  if (items.length === 0) return answer('Nachrichten gerade nicht erreichbar.'); // lieber veraltet als leer
  cache = { at: Date.now(), items };
  return answer();
}
