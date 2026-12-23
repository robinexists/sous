// Scaling, display formatting and shopping-list maths. Pure functions.
import { formatAmount, formatAmountParts, fillTemplate, fmtFrac, isCountUnit, unitSystem, toImperialText } from './units.js';
const sys = (t) => (t && unitSystem() === 'imperial' ? toImperialText(t) : t);

// Countable nouns whose plural we can safely switch when scaling ("1 egg" -> "2 eggs").
const NOUNS = [
  ['egg', 'eggs'], ['yolk', 'yolks'], ['white', 'whites'], ['onion', 'onions'], ['shallot', 'shallots'],
  ['lemon', 'lemons'], ['lime', 'limes'], ['orange', 'oranges'], ['carrot', 'carrots'], ['potato', 'potatoes'],
  ['tomato', 'tomatoes'], ['apple', 'apples'], ['pear', 'pears'], ['banana', 'bananas'], ['avocado', 'avocados'],
  ['cucumber', 'cucumbers'], ['scallion', 'scallions'], ['leek', 'leeks'], ['clove', 'cloves'], ['chile', 'chiles'],
  ['chili', 'chilies'], ['jalapeño', 'jalapeños'], ['jalapeno', 'jalapenos'], ['pepper', 'peppers'], ['thigh', 'thighs'],
  ['breast', 'breasts'], ['drumstick', 'drumsticks'], ['wing', 'wings'], ['fillet', 'fillets'], ['steak', 'steaks'],
  ['chop', 'chops'], ['sausage', 'sausages'], ['tortilla', 'tortillas'], ['bun', 'buns'], ['roll', 'rolls'],
  ['sprig', 'sprigs'], ['stalk', 'stalks'], ['rib', 'ribs'], ['leaf', 'leaves'], ['cookie', 'cookies'],
  ['date', 'dates'], ['fig', 'figs'], ['peach', 'peaches'], ['plum', 'plums'], ['head', 'heads'], ['ear', 'ears'],
  ['bunch', 'bunches'], ['slice', 'slices'], ['sheet', 'sheets'], ['piece', 'pieces'], ['zucchini', 'zucchini'],
  ['courgette', 'courgettes'], ['aubergine', 'aubergines'], ['eggplant', 'eggplants'], ['bagel', 'bagels'],
  ['muffin', 'muffins'], ['pita', 'pitas'], ['naan', 'naans'], ['anchovy', 'anchovies'], ['shrimp', 'shrimp'],
];
const TO_PL = Object.fromEntries(NOUNS);
const TO_SG = Object.fromEntries(NOUNS.map(([s, p]) => [p, s]));

