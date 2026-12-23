// Rough protein estimate from ingredient amounts. Pure functions.
// Values are grams of protein per 100 g of the food as bought (raw / dry unless noted),
// rounded from standard food tables. `each` is a typical weight in grams for one item.
import { fillTemplate } from './units.js';

const F = (re, p, each = null, extra = {}) => ({ re, p, each, ...extra });
// Order matters: the first match wins, so specific entries come before general ones.
const FOODS = [
  // things that are mostly zero protein (so they aren't reported as "not counted")
  F(/\b(?:salt|pepper(?:corns)?|sugar|syrup|honey|molasses|oil|water|vinegar|vanilla|baking (?:soda|powder)|bicarb|(?<!nutritional )yeast(?! flakes)|cornstarch|cornflour|ice|wine|sake|mirin|rum|brandy|bourbon|vodka|extract|food colou?ring|sprinkles)\b/, 0),
  F(/\b(?:cinnamon|cumin|paprika|turmeric|nutmeg|cloves? ground|allspice|cardamom|coriander seeds|chili flakes|red pepper flakes|cayenne|oregano|thyme|rosemary|bay lea(?:f|ves)|sage|dill|mint|basil|parsley|cilantro|coriander|chives|tarragon|spice|seasoning|zest|saffron|gochugaru|garam masala|curry powder|five[- ]spice|za['’]?atar|sumac)\b/, 0, 1),
  F(/\b(?:stock|broth|bouillon)\b/, 1.2, null, { cube: 10 }),
  F(/\b(?:lemon|lime|orange) juice\b|\bjuice\b/, 0.4),
  F(/\b(?:coconut milk|coconut cream)\b/, 2),
  F(/\bsoy sauce|tamari|fish sauce\b/, 7),
  F(/\bmiso\b/, 12), F(/\bgochujang\b/, 4), F(/\btahini\b/, 17), F(/\bhummus\b/, 8),
  F(/\bpeanut butter\b/, 25), F(/\balmond butter\b/, 21), F(/\bnutritional yeast|yeast flakes\b/, 50),
  F(/\bprotein powder|whey\b/, 75), F(/\bgelatin\b/, 85), F(/\bseitan\b/, 75),
  // meat and fish (raw)
  F(/\bchicken breasts?\b/, 23, 200), F(/\bchicken thighs?\b/, 19, 110), F(/\bchicken (?:drumsticks?|legs?|wings?)\b/, 18, 90),
  F(/\bwhole chicken\b/, 18, 1600, { boneIn: true }), F(/\bchicken\b/, 21, 150),
  F(/\bturkey\b/, 22, 150), F(/\bduck\b/, 19, 200),
  F(/\bbacon|pancetta\b/, 13, 25), F(/\bprosciutto|serrano ham\b/, 26, 15), F(/\bham\b/, 18, 30),
  F(/\b(?:sausages?|chorizo|bratwurst|hot dogs?)\b/, 14, 75),
  F(/\bground (?:beef|pork|lamb|turkey|chicken)|mince|minced (?:beef|pork|lamb)\b/, 19),
  F(/\b(?:beef|steak|sirloin|ribeye|brisket|chuck|short ribs?)\b/, 20, 250), F(/\b(?:pork|pork chops?|pork shoulder|pork belly|tenderloin)\b/, 19, 200),
  F(/\blamb\b/, 18, 200), F(/\bveal\b/, 20, 200),
  F(/\btuna\b/, 25, null, { can: 140 }), F(/\bsalmon\b/, 20, 150), F(/\b(?:cod|haddock|halibut|tilapia|sea bass|white fish|snapper|hake|pollock|trout|mackerel|sardines?|fish)\b/, 18, 150),
  F(/\b(?:shrimp|prawns?|scallops?|crab|lobster)\b/, 20, 15), F(/\b(?:mussels|clams|squid|calamari)\b/, 13), F(/\banchov(?:y|ies)\b/, 25, 4),
  // eggs and dairy
  F(/\begg whites?\b/, 11, 33), F(/\begg yolks?\b/, 16, 17), F(/\beggs?\b/, 13, 50),
  F(/\bgreek yogh?urt|skyr|quark\b/, 10), F(/\byogh?urt\b/, 3.5), F(/\bbuttermilk|kefir\b/, 3.3), F(/\bmilk\b(?! chocolate)/, 3.4),
  F(/\b(?:heavy |double |single |whipping |light )?cream\b(?! cheese)|half[- ]and[- ]half|cr[eè]me fra[iî]che|sour cream\b/, 2.4),
  F(/\bcream cheese|mascarpone\b/, 6), F(/\bricotta\b/, 11), F(/\bcottage cheese\b/, 11), F(/\bfeta\b/, 14), F(/\bhalloumi\b/, 21),
  F(/\bparmesan|parmigiano|pecorino|grana padano\b/, 36), F(/\bmozzarella|burrata\b/, 22), F(/\bgoat cheese|ch[eè]vre\b/, 19),
  F(/\bcheddar|gruy[eè]re|emmental|swiss cheese|monterey jack|gouda|manchego|provolone|cheese\b/, 25),
  F(/\bbutter\b/, 0.9), F(/\bghee|lard|shortening|margarine\b/, 0),
  // plant proteins
  F(/\bextra[- ]firm tofu\b/, 15, null, { block: 400 }), F(/\btofu\b/, 12, null, { block: 400 }), F(/\btempeh\b/, 19), F(/\bedamame\b/, 11),
  F(/\b(?:dried|dry) (?:\w+ )?(?:beans|chickpeas|lentils|split peas)\b/, 22),
  F(/\blentils\b/, 24, null, { canned: 9 }), F(/\bchickpeas|garbanzo\b/, 20, null, { canned: 7 }),
  F(/\b(?:black|kidney|cannellini|pinto|navy|white|butter|borlotti|haricot|great northern|lima|fava|broad)? ?beans\b(?! sprouts)/, 21, null, { canned: 7 }),
  F(/\bgreen beans|string beans\b/, 1.8),
  // nuts and seeds
  F(/\bpeanuts\b/, 26), F(/\balmonds|almond flour|ground almonds|almond meal\b/, 21), F(/\bcashews\b/, 18), F(/\bpistachios\b/, 20),
  F(/\bwalnuts\b/, 15), F(/\bhazelnuts\b/, 15), F(/\bpecans|macadamia\b/, 9), F(/\bpine nuts\b/, 14),
  F(/\bpumpkin seeds|pepitas|hemp seeds\b/, 30), F(/\bsunflower seeds\b/, 21), F(/\bsesame seeds\b/, 18), F(/\bchia\b/, 17), F(/\bflax|linseed\b/, 18),
  // grains and starches (dry)
  F(/\bcooked (?:\w+ )?rice\b/, 2.7), F(/\brice\b(?! vinegar| wine)/, 7), F(/\bquinoa\b/, 14), F(/\bcouscous|bulgur|farro|barley|freekeh\b/, 12),
  F(/\b(?:rolled |old[- ]fashioned |steel[- ]cut |porridge )?oats\b/, 13),
  F(/\bbread flour\b/, 12), F(/\bwhole[- ]?wheat flour|wholemeal flour|spelt flour\b/, 13), F(/\bflour\b/, 10),
  F(/\b(?:spaghetti|pasta|penne|rigatoni|linguine|fettuccine|macaroni|orzo|lasagna|lasagne|tagliatelle|fusilli|orecchiette|bucatini|pappardelle|gnocchi)\b/, 13),
  F(/\b(?:noodles|ramen|udon|soba)\b/, 11), F(/\bpolenta|cornmeal|grits|semolina\b/, 8),
  F(/\btortillas?\b/, 8, 45), F(/\b(?:pita|naan|flatbreads?)\b/, 9, 60), F(/\bbagels?\b/, 10, 100), F(/\b(?:buns?|rolls?|brioche)\b/, 9, 60),
  F(/\b(?:panko|bread ?crumbs|breadcrumbs)\b/, 13), F(/\bbread|sourdough|baguette|ciabatta\b/, 9, null, { slice: 35 }),
  // vegetables and fruit (low, but counted)
  F(/\bsweet potato(?:es)?\b/, 1.6, 200), F(/\bpotato(?:es)?\b/, 2, 200), F(/\bpeas\b/, 5), F(/\bcorn\b/, 3.3, 150),
  F(/\bbroccoli|brussels sprouts|cauliflower|kale\b/, 3, 400), F(/\bspinach\b/, 2.9), F(/\bmushrooms?\b/, 3, 20),
  F(/\bonions?|shallots?|leeks?\b/, 1.1, 150), F(/\bscallions?|spring onions?|green onions?\b/, 1.8, 15), F(/\bgarlic\b/, 6.4, 5),
  F(/\bginger\b/, 1.8, 15), F(/\btomato(?:es)?\b/, 1, 120), F(/\b(?:bell )?peppers?\b|capsicum/, 1, 150), F(/\bchil(?:e|i|li)s?|jalape[nñ]os?\b/, 2, 15),
  F(/\bcarrots?\b/, 0.9, 60), F(/\bcelery\b/, 0.7, 40), F(/\bzucchini|courgettes?|cucumbers?|eggplants?|aubergines?\b/, 1.2, 250),
  F(/\bavocados?\b/, 2, 150), F(/\bbananas?\b/, 1.1, 120), F(/\b(?:lemons?|limes?|oranges?|apples?|pears?|berries|strawberries|blueberries|raspberries)\b/, 0.6, 120),
  F(/\blettuce|greens|arugula|rocket|cabbage|bok choy\b/, 1.4, 300),
  F(/\bcocoa\b/, 20), F(/\bchocolate\b/, 6), F(/\braisins|dates|dried (?:fruit|cranberries|apricots)\b/, 2.5), F(/\bcoconut\b/, 7),
];

const COUNT_GRAMS = { clove: 5, slice: 30, bunch: 100, sprig: 1, pinch: 0.5, dash: 0.5, drop: 0, handful: 30, head: 500, fillet: 150, cube: 10, knob: 15, piece: null, strip: 25, link: 75, leaf: 1, ear: 150, stalk: 40, rib: 40, sheet: 10, scoop: 30 };

function findFood(name) {
  const n = name.toLowerCase().replace(/\([^)]*\)/g, ' ');
  return FOODS.find((f) => f.re.test(n)) || null;
}

// Grams of the ingredient, or null if we can't tell.
function gramsOf(item, food, mult) {
  if (item.qty == null) return null;
  const q = (item.qtyMax != null ? (item.qty + item.qtyMax) / 2 : item.qty) * mult;
  const name = fillTemplate(item.name, item.measures, 1).toLowerCase();
  const perMl = item.density ? item.density / 236.588 : 1;
  switch (item.unit) {
    case 'g': return q;
    case 'ml': return q * perMl;
    case 'tsp': return q * 4.929 * perMl;
    case 'tbsp': return q * 14.787 * perMl;
    default: break;
  }
  const sizeG = item.size && (item.size.match(/(\d+(?:\.\d+)?)\s*(kg|g)\b/) || null);
  const sized = sizeG ? parseFloat(sizeG[1]) * (sizeG[2] === 'kg' ? 1000 : 1) : null;
  if (item.unit === 'can' || item.unit === 'tin' || item.unit === 'jar') {
    if (food && food.can) return q * food.can;
    let g = sized || 400;
    if (food && food.canned != null && /bean|chickpea|lentil|garbanzo/.test(name)) g *= 0.6; // drained
    return q * g;
  }
  if (item.unit === 'block' || item.unit === 'package' || item.unit === 'packet' || item.unit === 'pkg') {
    return q * (sized || (food && food.block) || null) || null;
  }
  if (item.unit === 'cube' && food && food.cube) return q * food.cube;
  if (item.unit === 'slice' && food && food.slice) return q * food.slice;
  if (item.unit && COUNT_GRAMS[item.unit] != null) return q * COUNT_GRAMS[item.unit];
  if (!item.unit) {
    if (sized) return q * sized;
    if (food && food.each != null) return q * food.each;
  }
  return null;
}

// -> { total, perServing, servings, items: [{name, grams, protein}], notCounted: [names] }
export function estimateProtein(recipe, mult = 1) {
  const items = [];
  const notCounted = [];
  let total = 0;
  for (const it of recipe.ingredients || []) {
    if (it.type !== 'item') continue;
    const name = fillTemplate(it.name, it.measures, 1).replace(/\s+/g, ' ').trim() || it.raw;
    const food = findFood(name);
    if (food && food.p === 0) continue; // salt, oil, spices…
    if (it.qty == null) continue; // "to taste" items
    const g = gramsOf(it, food, mult);
    if (!food || g == null) { notCounted.push(name); continue; }
    let protein = g * food.p / 100;
    if (food.boneIn || /\bbone[- ]in\b|\bwhole\b.*\b(?:chicken|fish)\b/.test(name.toLowerCase())) protein *= 0.7;
    if (food.canned != null && (it.unit === 'can' || /\b(?:canned|tinned|drained|cooked)\b/.test(name.toLowerCase()))) protein = g * food.canned / 100;
    total += protein;
    if (protein >= 0.5) items.push({ name, grams: g, protein });
  }
  const s = recipe.servings && recipe.servings.qty ? recipe.servings.qty * mult : null;
  // "Makes 24 cookies" isn't servings of a meal, but per-item protein is still useful
  return {
    total, servings: s, perServing: s ? total / s : null,
    items: items.sort((a, b) => b.protein - a.protein), notCounted,
  };
}

export function formatProtein(est) {
  if (!est || (!est.items.length && !est.total)) return '';
  const r = (x) => (x < 10 ? Math.round(x * 2) / 2 : Math.round(x));
  if (est.perServing != null) return `≈ ${r(est.perServing)} g protein per serving`;
  return `≈ ${r(est.total)} g protein in total`;
}
