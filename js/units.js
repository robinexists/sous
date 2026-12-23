// Quantities, units, metric conversion and number formatting.
// Pure functions only (no DOM), so they run in the browser and under Node for tests.

export const FRAC = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8,
  '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6,
};
const FC = Object.keys(FRAC).join('');

// One number: "1 1/2", "1-1/2", "1½", "1/2", ".5", "2.5", "1,000", "½"
export const NUM =
  `(?:\\d+(?:\\s+|\\s*-\\s*)\\d+\\s*[⁄/]\\s*\\d+|\\d+\\s*[${FC}]|\\d+\\s*[⁄/]\\s*\\d+|\\d*\\.\\d+|\\d{1,3}(?:,\\d{3})+(?!\\d)|\\d+|[${FC}])`;
// Separator between the two ends of a range: "2-3", "2 – 3", "2 to 3", "2 or 3"
export const SEP = `\\s*(?:-|–|—|to|or)\\s*`;

export function parseNum(str) {
  if (str == null) return null;
  const s = String(str).trim().replace(/⁄/g, '/');
  let m;
  if ((m = s.match(/^(\d+)(?:\s+|\s*-\s*)(\d+)\s*\/\s*(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = s.match(new RegExp(`^(\\d+)\\s*([${FC}])$`)))) return +m[1] + FRAC[m[2]];
  if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) return m[2] === '0' ? null : m[1] / m[2];
  if (FRAC[s] != null) return FRAC[s];
  const n = parseFloat(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------- units
// kind: vol (base ml), wt (base g), spoon (base tsp), stick (butter), count (kept as a word)
const UNIT_DEFS = [
  ['fl oz', 'vol', 29.5735, 'fl\\.?\\s*oz|fluid\\s+ounces?'],
  ['cup', 'vol', 236.588, 'cups?'],
  ['pint', 'vol', 473.176, 'pints?|pts?'],
  ['quart', 'vol', 946.353, 'quarts?|qts?'],
  ['gallon', 'vol', 3785.41, 'gallons?|gal'],
  ['ml', 'vol', 1, 'millilit(?:er|re)s?|mls?'],
  ['cl', 'vol', 10, 'centilit(?:er|re)s?|cl'],
  ['dl', 'vol', 100, 'decilit(?:er|re)s?|dl'],
  ['l', 'vol', 1000, 'lit(?:er|re)s?|ltrs?|l'],
  ['oz', 'wt', 28.3495, 'ounces?|oz'],
  ['lb', 'wt', 453.592, 'pounds?|lbs?'],
  ['kg', 'wt', 1000, 'kilograms?|kilos?|kgs?'],
  ['g', 'wt', 1, 'grams?|grammes?|gms?|gr|g'],
  ['stick', 'stick', 113.4, 'sticks?'],
  ['tbsp', 'spoon', 3, 'tablespoons?|tbsps?|tbls?|tbs'],
  ['tsp', 'spoon', 1, 'teaspoons?|tsps?'],
];
export const UNITS = Object.fromEntries(UNIT_DEFS.map(([c, kind, factor]) => [c, { kind, factor }]));

// Count units: kept as words and pluralised when scaled. [singular, plural]
const COUNT_UNITS = [
  ['can', 'cans'], ['tin', 'tins'], ['jar', 'jars'], ['package', 'packages'], ['packet', 'packets'],
  ['pkg', 'pkgs'], ['bag', 'bags'], ['box', 'boxes'], ['bottle', 'bottles'], ['carton', 'cartons'],
  ['container', 'containers'], ['envelope', 'envelopes'], ['bunch', 'bunches'], ['clove', 'cloves'],
  ['sprig', 'sprigs'], ['stalk', 'stalks'], ['rib', 'ribs'], ['head', 'heads'], ['pinch', 'pinches'],
  ['dash', 'dashes'], ['handful', 'handfuls'], ['slice', 'slices'], ['piece', 'pieces'],
  ['sheet', 'sheets'], ['knob', 'knobs'], ['fillet', 'fillets'], ['drop', 'drops'],
  ['splash', 'splashes'], ['ear', 'ears'], ['scoop', 'scoops'], ['cube', 'cubes'], ['block', 'blocks'],
  ['link', 'links'], ['strip', 'strips'], ['loaf', 'loaves'], ['leaf', 'leaves'], ['stick', 'sticks'],
];
const COUNT_PLURAL = Object.fromEntries(COUNT_UNITS);
const COUNT_LOOKUP = {};
for (const [s, p] of COUNT_UNITS) { COUNT_LOOKUP[s] = s; COUNT_LOOKUP[p] = s; }
export function isCountUnit(u) { return !!u && COUNT_PLURAL[u] != null && !(u in UNITS && u !== 'stick'); }

const MEASURE_ALT = UNIT_DEFS.map((d) => d[3]).join('|');
const MEASURE_HEAD = new RegExp(`^(?:${MEASURE_ALT})(?![a-z])`, 'i');
const COUNT_HEAD = new RegExp(`^(?:${COUNT_UNITS.flat().sort((a, b) => b.length - a.length).join('|')})(?![a-z])\\.?`, 'i');

function canonOf(text) {
  const t = text.toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, '');
  for (const [c, , , pat] of UNIT_DEFS) if (new RegExp(`^(?:${pat})$`, 'i').test(t)) return c;
  return null;
}

// Match a unit at the start of `s`. Returns {canon, kind, len} or null.
// The dot after an abbreviation ("Tbsp.", "oz.") is swallowed.
export function matchUnit(s, { count = true } = {}) {
  let m = s.match(MEASURE_HEAD);
  if (m) {
    const canon = canonOf(m[0]);
    let len = m[0].length;
    if (s[len] === '.') len++;
    return { canon, kind: UNITS[canon].kind, len };
  }
  // Case-sensitive single letters: "T" = tablespoon, "t" = teaspoon; "c." = cup
  if ((m = s.match(/^T\.?(?![A-Za-z])/))) return { canon: 'tbsp', kind: 'spoon', len: m[0].length };
  if ((m = s.match(/^t\.?(?![A-Za-z])/))) return { canon: 'tsp', kind: 'spoon', len: m[0].length };
  if ((m = s.match(/^c\.(?=\s)/i))) return { canon: 'cup', kind: 'vol', len: 2 };
  if (count && (m = s.match(COUNT_HEAD))) {
    const canon = COUNT_LOOKUP[m[0].toLowerCase().replace(/\.$/, '')];
    return { canon, kind: 'count', len: m[0].length };
  }
  return null;
}
export function matchCountUnit(s) { const m = s.match(COUNT_HEAD); return m ? COUNT_LOOKUP[m[0].toLowerCase().replace(/\.$/, '')] : null; }

// ---------------------------------------------------------------- densities (grams per US cup)
const DENSITY = [
  [/bread flour/, 130], [/cake flour|pastry flour/, 115], [/whole[- ]?wheat flour|wholemeal flour|spelt flour/, 120],
  [/almond flour|almond meal|ground almonds/, 96], [/rice flour/, 160], [/rye flour/, 100], [/buckwheat flour/, 120],
  [/coconut flour/, 112], [/chickpea flour|gram flour/, 92], [/\bflour\b(?!\s*tortilla)/, 125],
  [/corn ?starch|cornflour|potato starch|arrowroot/, 128], [/cocoa/, 85],
  [/(?:powdered|confectioners['’]?|icing) sugar/, 120], [/brown sugar|muscovado|demerara|turbinado/, 213],
  [/\bsugar\b/, 200], [/peanut butter|almond butter|tahini/, 250], [/\bbutter\b|margarine|shortening|\blard\b/, 227],
  [/rolled oats|old[- ]fashioned oats|porridge oats|\boats\b/, 90], [/steel[- ]cut oats/, 160],
  [/cooked (?:\w+ )?rice/, 175], [/\brice\b(?!\s*(?:vinegar|wine|paper|noodles?|cakes?|krispies))/, 190],
  [/quinoa/, 170], [/couscous/, 180], [/lentils/, 190], [/bulgur|bulghur/, 160], [/farro|barley|freekeh/, 190],
  [/split peas/, 200], [/polenta|cornmeal|grits/, 150], [/semolina/, 170],
  [/chocolate chips|chocolate chunks|chips/, 170], [/chopped chocolate|chocolate, chopped/, 150],
  [/walnuts/, 120], [/pecans/, 110], [/almonds/, 140], [/hazelnuts/, 135], [/cashews/, 130], [/peanuts/, 145],
  [/pistachios/, 125], [/pine nuts/, 135], [/macadamia/, 135], [/sesame seeds/, 145], [/pumpkin seeds|pepitas/, 130],
  [/sunflower seeds/, 140], [/chia seeds/, 160], [/flax ?seeds?|linseed/, 150],
  [/(?:shredded|desiccated|flaked|unsweetened) coconut|coconut flakes/, 85], [/raisins|sultanas|currants/, 150],
  [/dried cranberries|dried cherries/, 120], [/chopped dates|dates/, 150],
  [/parmesan|parmigiano|pecorino|grana padano/, 100], [/(?:shredded|grated) (?:\w+ )?cheese|cheddar|mozzarella|gruy[eè]re|monterey jack/, 110],
  [/feta/, 150], [/ricotta/, 250], [/panko/, 60], [/bread ?crumbs|breadcrumbs/, 110],
  [/frozen peas|\bpeas\b/, 140], [/corn kernels/, 150], [/salt/, 280], [/baking soda|bicarbonate/, 220], [/baking powder/, 200],
  [/mini marshmallows|marshmallows/, 50], [/graham cracker crumbs|cookie crumbs|biscuit crumbs/, 100],
];
// Liquids stay in ml even if a dry word also appears ("buttermilk", "rice vinegar").
const LIQUID = /\b(?:water|milk|buttermilk|broth|stock|juice|vinegar|oils?|wine|beer|cider|cream|half[- ]and[- ]half|syrup|honey|molasses|treacle|sauce|yogh?urt|kefir|liqueur|vodka|rum|whisk(?:e)?y|brandy|bourbon|tequila|gin|sake|mirin|coffee|espresso|tea|puree|purée|passata|ketchup|mayonnaise|mayo|dressing)\b/;

export function mainPhrase(name) {
  return String(name || '').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[,;]/)[0];
}
export function densityFor(name) {
  const n = mainPhrase(name);
  if (!n.trim()) return null;
  if (LIQUID.test(n) && !/cream cheese|peanut butter/.test(n)) return null;
  for (const [re, d] of DENSITY) if (re.test(n)) return d;
  return null;
}

// Convert an amount to metric base: {qty, qtyMax, unit: 'g'|'ml'|'tsp'|'tbsp'|<count>|null, density}
export function toMetric(qty, qtyMax, canon, context = '') {
  const def = UNITS[canon];
  const mul = (x, k) => (x == null ? null : x * k);
  if (!def) return { qty, qtyMax, unit: canon || null, density: null };
  const ctx = mainPhrase(context);
  const d = densityFor(context);
  switch (def.kind) {
    case 'vol':
      if (d && ['cup', 'pint', 'quart', 'gallon'].includes(canon)) {
        const k = (def.factor / 236.588) * d;
        return { qty: mul(qty, k), qtyMax: mul(qtyMax, k), unit: 'g', density: d };
      }
      return { qty: mul(qty, def.factor), qtyMax: mul(qtyMax, def.factor), unit: 'ml', density: null };
    case 'wt':
      // "8 oz. milk" is almost always fluid ounces
      if (canon === 'oz' && LIQUID.test(ctx) && !/cheese|chocolate|butter|can|jar|package/.test(ctx)) {
        return { qty: mul(qty, 29.5735), qtyMax: mul(qtyMax, 29.5735), unit: 'ml', density: null };
      }
      return { qty: mul(qty, def.factor), qtyMax: mul(qtyMax, def.factor), unit: 'g', density: d };
    case 'stick':
      if (/butter|margarine|shortening/.test(ctx) || !ctx.trim()) {
        return { qty: mul(qty, def.factor), qtyMax: mul(qtyMax, def.factor), unit: 'g', density: 227 };
      }
      return { qty, qtyMax, unit: 'stick', density: null };
    case 'spoon':
      return { qty, qtyMax, unit: canon, density: d };
    default:
      return { qty, qtyMax, unit: canon, density: null };
  }
}

// ---------------------------------------------------------------- formatting
const NICE = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, '']];
export function fmtFrac(x, eighths = true) {
  if (x == null || !Number.isFinite(x)) return '';
  if (x >= 10) {
    const r = Math.round(x * 2) / 2;
    return Number.isInteger(r) ? String(r) : `${Math.floor(r)}½`;
  }
  let whole = Math.floor(x);
  const f = x - whole;
  let best = NICE[0];
  for (const n of NICE) if ((eighths || n[0] !== 1 / 8) && Math.abs(f - n[0]) < Math.abs(f - best[0])) best = n;
  if (best[0] === 1) { whole += 1; best = NICE[0]; }
  if (whole === 0 && best[1] === '') return x > 0 ? '⅛' : '0';
  return `${whole || ''}${best[1]}`;
}
function fracRange(lo, hi) {
  const a = fmtFrac(lo);
  const b = hi != null ? fmtFrac(hi) : null;
  return b && b !== a ? `${a}–${b}` : a;
}
const roundTo = (x, step) => Math.round(x / step) * step;
export function roundMetric(v, unit) {
  if (v < 1) return Math.max(0.1, Math.round(v * 10) / 10);
  if (v < 20) return Math.round(v);
  if (v < 100) return roundTo(v, 5);
  if (unit === 'g' && v < 250) return roundTo(v, 5);
  return roundTo(v, 10);
}
const trimNum = (x) => String(Math.round(x * 100) / 100);
function roundBig(v) { return v < 10000 ? roundTo(v, 50) / 1000 : roundTo(v, 100) / 1000; }
export function formatMetric(lo, hi, unit) {
  const big = unit === 'g' ? 'kg' : 'l';
  const top = hi != null ? hi : lo;
  if (roundMetric(top, unit) >= 1000) {
    const a = trimNum(roundBig(lo));
    const b = hi != null ? trimNum(roundBig(hi)) : null;
    return `${b && b !== a ? `${a}–${b}` : a} ${big}`;
  }
  const a = trimNum(roundMetric(lo, unit));
  const b = hi != null ? trimNum(roundMetric(hi, unit)) : null;
  return `${b && b !== a ? `${a}–${b}` : a} ${unit}`;
}
export function pluralUnit(unit, n) {
  if (!unit) return '';
  if (n > 1 && COUNT_PLURAL[unit]) return COUNT_PLURAL[unit];
  return unit;
}
// Format an amount in metric base units. Returns {text, num, unitLabel, metric}
export function formatAmountParts(lo, hi, unit, density) {
  if (lo == null) return { text: '', num: '', unitLabel: '' };
  if (SYSTEM === 'imperial') {
    const t = formatImperial(lo, hi, unit, density);
    if (t != null) return { text: t, num: t, unitLabel: '', metric: true };
  }
  if (unit === 'g' || unit === 'ml') { const t = formatMetric(lo, hi, unit); return { text: t, num: t, unitLabel: '', metric: true }; }
  if (unit === 'tsp') {
    if (lo >= 6 || (lo >= 3 && Math.abs(lo / 1.5 - Math.round(lo / 1.5)) < 0.02)) return formatAmountParts(lo / 3, hi != null ? hi / 3 : null, 'tbsp', density);
    const n = fracRange(lo, hi); return { text: `${n} tsp`, num: `${n} tsp`, unitLabel: '', metric: true };
  }
  if (unit === 'tbsp') {
    if (lo > 8) {
      if (density) return formatAmountParts(lo * density / 16, hi != null ? hi * density / 16 : null, 'g');
      return formatAmountParts(lo * 14.787, hi != null ? hi * 14.787 : null, 'ml');
    }
    const n = fracRange(lo, hi); return { text: `${n} tbsp`, num: `${n} tbsp`, unitLabel: '', metric: true };
  }
  const n = fracRange(lo, hi);
  const label = pluralUnit(unit, hi != null ? hi : lo);
  return { text: label ? `${n} ${label}` : n, num: n, unitLabel: label, metric: false };
}
export function formatAmount(lo, hi, unit, density) { return formatAmountParts(lo, hi, unit, density).text; }

// ---------------------------------------------------------------- metric / imperial switch
let SYSTEM = 'metric';
export function setUnitSystem(s) { SYSTEM = s === 'imperial' ? 'imperial' : 'metric'; }
export function unitSystem() { return SYSTEM; }

function quarter(x) {
  const r = Math.round(x * 4) / 4;
  const w = Math.floor(r); const f = r - w;
  const sym = f === 0.25 ? '¼' : f === 0.5 ? '½' : f === 0.75 ? '¾' : '';
  if (!w && !sym) return '¼';
  return `${w || ''}${sym}`;
}
const cupFrac = (x) => fmtFrac(x, x < 1);
const cupsOf = (txt) => `${txt} ${/^(?:1|[¼⅓½⅔¾⅛])$/.test(txt) ? 'cup' : 'cups'}`;
function rng(lo, hi, f) { const a = f(lo); const b = hi != null ? f(hi) : null; return b && b !== a ? `${a}–${b}` : a; }
const fmtOz = (oz) => (oz < 4 ? quarter(oz) : oz < 10 ? String(Math.round(oz * 2) / 2).replace('.5', '½') : String(Math.round(oz)));
// Imperial (US) text for an amount stored in metric base units.
export function formatImperial(lo, hi, unit, density) {
  if (lo == null) return '';
  if (unit === 'g' && density) {
    const cups = lo / density;
    if (cups >= 0.24) return cupsOf(rng(lo / density, hi != null ? hi / density : null, cupFrac));
    return formatImperial(cups * 48, hi != null ? hi / density * 48 : null, 'tsp');
  }
  if (unit === 'g') {
    const oz = lo / 28.3495;
    if (oz >= 15.5) return `${rng(lo / 453.592, hi != null ? hi / 453.592 : null, quarter)} lb`;
    return `${rng(oz, hi != null ? hi / 28.3495 : null, fmtOz)} oz`;
  }
  if (unit === 'ml') {
    if (lo < 14) return formatImperial(lo / 4.929, hi != null ? hi / 4.929 : null, 'tsp');
    if (lo < 57) return formatImperial(lo / 4.929, hi != null ? hi / 4.929 : null, 'tbsp-from-tsp');
    const cups = lo / 236.588;
    if (cups >= 8) return `${rng(lo / 946.353, hi != null ? hi / 946.353 : null, quarter)} quarts`;
    return cupsOf(rng(cups, hi != null ? hi / 236.588 : null, cupFrac));
  }
  if (unit === 'tbsp-from-tsp') return formatImperial(lo / 3, hi != null ? hi / 3 : null, 'tbsp');
  if (unit === 'tsp') {
    if (lo >= 6 || (lo >= 3 && Math.abs(lo / 1.5 - Math.round(lo / 1.5)) < 0.02)) return formatImperial(lo / 3, hi != null ? hi / 3 : null, 'tbsp');
    return `${rng(lo, hi, fmtFrac)} tsp`;
  }
  if (unit === 'tbsp') {
    if (lo > 8) return cupsOf(rng(lo / 16, hi != null ? hi / 16 : null, cupFrac));
    return `${rng(lo, hi, fmtFrac)} tbsp`;
  }
  return null;
}

function cToF(c) { const f = c * 9 / 5 + 32; return f >= 250 ? Math.round(f / 25) * 25 : Math.round(f); }
function inchText(cm) {
  const i = cm / 2.54;
  return i < 3 ? fmtFrac(Math.max(0.125, i)) : String(Math.round(i));
}
// Turn the metric text Sous stores (method steps, sizes) into US units.
export function toImperialText(text) {
  let t = String(text);
  t = t.replace(/(\d+(?:\.\d+)?)\s*°\s*C(?![a-z])/g, (m, c) => `${cToF(+c)}°F`);
  t = t.replace(new RegExp(`(?<![\\w.])(${NUM})\\s*x\\s*(${NUM})(?:\\s*x\\s*(${NUM}))?\\s*cm(?![a-z])`, 'g'),
    (m, a, b, c) => `${[a, b, c].filter(Boolean).map((n) => inchText(parseNum(n))).join(' x ')} inch`);
  t = t.replace(new RegExp(`(?<![\\w.])(${NUM})(?:\\s*–\\s*(${NUM}))?\\s*(cm|mm)(?![a-z])`, 'g'), (m, a, b, u) => {
    const k = u === 'mm' ? 0.1 : 1;
    const lo = inchText(parseNum(a) * k); const hi = b ? inchText(parseNum(b) * k) : null;
    const plural = parseNum(b || a) * k / 2.54 > 1.1;
    return `${hi && hi !== lo ? `${lo}–${hi}` : lo} ${plural ? 'inches' : 'inch'}`;
  });
  const found = scanMeasures(t).filter((f) => ['g', 'kg', 'ml', 'l', 'cl', 'dl'].includes(f.canon));
  for (const f of found.reverse()) {
    const ctx = t.slice(f.index + f.length, f.index + f.length + 50);
    const m = toMetric(f.qty, f.qtyMax, f.canon, ctx);
    const out = formatImperial(m.qty, m.qtyMax, m.unit, m.density);
    if (out) t = t.slice(0, f.index) + out + (f.dot ? '.' : '') + t.slice(f.index + f.length);
  }
  return t;
}

export function fmtCm(cm) {
  if (cm < 1) { const mm = cm * 10; return `${mm < 5 ? Math.max(1, Math.round(mm)) : roundTo(mm, 5)} mm`; }
  if (cm < 3) return `${trimNum(roundTo(cm, 0.5))} cm`;
  return `${Math.round(cm)} cm`;
}
const cmNum = (inches) => { const c = inches * 2.54; return c < 3 ? trimNum(Math.max(0.5, roundTo(c, 0.5))) : String(Math.round(c)); };

export function fToC(f) {
  const c = (f - 32) * 5 / 9;
  return f >= 300 ? roundTo(c, 10) : Math.round(c);
}

// ---------------------------------------------------------------- inline conversion (steps, notes, names)
export function hasFahrenheitContext(text) {
  const hasF = /\d\s*(?:°|º|˚)\s*F\b|\d\s*degrees\s*F|fahrenheit/i.test(text);
  const hasC = /\d\s*(?:°|º|˚)\s*C\b|\d\s*degrees\s*C\b|celsius|\d\s?C\b(?!\w)/i.test(text);
  return hasF || !hasC;
}

export function convertTemps(text, assumeF = true) {
  const DEG = '(?:\\s*(?:°|º|˚)\\s*|\\s*[Dd]egrees?\\s*|\\s?)';
  // "350°F (180°C)" or "350°F/180°C" -> keep the given Celsius
  text = text.replace(new RegExp(`(\\d{2,3})${DEG}F(?:ahrenheit)?(?![A-Za-z])\\s*(?:\\/|or|\\(|,)\\s*(\\d{2,3})${DEG}C(?:elsius)?(?![A-Za-z])\\s*\\)?`, 'g'), (m, f, c) => `${c}°C`);
  // "180°C/350°F" -> drop the Fahrenheit
  text = text.replace(new RegExp(`(\\d{2,3})${DEG}C(?:elsius)?(?![A-Za-z])\\s*(?:\\/|or|\\(|,)\\s*(\\d{2,3})${DEG}F(?:ahrenheit)?(?![A-Za-z])\\s*\\)?`, 'g'), (m, c) => `${c}°C`);
  // "350°F", "350 degrees F", "350F"
  text = text.replace(/(\d{2,3})(\s*(?:°|º|˚)\s*|\s*[Dd]egrees?\s*|\s?)F(?:ahrenheit)?(?![A-Za-z])/g, (m, f, mid) => {
    const v = +f;
    if (!/[°º˚]|egree/.test(mid) && (v < 200 || v > 600)) return m;
    return `${fToC(v)}°C`;
  });
  if (assumeF) {
    // bare "425°" (US recipes)
    text = text.replace(/(\d{2,3})\s*(?:°|º|˚)(?!\s*[CF](?![a-z]))/g, (m, f) => `${fToC(+f)}°C`);
    // bare "350 degrees" (oven-range values only, so "rotate 180 degrees" is left alone)
    text = text.replace(/(\d{3})\s+degrees?(?!\s*(?:[CF](?![a-z])|Celsius|Fahrenheit))/g, (m, f) => (+f >= 200 && +f <= 600 ? `${fToC(+f)}°C` : m));
  }
  return text;
}

const INCH = `(?:\\s*-?\\s*inch(?:es)?(?![a-z])|\\s*in\\.(?=\\s)|["”″](?=[\\s\\-,.;)x×]|$))`;
const PAN_WORD = /^\s*(?:-?\s*)?(?:\w+\s+)?(?:pan|dish|baking|casserole|sheet|tin|rimmed|glass|metal|square|loaf|springform|skillet|tray|cake|pie)/i;
export function convertSizes(text) {
  const dim = new RegExp(`(?<![\\w.⁄/])(${NUM})(${INCH})?\\s*(?:x|×|by|-by-)\\s*(${NUM})(${INCH})?(?:\\s*(?:x|×|by|-by-)\\s*(${NUM})(${INCH})?)?(-(?=[a-z]))?`, 'gi');
  text = text.replace(dim, (m, a, i1, b, i2, c, i3, hy, off, str) => {
    const after = str.slice(off + m.length);
    if (!i1 && !i2 && !i3 && !PAN_WORD.test(after)) return m;
    const nums = [a, b, c].filter(Boolean).map((n) => cmNum(parseNum(n)));
    return `${nums.join(' x ')} cm${hy ? ' ' : ''}`;
  });
  const single = new RegExp(`(?<![\\w.⁄/])(${NUM})(?:${SEP}(${NUM}))?(${INCH})(-(?=[a-z]))?`, 'gi');
  text = text.replace(single, (m, a, b, inch, hy) => {
    const lo = parseNum(a) * 2.54;
    const hi = b ? parseNum(b) * 2.54 : null;
    let s;
    if (hi != null) s = `${cmNum(parseNum(a))}–${cmNum(parseNum(b))} cm`;
    else s = fmtCm(lo);
    return s + (hy ? ' ' : '');
  });
  return text;
}

// Find measurements (volume, weight, spoons) in free text.
const INLINE_RE = new RegExp(
  `(?<![\\w.⁄/])(${NUM})(?:${SEP}(${NUM}))?(?:\\s*-\\s*|\\s*)(${MEASURE_ALT})(?![a-z])(\\.)?`, 'gi');
export function scanMeasures(text) {
  const out = [];
  INLINE_RE.lastIndex = 0;
  let m;
  while ((m = INLINE_RE.exec(text))) {
    const canon = canonOf(m[3]);
    if (!canon) continue;
    out.push({ index: m.index, length: m[0].length, dot: !!m[4], qty: parseNum(m[1]), qtyMax: m[2] ? parseNum(m[2]) : null, canon });
  }
  return out;
}

// Replace each measurement in `text` with a token \u0000i\u0000 and return the
// converted metric amounts, so they can be scaled later.
export function extractMeasures(text, { greedyDot = false } = {}) {
  const found = scanMeasures(text);
  const measures = [];
  let out = '';
  let pos = 0;
  for (const f of found) {
    let end = f.index + f.length;
    const after = text.slice(end);
    // Keep a trailing period that ends a sentence
    let keepDot = false;
    if (f.dot && !greedyDot && !/^\s*[a-z0-9(),;:/\-–)]/.test(after) && !/^\s*(?:Diamond|Morton|Maldon|Kosher|Crystal)/.test(after)) keepDot = true;
    const ctx = after.slice(0, 50);
    const metric = toMetric(f.qty, f.qtyMax, f.canon, ctx);
    out += text.slice(pos, f.index) + `\u0000${measures.length}\u0000` + (keepDot ? '.' : '');
    measures.push(metric);
    pos = end;
  }
  out += text.slice(pos);
  return { tpl: out, measures };
}

export function fillTemplate(tpl, measures = [], mult = 1) {
  return String(tpl).replace(/\u0000(\d+)\u0000/g, (m, i) => {
    const x = measures[+i];
    if (!x) return '';
    return formatAmount(x.qty * mult, x.qtyMax != null ? x.qtyMax * mult : null, x.unit, x.density);
  });
}

// Convert all imperial measurements, temperatures and sizes in a sentence to metric (no scaling).
const DUAL_RE = new RegExp(
  `((?<![\\w.⁄/])${NUM}(?:${SEP}${NUM})?\\s*-?\\s*(?:${MEASURE_ALT})(?![a-z])\\.?(?:\\s*(?:plus|\\+)\\s*${NUM}\\s*(?:${MEASURE_ALT})(?![a-z])\\.?)?)\\s*\\(\\s*(${NUM}(?:${SEP}${NUM})?\\s*(?:g|kg|ml|l)(?![a-z]))\\s*\\)`, 'gi');
// "1½ cups plus 1 Tbsp. (200 g)" -> "200 g"; "1 tsp. (4 g)" -> "1 tsp." (spoons stay)
export function preferGivenMetric(text) {
  return String(text).replace(DUAL_RE, (m, imp, met) => (/cup|oz|ounce|lb|pound|pint|quart|gallon|stick/i.test(imp) ? met : imp));
}
// Stored text is always metric, whatever the display switch says.
export function convertText(text, { assumeF = true, greedyDot = false } = {}) {
  const prev = SYSTEM; SYSTEM = 'metric';
  try {
    let t = convertTemps(preferGivenMetric(String(text)), assumeF);
    t = convertSizes(t);
    const { tpl, measures } = extractMeasures(t, { greedyDot });
    return fillTemplate(tpl, measures, 1);
  } finally { SYSTEM = prev; }
}