export function adjustNoun(name, n) {
  if (n == null) return name;
  const cut = name.search(/[,(]/);
  const head = cut >= 0 ? name.slice(0, cut) : name;
  const tail = cut >= 0 ? name.slice(cut) : '';
  const m = head.match(/([A-Za-zñé]+)(\s*)$/);
  if (!m) return name;
  const w = m[1];
  const lw = w.toLowerCase();
  let rep = null;
  if (n > 1 && TO_SG[lw] == null && TO_PL[lw]) rep = TO_PL[lw];
  if (n <= 1 && TO_SG[lw] && TO_SG[lw] !== lw) rep = TO_SG[lw];
  if (!rep) return name;
  if (w[0] === w[0].toUpperCase()) rep = rep[0].toUpperCase() + rep.slice(1);
  return head.slice(0, m.index) + rep + m[2] + tail;
}

export function scaledRange(item, mult) {
  if (item.qty == null) return { lo: null, hi: null };
  return { lo: item.qty * mult, hi: item.qtyMax != null ? item.qtyMax * mult : null };
}

// -> { amount, name, text }
export function formatIngredient(item, mult = 1) {
  const { lo, hi } = scaledRange(item, mult);
  let name = fillTemplate(item.name, item.measures, mult).replace(/\s+/g, ' ').trim();
  let amount = '';
  if (lo != null) {
    const p = formatAmountParts(lo, hi, item.unit, item.density);
    if (!item.unit || isCountUnit(item.unit) || item.unit === 'stick') {
      amount = [p.num, sys(item.size), p.unitLabel].filter(Boolean).join(' ');
      if (!item.unit) name = adjustNoun(name, hi != null ? hi : lo);
    } else {
      amount = [p.text, sys(item.size)].filter(Boolean).join(' ');
    }
  } else if (item.size) {
    amount = sys(item.size);
  }
  name = sys(name);
  return { amount, name, text: [amount, name].filter(Boolean).join(' ') };
}

export function formatServings(s, mult = 1) {
  if (!s) return '';
  if (s.qty == null) return sys(`${s.pre}${s.post}`.trim());
  const a = fmtFrac(s.qty * mult);
  const b = s.qtyMax != null ? fmtFrac(s.qtyMax * mult) : null;
  return sys(`${s.pre}${b && b !== a ? `${a}–${b}` : a}${s.post}`.replace(/\s+/g, ' ').trim());
}

// ---------------------------------------------------------------- shopping list
const PREP = /^(?:plus|to|for|at|about|divided|optional|cut|peeled|torn|thinly|finely|roughly|or|and|if|such|preferably|room|cold|warm|at|from|into|halved|quartered|chopped|minced|sliced|diced|grated|crushed|trimmed|rinsed|drained|softened|melted|beaten|separated|seeded|stemmed|zested|juiced|smashed|cubed|shredded|picked|leaves|thawed|patted|packed|sifted|toasted|whisked)$/i;
export function shoppingName(item) {
  let n = fillTemplate(item.name, item.measures, 1);
  n = n.replace(/\u0000\d+\u0000/g, '');
  n = n.replace(/\([^)]*\)/g, ' ');
  const segs = n.split(/[,;]/);
  const keep = [segs[0]];
  for (const seg of segs.slice(1)) {
    const w = seg.trim().split(/\s+/)[0] || '';
    if (PREP.test(w) || /(?:ly|ed)$/i.test(w)) break;
    keep.push(seg);
  }
  n = keep.join(',');
  n = n.replace(/\b(?:plus|or)\b.*$/i, '').replace(/\bto taste\b/i, '').replace(/\s+/g, ' ').trim();
  if (!n) n = item.raw;
  if (item.qty != null && !item.unit) n = adjustNoun(n, 2);
  return n;
}
export function shoppingKey(name) {
  return name.toLowerCase().replace(/[^a-z0-9ñé ]+/g, ' ').replace(/\s+/g, ' ').trim()
    .split(' ').map((w) => (TO_SG[w] || (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w))).join(' ');
}
function family(unit) {
  if (unit === 'g') return 'wt';
  if (unit === 'ml') return 'vol';
  if (unit === 'tsp' || unit === 'tbsp') return 'spoon';
  return unit || 'none';
}
// Make a list entry (metric base units) from an ingredient at a batch multiplier.
export function toShoppingEntry(item, mult = 1, source = '') {
  const { lo, hi } = scaledRange(item, mult);
  let qty = hi != null ? hi : lo;
  let unit = item.unit || null;
  if (unit === 'tbsp' && qty != null) { qty *= 3; unit = 'tsp'; }
  const name = shoppingName(item);
  return { key: shoppingKey(name), name, qty, unit, density: item.density || null, checked: false, sources: source ? [source] : [] };
}
// Add entries into an existing list, combining duplicates with matching units.
export function addToList(list, entries) {
  const out = list.map((x) => ({ ...x, sources: [...(x.sources || [])] }));
  for (const e of entries) {
    const hit = out.find((x) => !x.checked && x.key === e.key && family(x.unit) === family(e.unit));
    if (hit) {
      if (e.qty != null) hit.qty = (hit.qty || 0) + e.qty;
      for (const s of e.sources || []) if (!hit.sources.includes(s)) hit.sources.push(s);
    } else {
      out.push({ ...e, id: e.id || `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}` });
    }
  }
  return out;
}
export function formatEntry(e) {
  const amt = e.qty != null ? formatAmount(e.qty, null, e.unit, e.density) : '';
  return [amt, e.name].filter(Boolean).join(' ');
}
export function listToText(list, title = 'Shopping list') {
  const lines = list.map((e) => `${e.checked ? '✓' : '•'} ${formatEntry(e)}`);
  return `${title}\n${lines.join('\n')}`;
}

