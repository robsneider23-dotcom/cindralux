import assert from 'node:assert/strict';
import { test } from 'node:test';
import { htmlToText, parseRss } from '../src/services/news.ts';

test('htmlToText entfernt Tags und löst Entities auf', () => {
  assert.equal(htmlToText('<p>A &amp; B&nbsp;<b>„C“</b> &#8211; &#x263A;</p>'), 'A & B „C“ – ☺');
  assert.equal(htmlToText('<script>alert(1)</script>x'), 'alert(1)x');
});

test('parseRss: CDATA, längster Anriss, Datum, Quelle', () => {
  const xml = `<rss><channel>
    <item><title><![CDATA[Titel &amp; mehr]]></title>
      <description><![CDATA[<img src="x.jpg" /> Kurz]]></description>
      <dc:abstract>Der längere Anrisstext &amp; Kontext</dc:abstract>
      <category>Politik</category><guid>li.1</guid><link>https://example.org/a</link>
      <pubDate>Fri, 18 Dec 2026 13:58:01 GMT</pubDate></item>
    <item><title></title></item>
  </channel></rss>`;
  const [item, ...rest] = parseRss(xml, 'SZ');
  assert.equal(rest.length, 0);
  assert.equal(item!.title, 'Titel & mehr');
  assert.equal(item!.id, 'SZ:li.1');
  assert.equal(item!.source, 'SZ');
  assert.equal(item!.topic, 'general');
  assert.equal(item!.link, 'https://example.org/a');
  assert.equal(parseRss('<item><title>x</title><link>javascript:alert(1)</link></item>', 'X')[0]!.link, undefined);
  assert.equal(item!.topline, 'Politik');
  assert.equal(item!.date, '2026-12-18T13:58:01.000Z');
  assert.deepEqual(item!.blocks, [{ kind: 'text', text: 'Der längere Anrisstext & Kontext' }]);
});
