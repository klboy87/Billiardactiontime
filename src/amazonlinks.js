// Amazon word links (the owner asked for the site to be Amazon tagged, Dec 17 2026): the first time an article
// mentions a pool product ("cue chalk", "jump cue", "pool glove"...), that word links to an Amazon search for it
// with the site's Associates tag (AMAZON_TAG). At most MAX links per article; text inside existing links and
// headings is never touched. Clicks are counted by public/track-out.js like the gear links.

const MAX = 4;

// [phrases (the text we look for), Amazon search]. Longer, more specific phrases are tried first.
const WORDS = [
  [['break jump cue', 'jump-break cue'], 'break jump pool cue'],
  [['carbon fiber shaft', 'carbon-fiber shaft', 'carbon fiber shafts'], 'carbon fiber pool cue shaft'],
  [['low deflection shaft', 'low-deflection shaft', 'low-deflection shafts'], 'low deflection pool cue shaft'],
  [['jim rempe training ball', 'training cue ball', 'measles ball', 'training ball'], 'pool training cue ball'],
  [['magic rack', 'rack template', 'racking template'], 'magic rack pool template'],
  [['mechanical bridge', 'bridge head', 'bridge stick'], 'pool cue bridge head'],
  [['billiard glove', 'pool glove', 'bridge-hand glove', 'bridge hand glove'], 'billiard glove'],
  [['tip shaper', 'tip scuffer', 'tip tool', 'tip pick'], 'pool cue tip tool'],
  [['shaft slicker', 'shaft cleaner', 'shaft burnisher'], 'pool cue shaft cleaner'],
  [['joint protectors', 'joint protector'], 'pool cue joint protectors'],
  [['cue extension', 'butt extension'], 'pool cue extension'],
  [['chalk holder'], 'pool chalk holder'],
  [['cue chalk', 'pool chalk', 'billiard chalk'], 'pool cue chalk'],
  [['cue tips', 'cue tip'], 'pool cue tips'],
  [['cue case', 'cue cases'], 'pool cue case'],
  [['break cue', 'break cues'], 'break cue'],
  [['jump cue', 'jump cues'], 'jump cue'],
  [['cue rack', 'wall rack'], 'pool cue wall rack'],
  [['table brush', 'pool table brush'], 'pool table brush'],
  [['ball cleaner', 'ball polisher'], 'billiard ball cleaner'],
  [['table cover', 'pool table cover'], 'pool table cover'],
  [['pool table light', 'table light'], 'pool table light'],
  [['billiard cloth', 'table cloth', 'pool table cloth'], 'pool table cloth'],
  [['ball set', 'pool balls', 'billiard balls'], 'pool ball set'],
  [['triangle rack', 'ball rack', 'diamond rack'], 'pool ball rack'],
  [['playing cue', 'pool cue', 'pool cues', 'cue stick', 'cue sticks'], 'pool cue'],
  [['pool table', 'pool tables', 'billiard table', 'billiards table'], 'pool table'],
  [['chalk'], 'pool cue chalk'],
  [['glove', 'gloves'], 'billiard glove'],
  [['cue ball'], 'pool training cue ball'],
];
const LIST = WORDS.flatMap(([phrases, q]) => phrases.map(p => ({ p, q }))).sort((a, b) => b.p.length - a.p.length);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reFor = p => new RegExp(`(^|[^\\w-])(${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')})(?![\\w-])`, 'i');

export const amazonSearch = (tag, q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}&tag=${encodeURIComponent(tag)}`;

// Returns { html, added }.
export function linkAmazonWords(html, tag, { max = MAX } = {}) {
  if (!tag || !html) return { html, added: 0 };
  // Tokens: tags stay as they are; text outside <a>, headings, <figcaption>, <code> and <button> can get links.
  const parts = String(html).split(/(<[^>]+>)/);
  let skip = 0;
  const toks = parts.map(s => {
    if (s.startsWith('<')) {
      const m = s.match(/^<(\/?)(a|h[1-6]|figcaption|code|button|script|style|summary|label)\b/i);
      if (m) skip += m[1] ? -1 : (s.endsWith('/>') ? 0 : 1);
      return { s, tag: true };
    }
    return { s, tag: false, ok: skip <= 0 };
  });
  const usedQ = new Set();
  let added = 0;
  for (const { p, q } of LIST) {
    if (added >= max) break;
    if (usedQ.has(q)) continue;
    const re = reFor(p);
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.tag || !t.ok) continue;
      const m = re.exec(t.s);
      if (!m) continue;
      const start = m.index + m[1].length, word = m[2];
      const link = `<a href="${esc(amazonSearch(tag, q))}" target="_blank" rel="sponsored nofollow noopener" class="amz-word">${word}</a>`;
      toks.splice(i, 1, { s: t.s.slice(0, start), tag: false, ok: true }, { s: link, tag: true }, { s: t.s.slice(start + word.length), tag: false, ok: true });
      usedQ.add(q); added++;
      break;
    }
  }
  return { html: toks.map(t => t.s).join(''), added };
}

export const DISCLOSURE = '<p class="muted amz-note" style="font-size:13px">As an Amazon Associate we earn from qualifying purchases. Product links go to Amazon; buying through them costs you nothing extra and helps keep this site free.</p>';