// Plain text for the recipe editor: headings end with ":"
export function ingredientsToText(ingredients, mult = 1) {
  return ingredients.map((it) => (it.type === 'heading' ? `${it.text}:` : formatIngredient(it, mult).text)).join('\n');
}
export function stepText(text) { return sys(text); }
export function stepsToText(steps) {
  return steps.map((s) => (s.type === 'heading' ? `${s.text}:` : sys(s.text))).join('\n\n');
}

// All recipes as one readable plain-text file
export function recipesToText(list) {
  return list.map((r) => {
    const out = [String(r.title || 'Untitled').toUpperCase()];
    const src = r.source || {};
    if (src.url) out.push(`Source: ${src.url}`); else if (src.name) out.push(`Source: ${src.name}`);
    if (r.sharedBy) out.push(`Shared by: ${r.sharedBy}`);
    if (r.servings) out.push(formatServings(r.servings, r.mult || 1));
    if ((r.tags || []).length) out.push(`Tags: ${r.tags.join(', ')}`);
    if (r.made) out.push('Made it: yes');
    out.push('', 'INGREDIENTS');
    for (const it of r.ingredients || []) out.push(it.type === 'heading' ? `\n${it.text}:` : `- ${formatIngredient(it, r.mult || 1).text}`);
    out.push('', 'METHOD');
    let n = 0;
    for (const s of r.steps || []) out.push(s.type === 'heading' ? `\n${s.text}:` : `${++n}. ${sys(s.text)}`);
    return out.join('\n');
  }).join(`\n\n${'='.repeat(40)}\n\n`) + '\n';
}

// ---------------------------------------------------------------- tags and search
export const TAG_GROUPS = [
  { key: 'meal', label: 'Meal', tags: ['work lunch', 'solo dinner', 'friends dinner', 'appetiser', 'treats'], multi: true },
  { key: 'difficulty', label: 'Difficulty', tags: ['easy', 'hard'], multi: false },
];
const PRESET = new Set(TAG_GROUPS.flatMap((g) => g.tags));
export const STATUS_TAGS = ['made it', 'not tried yet'];
export function groupOf(tag) {
  if (STATUS_TAGS.includes(tag)) return 'status';
  const g = TAG_GROUPS.find((x) => x.tags.includes(tag));
  return g ? g.key : 'labels';
}
export function customLabels(recipes) {
  const set = new Set();
  for (const r of recipes) for (const t of r.tags || []) if (!PRESET.has(t)) set.add(t);
  return [...set].sort((a, b) => a.localeCompare(b));
}
export function normTag(t) { return String(t || '').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 30); }

function haystack(r) {
  const ing = (r.ingredients || []).map((it) => (it.type === 'heading' ? it.text : `${it.raw || ''} ${shoppingName(it)}`)).join(' ');
  const src = r.source ? `${r.source.name || ''} ${r.source.url || ''}` : '';
  return `${r.title || ''} ${src} ${(r.tags || []).join(' ')} ${ing}`.toLowerCase();
}
// Search words must all appear; selected tags: any within a group, every group must match.
export function recipeMatches(r, query = '', tags = []) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) { const h = haystack(r); if (!words.every((w) => h.includes(w))) return false; }
  if (tags.length) {
    const have = new Set([...(r.tags || []), r.made ? 'made it' : 'not tried yet']);
    const byGroup = {};
    for (const t of tags) (byGroup[groupOf(t)] = byGroup[groupOf(t)] || []).push(t);
    for (const g of Object.values(byGroup)) if (!g.some((t) => have.has(t))) return false;
  }
  return true;
}
