// Turn a messy pasted recipe (plain text, HTML or schema.org JSON-LD) into
// { title, servings, ingredients, steps, source }.
import {
  NUM, SEP, parseNum, matchUnit, matchCountUnit, toMetric, densityFor, scanMeasures,
  extractMeasures, convertText, convertTemps, convertSizes, hasFahrenheitContext, UNITS,
} from './units.js';

// ---------------------------------------------------------------- text helpers
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾',
  frac13: '⅓', frac23: '⅔', frac18: '⅛', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', hellip: '…', times: '×', eacute: 'é', egrave: 'è', ntilde: 'ñ', reg: '®', copy: '©',
};
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
export function htmlToText(html) {
  let s = String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|button|form|nav|footer)\b[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|li|ul|ol|h[1-6]|tr|td|th|table|section|article|header|aside|main|figure|figcaption|dt|dd|blockquote|pre)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(s);
}
const looksLikeHtml = (t) => (t.match(/<\/?(?:div|p|li|span|ul|ol|h\d|a|br|script|section)\b/gi) || []).length >= 3;

export function cleanLine(l) {
  let t = String(l).replace(/[\u200b-\u200d\ufeff]/g, '').trim();
  // Markdown from AI chats or notes apps: a "## Filling" or "**Filling**" line is a subheading
  // (a single "# Title" is just the title)
  const h1 = t.match(/^#\s+(.+?)\s*#*$/);
  if (h1) t = h1[1];
  const md = t.match(/^#{2,6}\s+(.+?)\s*#*$/) || t.match(/^(?:\*\*|__)([^*_]+?)(?:\*\*|__)\s*:?$/);
  if (md) t = `${md[1].replace(/:$/, '')}:`;
  t = t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
  return t
    .replace(/[\u00a0\t]/g, ' ')
    .replace(/^[\s▢☐□■▪●•◦‣∙·✓✔✅*>]+/, '')
    .replace(/^[-–—]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- ingredient lines
const WORDNUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, half: 0.5, dozen: 12, 'a dozen': 12 };
const WORD_ALT = 'a dozen|dozen|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half';
const LEAD_RE = new RegExp(`^(${NUM}|(?:${WORD_ALT})(?![a-z]))(?:${SEP}(${NUM}|(?:two|three|four|five|six|seven|eight|nine|ten|twelve)(?![a-z])))?`, 'i');
const leadNum = (s) => (WORDNUM[s.toLowerCase()] != null ? WORDNUM[s.toLowerCase()] : parseNum(s));
const QTY_ONLY = new RegExp(`^${NUM}(?:${SEP}${NUM})?$`);

function startsWithQty(l) { return new RegExp(`^${NUM}`).test(l); }

const MEASURE_ONLY_JUNK = /\b(?:about|approx\.?|approximately|scant|heaping|heaped|generous|total|each|or|plus|and)\b|[~\/,;+=≈]/gi;
function measuresIn(text) { return scanMeasures(text); }
function isMeasureOnly(inner) {
  const found = measuresIn(inner);
  if (!found.length) return false;
  let rest = inner;
  for (const f of [...found].reverse()) rest = rest.slice(0, f.index) + rest.slice(f.index + f.length);
  return rest.replace(MEASURE_ONLY_JUNK, '').replace(/[.\s-]/g, '') === '';
}
function hasMeasure(inner) { return measuresIn(inner).length > 0 || /inch|["”]|cm\b|mm\b/i.test(inner); }

// Recipe-plugin clutter: "(Note 1)", "((…))", "(, sifted)"
export function tidyNotes(s) {
  let t = String(s).replace(/\(\s*(?:see )?notes?\s*\d*\s*\)/gi, '');
  for (let i = 0; i < 3; i++) t = t.replace(/\(\s*\(([^()]*)\)\s*\)/g, '($1)');
  t = t.replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/\(\s*\)/g, '');
  return t.replace(/\s+\)/g, ')').replace(/\(\s+/g, '(').replace(/\s+([,;])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

export function parseIngredient(rawLine, { assumeF = true } = {}) {
  const raw = cleanLine(rawLine);
  const line = tidyNotes(raw);
  let qty = null, qtyMax = null, unit = null, size = null, kind = null;
  let rest = line;
  const lead = line.match(LEAD_RE);
  if (lead) {
    const q = leadNum(lead[1]);
    const q2 = lead[2] ? leadNum(lead[2]) : null;
    let r = line.slice(lead[0].length);
    const inchM = r.match(/^\s*-?\s*(?:inch(?:es)?(?![a-z])|in\.(?=\s)|["”″])\s*-?\s*/i);
    const isWord = /^[a-z]/i.test(lead[1]);
    if (inchM && !isWord) {
      // "1-inch piece ginger": one piece, 2.5 cm long
      size = `(${convertSizes(`${lead[0]}-inch`).trim()})`;
      qty = 1; rest = r.slice(inchM[0].length);
    } else {
      qty = q; qtyMax = q2; r = r.trim().replace(/^[x×]\s+/, '');
      const pm = r.match(/^\(([^)]*)\)\s*/);
      if (pm && hasMeasure(pm[1])) {
        size = `(${convertText(pm[1], { assumeF, greedyDot: true }).replace(/-(?=\s|$)/, '').trim()})`;
        r = r.slice(pm[0].length);
      } else {
        // "2 15-oz. cans", "1 3-lb. chicken", "1 2-inch piece"
        const sm = r.match(new RegExp(`^(${NUM})\\s*-?\\s*`));
        const im = r.match(new RegExp(`^${NUM}\\s*-?\\s*(?:inch(?:es)?(?![a-z])|in\\.(?=\\s)|["”″])-?\\s*`, 'i'));
        if (im) {
          size = `(${convertSizes(im[0].replace(/-?\s*$/, '')).trim()})`;
          r = r.slice(im[0].length);
        } else if (sm) {
          const u = matchUnit(r.slice(sm[0].length), { count: false });
          if (u && (u.kind === 'wt' || u.kind === 'vol')) {
            const after = r.slice(sm[0].length + u.len).replace(/^-?\s*/, '');
            if (matchCountUnit(after) || isWord) {
              size = `(${convertText(r.slice(0, sm[0].length + u.len), { greedyDot: true }).trim()})`;
              r = after;
            }
          }
        }
      }
      const um = matchUnit(r);
      if (um) { unit = um.canon; kind = um.kind; r = r.slice(um.len).trim(); }
      if (/^(a|an)$/i.test(lead[1]) && !um && !size) { qty = null; qtyMax = null; r = line; }
      if (/^half$/i.test(lead[1]) && !um) { qty = null; r = line; }
      rest = r;
    }
  }

  // Alternative measures that repeat the main one: "1 cup (125 g)", "1 cup/240 ml", "2 sticks (1 cup)"
  let metricOverride = null;
  if (unit && kind !== 'count') {
    const takeAlt = (inner) => {
      if (kind === 'spoon') return;
      for (const f of measuresIn(inner)) {
        if (['g', 'kg', 'ml', 'l', 'cl', 'dl'].includes(f.canon) && !metricOverride) {
          metricOverride = toMetric(f.qty, f.qtyMax, f.canon, '');
        }
      }
    };
    const slash = rest.match(new RegExp(`^\\/\\s*(${NUM}(?:${SEP}${NUM})?\\s*[a-z.]+)\\s*`, 'i'));
    if (slash && isMeasureOnly(slash[1])) { takeAlt(slash[1]); rest = rest.slice(slash[0].length); }
    rest = rest.replace(/\s*\(([^()]*)\)/g, (m, inner) => (isMeasureOnly(inner) ? (takeAlt(inner), '') : m));
  }
  rest = rest.replace(/^of\s+/i, '').replace(/^[,;:]\s*/, '').replace(/\s+/g, ' ').trim();

  let main;
  if (metricOverride) main = { ...metricOverride, density: densityFor(rest) };
  else if (unit) main = toMetric(qty, qtyMax, unit, rest);
  else main = { qty, qtyMax, unit: null, density: densityFor(rest) };

  const conv = convertSizes(convertTemps(rest, assumeF));
  const { tpl, measures } = extractMeasures(conv, { greedyDot: true });
  return {
    type: 'item', raw, qty: main.qty, qtyMax: main.qtyMax, unit: main.unit, density: main.density || null,
    size, name: tpl, measures, origQty: qty,
  };
}

// ---------------------------------------------------------------- headers and junk
const ING_H = /^(?:ingredients?|ingredient list|what you['’]?ll need|you['’]?ll need|shopping list)\b/i;
const METHOD_H = /^(?:instructions?|directions?|method|preparation|steps|how to make(?: it| this(?: recipe)?)?|procedure|to make)\b/i;
const END_H = /^(?:notes?|recipe notes?|cook['’]?s['’]? notes?|chef['’]?s notes?|tips?(?: & tricks)?|nutrition(?: facts| information| info)?|nutritional|did you make|tried this|made this|rate this|leave a (?:comment|review|reply)|comments?|reviews?|\d+ (?:comments|reviews|ratings)|related|more recipes|you (?:may|might) also like|calories|course|cuisine|keyword|author|how would you rate|share this|faq|storage|serving size|video|reader interactions|similar recipes|recipe card|subscribe|sign up|newsletter|about (?:the )?author|explore more|more from|popular|trending|filed under|categories|tags)\b/i;
const isHeaderish = (l, re, max = 50) => (re === END_H ? l.length <= 90 && re.test(l) : l.length <= max && re.test(l) && !/[.!?]$/.test(l));

const ING_JUNK = /^(?:us customary|us\b|metric|imperial|cups?\s*\/\s*grams|\d+x(?:\s*\d+x)*|½x|cook mode|prevent (?:your )?screen|scale\b|add to (?:shopping )?list|add all|print|pin|rate|save|advertisement|ad\b|sponsored|shop (?:the )?ingredients|order ingredients|instacart|get (?:the )?ingredients|deselect all|select all|check all|uncheck|show more|grocery|jump to|skip to|equipment)\b/i;
const STEP_JUNK = /^(?:advertisement|ad\b|sponsored|print|pin|share|save|video|watch|play|jump to|scroll|photo(?:graph)?(?:s)? by|food styl|prop styl|recipe by|image|credit|loading|close|cook mode|prevent (?:your )?screen)\b/i;

const HEAD_WORDS = 'sauce|dressing|toppings?|garnish(?:es)?|filling|crust|assembly|marinade|glaze|frosting|icing|to serve|for serving|salad|dough|batter|base|syrup|spice mix|spice rub|rub|streusel|vinaigrette|pickles?|slaw|meatballs|cake|pastry|optional|serving|sides?|soup|curry|paste|stock|broth|noodles|rice|chicken|vegetables|topping|crumble|custard|cream';
export function isIngredientHeading(l) {
  if (startsWithQty(l)) return false;
  if (l.length > 60) return false;
  if (/:$/.test(l)) return true;
  if (/^for (?:the |a |an )?[a-z]/i.test(l) && l.split(/\s+/).length <= 6 && !/,/.test(l)) return true;
  if (/^to (?:serve|finish|garnish|decorate|assemble|top)\b/i.test(l) && l.split(/\s+/).length <= 4 && !/,/.test(l)) return true;
  if (/[A-Z]{3}/.test(l) && l === l.toUpperCase() && l.length < 40) return true;
  const words = l.split(/\s+/);
  if (words.length === 1 && new RegExp(`^(?:${HEAD_WORDS})$`, 'i').test(l) && /^[A-Z]/.test(l)) return true;
  if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Z&(]/.test(w) || /^(?:and|or|the|for|of|a|to|with)$/.test(w)) &&
      new RegExp(`(?:${HEAD_WORDS})$`, 'i').test(l)) return true;
  return false;
}
const cleanHeading = (l) => l.replace(/:$/, '').trim();

const SERV_RE = /^(serves|servings?|yields?|makes|portions?)\b\s*:?\s*(.*)$/i;
const SERV2 = new RegExp(`^(${NUM})(?:${SEP}(${NUM}))?\\s+(servings?|portions?|people)\\b`, 'i');
export function parseServings(text, { assumeF = true } = {}) {
  let t = cleanLine(String(text || ''));
  if (!t) return null;
  let pre = '';
  let m = t.match(SERV_RE);
  if (m) {
    if (/serving size/i.test(t)) return null;
    const label = m[1].toLowerCase();
    t = m[2].trim();
    if (/^(serves|makes)$/.test(label)) pre = `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} `;
  } else if (!SERV2.test(t) && !/^\d+$/.test(t)) return null;
  const nm = t.match(new RegExp(`(${NUM})(?:${SEP}(${NUM}))?`));
  if (!nm) return pre ? null : null;
  let post = t.slice(nm.index + nm[0].length);
  const before = t.slice(0, nm.index);
  if (!pre && !/[a-z]/i.test(post)) post = ' servings';
  post = convertText(post, { assumeF });
  return { pre: pre + before, qty: parseNum(nm[1]), qtyMax: nm[2] ? parseNum(nm[2]) : null, post };
}

// ---------------------------------------------------------------- title
const TITLE_JUNK = /^(?:jump to|skip to|print|pin|save|share|rate|home|menu|search|recipes?|subscribe|sign (?:in|up)|log ?in|newsletter|advertisement|ad\b|close|open|toggle|facebook|twitter|pinterest|instagram|email|yummly|reviews?|comments?|leave a|watch|video|cook mode|by\b|posted|updated|published|last updated|this post|as an amazon|disclosure|author|prep(?: time)?|cook(?: time)?\b|total(?: time)?|active time|servings?|serves|yield|makes|course|cuisine|keyword|calories|equipment|notes?|nutrition|ingredients?|instructions?|directions|method|preparation|step\b|photo|food styl|prop styl|bon app[ée]tit|epicurious|most popular|trending|related|you might|you may|about|contact|shop|privacy|cookie|accept|reject|manage|we use|log out|my account|saved|account|magazine|subscribe|get the|download|open in app|read more|continue reading|show|hide|more|less|back|next|previous)\b/i;
const DATE_RE = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/i;
function isTitleLike(l) {
  if (l.length < 3 || l.length > 90) return false;
  if (/[.!?:,;]$/.test(l)) return false;
  if (/\s[»›>|\/]\s/.test(l) || /»|›/.test(l)) return false;
  if (TITLE_JUNK.test(l)) return false;
  if (/^[\d(]/.test(l) || /^https?:/i.test(l)) return false;
  if (/\d+\s*(?:votes?|ratings?|reviews?|comments?|stars?|min(?:ute)?s?|hrs?|hours?)\b/i.test(l)) return false;
  if (DATE_RE.test(l)) return false;
  if (l.split(/\s+/).length > 14) return false;
  if (!/[a-z]/i.test(l)) return false;
  return true;
}
function pickTitle(lines) {
  // A bold or "##" first line (e.g. from an AI chat) is the title, not a subheading
  const first = lines.find((l) => l.trim());
  if (first && /:$/.test(first) && isTitleLike(first.replace(/:$/, ''))) return first.replace(/:$/, '');
  const norm = (l) => l.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cands = lines.map((l, i) => ({ l, i })).filter((x) => isTitleLike(x.l));
  if (!cands.length) return '';
  const counts = {};
  for (const c of cands) counts[norm(c.l)] = (counts[norm(c.l)] || 0) + 1;
  const dup = cands.find((c) => counts[norm(c.l)] >= 2 && c.l.split(/\s+/).length >= 2);
  if (dup) return dup.l;
  const byline = cands.find((c) => lines.slice(c.i + 1, c.i + 3).some((n) => /^(?:by|posted|published|updated|recipe by)\b/i.test(n) || /\d+\s*(?:votes|ratings|reviews)/i.test(n)));
  if (byline) return byline.l;
  const multi = cands.find((c) => c.l.split(/\s+/).length >= 2);
  return (multi || cands[0]).l;
}

// ---------------------------------------------------------------- blocks
function mergeQtyLines(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    // Bon Appétit's site puts the amount and the rest on separate lines: "1" / "cup rice"
    while (i + 1 < lines.length && (QTY_ONLY.test(l) || isQtyUnitOnly(l)) && !startsWithQty(lines[i + 1]) && !isHeaderish(lines[i + 1], METHOD_H)) {
      l = `${l} ${lines[++i]}`;
    }
    out.push(l);
  }
  return out;
}
function isQtyUnitOnly(l) {
  const m = l.match(new RegExp(`^${NUM}(?:${SEP}${NUM})?\\s*`));
  if (!m) return false;
  const u = matchUnit(l.slice(m[0].length));
  return !!u && l.slice(m[0].length + u.len).trim() === '';
}

function processIngredientBlock(lines, ctx) {
  const items = [];
  let servings = null;
  const cleaned = lines.map(cleanLine).filter((l) => l && !(l.length < 60 && ING_JUNK.test(l)) && /[a-z0-9½¼¾⅓⅔⅛]/i.test(l));
  for (const l of mergeQtyLines(cleaned)) {
    if (!servings && (SERV_RE.test(l) || SERV2.test(l)) && l.length < 60 && !/serving size/i.test(l)) {
      const s = parseServings(l, ctx);
      if (s && (!SERV2.test(l) || l.replace(SERV2, '').trim().length < 20)) { servings = s; continue; }
    }
    if (/^(?:serving size|calories)\b/i.test(l)) continue;
    if (startsWithQty(l) || LEAD_RE.test(l) && matchUnit(l.replace(LEAD_RE, '').trim())) items.push(parseIngredient(l, ctx));
    else if (isIngredientHeading(l)) items.push({ type: 'heading', text: cleanHeading(l) });
    else if (l.length > 90 && /[.!?)]$/.test(l)) continue; // prose
    else items.push(parseIngredient(l, ctx));
  }
  // drop headings with nothing under them
  const out = items.filter((it, i) => it.type !== 'heading' || (items[i + 1] && items[i + 1].type === 'item'));
  return { items: out, servings };
}

function processSteps(lines, ctx) {
  const steps = [];
  let pendingMarker = false;
  for (let l of lines.map(cleanLine)) {
    if (!l || STEP_JUNK.test(l) && l.length < 60) continue;
    if (/^\d+\s*(?:votes?|ratings?|reviews?)/i.test(l)) continue;
    let m;
    if ((m = l.match(/^step\s*(\d+)\s*[:.)-]?\s*(.*)$/i))) {
      if (m[2]) { steps.push({ type: 'step', text: m[2] }); pendingMarker = false; } else pendingMarker = true;
      continue;
    }
    if (/^\d{1,2}$/.test(l)) { pendingMarker = true; continue; }
    if ((m = l.match(/^\d{1,2}\s*[.)]\s+(.*)$/))) { steps.push({ type: 'step', text: m[1] }); pendingMarker = false; continue; }
    if (pendingMarker) { steps.push({ type: 'step', text: l }); pendingMarker = false; continue; }
    if (l.length <= 40 && !/[.!?]$/.test(l) && l.split(/\s+/).length <= 6 && !/\d/.test(l)) {
      steps.push({ type: 'heading', text: cleanHeading(l) }); continue;
    }
    if (l.length < 4) continue;
    steps.push({ type: 'step', text: l });
  }
  const out = steps.filter((s, i) => s.type !== 'heading' || (steps[i + 1] && steps[i + 1].type === 'step'));
  return out.map((s) => (s.type === 'step' ? { ...s, raw: s.text, text: convertText(s.text, ctx) } : s));
}

function ingredientScore(lines) {
  let n = 0;
  for (const l of lines.slice(0, 80).map(cleanLine)) if (startsWithQty(l) || QTY_ONLY.test(l)) n++;
  return n;
}

function findSource(text) {
  const urls = String(text).match(/https?:\/\/[^\s"'<>)]+/g) || [];
  const url = urls.find((u) => !/\.(?:jpe?g|png|gif|webp|svg|css|js)(?:\?|$)/i.test(u) && !/schema\.org|fonts\.|cdn\.|googletagmanager|facebook\.com\/tr/i.test(u)) || '';
  if (url) return { url, name: hostOf(url) };
  if (/bon app[ée]tit/i.test(text)) return { url: '', name: 'Bon Appétit' };
  return { url: '', name: '' };
}
export function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }

function parsePlain(text) {
  const assumeF = hasFahrenheitContext(text);
  const ctx = { assumeF };
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').map(cleanLine).filter(Boolean);

  // choose the ingredients header whose block looks most like an ingredient list
  const nextIdx = (from, test) => { for (let i = from; i < lines.length; i++) if (test(lines[i])) return i; return -1; };
  const ingHeads = lines.map((l, i) => (isHeaderish(l, ING_H) ? i : -1)).filter((i) => i >= 0);
  let ingStart = -1, ingEnd = -1, best = -1;
  for (const h of ingHeads) {
    let end = nextIdx(h + 1, (l) => isHeaderish(l, METHOD_H) || isHeaderish(l, END_H) || isHeaderish(l, ING_H) || /^step\s*1\b/i.test(l));
    if (end < 0) end = lines.length;
    const score = ingredientScore(lines.slice(h + 1, end));
    if (score >= best) { best = score; ingStart = h + 1; ingEnd = end; }
  }
  let headerless = false;
  if (ingStart < 0 || best === 0) {
    // no header: take the longest run of lines that start with a quantity
    headerless = true;
    let runS = -1, runBest = 0;
    for (let i = 0; i < lines.length; i++) {
      if (!startsWithQty(lines[i])) continue;
      let j = i, n = 0;
      while (j < lines.length && (startsWithQty(lines[j]) || (isIngredientHeading(lines[j]) && j + 1 < lines.length && startsWithQty(lines[j + 1])) || (lines[j].length < 40 && !/[.!?]$/.test(lines[j]) && j + 1 < lines.length && startsWithQty(lines[j + 1])))) { if (startsWithQty(lines[j])) n++; j++; }
      if (n > runBest) { runBest = n; runS = i; ingEnd = j; }
      i = j;
    }
    ingStart = runBest >= 2 ? runS : -1;
    if (ingStart < 0) ingEnd = -1;
  }

  const { items, servings: blockServ } = ingStart >= 0 ? processIngredientBlock(lines.slice(ingStart, ingEnd), ctx) : { items: [], servings: null };

  // method
  let mStart = -1;
  if (ingEnd >= 0) {
    const mh = nextIdx(ingEnd, (l) => isHeaderish(l, METHOD_H));
    const s1 = nextIdx(ingEnd, (l) => /^step\s*1\b/i.test(l));
    if (mh >= 0 && (s1 < 0 || mh <= s1)) mStart = mh + 1;
    else if (s1 >= 0) mStart = s1;
    else if (headerless || isHeaderish(lines[ingEnd] || '', /^equipment\b/i)) mStart = ingEnd;
  } else {
    const mh = nextIdx(0, (l) => isHeaderish(l, METHOD_H));
    if (mh >= 0) mStart = mh + 1;
  }
  let steps = [];
  if (mStart >= 0) {
    let mEnd = nextIdx(mStart, (l) => isHeaderish(l, END_H) || isHeaderish(l, ING_H));
    if (mEnd < 0) mEnd = lines.length;
    let block = lines.slice(mStart, mEnd);
    if (headerless || (mStart === ingEnd)) block = block.filter((l) => l.length >= 25 || /^(?:step\s*)?\d+\b/i.test(l));
    steps = processSteps(block, ctx);
  }

  // title and servings from the part before the ingredients
  const headEnd = ingStart >= 0 ? Math.max(0, ingStart - (headerless ? 0 : 1)) : lines.length;
  const title = pickTitle(lines.slice(0, headEnd));
  let servings = blockServ;
  if (!servings) {
    const region = lines.slice(0, ingEnd >= 0 ? ingEnd : lines.length);
    for (let i = 0; i < region.length && !servings; i++) {
      let l = region[i];
      if (/^(?:servings?|serves|yields?|makes)\s*:?$/i.test(l) && region[i + 1]) l = `${l} ${region[i + 1]}`;
      if ((SERV_RE.test(l) || SERV2.test(l)) && l.length < 70) servings = parseServings(l, ctx);
    }
  }
  return { title, servings, ingredients: items, steps, source: findSource(text), via: 'text' };
}

// ---------------------------------------------------------------- JSON-LD
export function findJsonLdRecipe(str) {
  const blocks = [];
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(str))) blocks.push(m[1]);
  const t = String(str).trim();
  if (/^[\[{]/.test(t)) blocks.push(t);
  for (const b of blocks) {
    let data;
    try { data = JSON.parse(b.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').trim()); } catch { continue; }
    const r = findRecipeNode(data, 0);
    if (r) return r;
  }
  return null;
}
function findRecipeNode(node, depth) {
  if (!node || depth > 8) return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipeNode(n, depth + 1); if (r) return r; } return null; }
  if (typeof node === 'object') {
    const types = [].concat(node['@type'] || []);
    if (types.some((x) => String(x).toLowerCase() === 'recipe')) return node;
    for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasPart']) {
      if (node[k]) { const r = findRecipeNode(node[k], depth + 1); if (r) return r; }
    }
  }
  return null;
}
const plainify = (s) => cleanLine(htmlToText(decodeEntities(String(s ?? ''))).replace(/\n+/g, ' '));
function fromJsonLd(node) {
  const allText = JSON.stringify(node);
  const ctx = { assumeF: hasFahrenheitContext(allText) };
  const title = plainify(node.name || node.headline || '');
  let y = node.recipeYield ?? node.yield;
  if (Array.isArray(y)) y = y.find((v) => /[a-z]/i.test(String(v))) || y[0];
  let servings = null;
  if (y != null && String(y).trim()) {
    const ys = plainify(y);
    servings = parseServings(/^\d/.test(ys) && !SERV2.test(ys) && !/[a-z]/i.test(ys) ? `${ys} servings` : (SERV_RE.test(ys) ? ys : `Makes ${ys}`), ctx);
    if (servings && /^Makes /.test(servings.pre) && /servings?$/i.test(servings.post.trim())) servings.pre = '';
  }
  const ingredients = [].concat(node.recipeIngredient || node.ingredients || [])
    .map(plainify).filter(Boolean).map((l) => (isIngredientHeading(l) && !startsWithQty(l) && /:$/.test(l) ? { type: 'heading', text: cleanHeading(l) } : parseIngredient(l, ctx)));
  const steps = [];
  const walk = (x) => {
    if (!x) return;
    if (typeof x === 'string') {
      for (const part of htmlToText(decodeEntities(x)).split(/\n+/).map(cleanLine).filter(Boolean)) {
        steps.push({ type: 'step', text: part.replace(/^(?:step\s*)?\d{1,2}\s*[.):]\s+/i, '') });
      }
      return;
    }
    if (Array.isArray(x)) { x.forEach(walk); return; }
    const types = [].concat(x['@type'] || []).map(String);
    if (types.includes('HowToSection') || x.itemListElement) {
      if (x.name) steps.push({ type: 'heading', text: plainify(x.name) });
      walk(x.itemListElement);
      return;
    }
    const t = x.text || x.name || x.description;
    if (t) walk(String(t));
  };
  walk(node.recipeInstructions);
  const conv = steps.map((s) => (s.type === 'step' ? { ...s, raw: s.text, text: convertText(s.text, ctx) } : s));
  const url = typeof node.url === 'string' ? node.url : (node.mainEntityOfPage && (node.mainEntityOfPage['@id'] || node.mainEntityOfPage.url)) || '';
  return { title, servings, ingredients, steps: conv, image: imageFromLd(node.image || node.thumbnailUrl), source: { url: url || '', name: url ? hostOf(url) : '' }, via: 'json-ld' };
}

// ---------------------------------------------------------------- images
export function imageFromLd(img) {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) { for (const x of img) { const u = imageFromLd(x); if (u) return u; } return ''; }
  if (typeof img === 'object') return imageFromLd(img.url || img.contentUrl || img['@id'] || '');
  return '';
}
export function ogImage(html) {
  const s = String(html || '');
  const m = s.match(/<meta[^>]+(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/i);
  if (!m) return '';
  const c = m[0].match(/content\s*=\s*["']([^"']+)["']/i);
  return c ? decodeEntities(c[1]) : '';
}

// ---------------------------------------------------------------- entry point
export function parseRecipe(input, opts = {}) {
  const text = String(input || '');
  const html = opts.html || '';
  for (const src of [html, text]) {
    if (!src) continue;
    const node = findJsonLdRecipe(src);
    if (node) {
      const r = fromJsonLd(node);
      if (r.ingredients.length) {
        if (!r.source.url) r.source = findSource(src + '\n' + text);
        if (!r.image) r.image = ogImage(src);
        return r;
      }
    }
  }
  const trimmed = text.trim();
  let plain = text;
  if (looksLikeHtml(text)) plain = htmlToText(text);
  else if (html && !/\n/.test(trimmed)) plain = htmlToText(html);
  const r = parsePlain(plain);
  const urlOnly = /^\S*https?:\/\/\S+$/.test(trimmed) || (r.ingredients.length === 0 && /https?:\/\//.test(trimmed) && trimmed.split('\n').length <= 4);
  r.image = ogImage(html) || ogImage(text);
  if (!r.ingredients.length) r.error = urlOnly ? 'url' : 'empty';
  return r;
}
