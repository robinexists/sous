import { test, eq, ok } from './harness.js';
import { parseNum, convertText, formatAmount, fmtFrac, toMetric } from '../js/units.js';
import { parseIngredient, parseRecipe, parseServings } from '../js/parser.js';
import { formatIngredient, formatServings, toShoppingEntry, addToList, formatEntry, ingredientsToText } from '../js/scale.js';
import { BA_PASTE, BLOG_PASTE, JSONLD_HTML, HEADERLESS } from './fixtures.js';

const fmt = (line, mult = 1) => formatIngredient(parseIngredient(line), mult).text;

// ---------------------------------------------------------------- numbers
test('parses fractions, mixed numbers and decimals', () => {
  eq(parseNum('1 1/2'), 1.5); eq(parseNum('1½'), 1.5); eq(parseNum('½'), 0.5);
  eq(parseNum('1-1/2'), 1.5); eq(parseNum('2.5'), 2.5); eq(parseNum('3/4'), 0.75); eq(parseNum('1 ½'), 1.5);
});
test('formats nice fractions', () => {
  eq(fmtFrac(1.5), '1½'); eq(fmtFrac(0.25), '¼'); eq(fmtFrac(0.33), '⅓'); eq(fmtFrac(2), '2'); eq(fmtFrac(12.5), '12½');
});

// ---------------------------------------------------------------- unit conversion
test('weights convert to g and kg', () => {
  eq(fmt('2 lb. skinless, boneless chicken thighs'), '910 g skinless, boneless chicken thighs');
  eq(fmt('12 oz semisweet chocolate chips'), '340 g semisweet chocolate chips');
  eq(fmt('1 1/2 lb potatoes'), '680 g potatoes');
  eq(fmt('3 lb. pork shoulder'), '1.35 kg pork shoulder');
});
test('cups of dry goods use densities; liquids stay in ml', () => {
  eq(fmt('2 ¼ cups all-purpose flour'), '280 g all-purpose flour');
  eq(fmt('1 cup packed light brown sugar'), '215 g packed light brown sugar');
  eq(fmt('1½ cups jasmine rice'), '290 g jasmine rice');
  eq(fmt('1/2 cup chopped walnuts optional'), '60 g chopped walnuts optional');
  eq(fmt('¼ cup unseasoned rice vinegar'), '60 ml unseasoned rice vinegar');
  eq(fmt('1 cup whole milk'), '240 ml whole milk');
  eq(fmt('2-3 cups water'), '470–710 ml water');
  eq(fmt('1 quart chicken stock'), '950 ml chicken stock');
  eq(fmt('8 cups vegetable broth'), '1.9 l vegetable broth');
});
test('butter sticks and redundant measures', () => {
  eq(fmt('1 cup (2 sticks) unsalted butter'), '225 g unsalted butter');
  eq(fmt('1 stick butter, softened'), '115 g butter, softened');
  eq(fmt('4 Tbsp. (½ stick) unsalted butter'), '4 tbsp unsalted butter');
});
test('metric given in the line wins', () => {
  eq(fmt('1 cup (125 g) flour'), '125 g flour');
  eq(fmt('2 cups/480 ml milk'), '480 ml milk');
  eq(fmt('200g plain flour'), '200 g plain flour');
});
test('cans and sizes', () => {
  eq(fmt('1 (14-oz.) can unsweetened coconut milk'), '1 (400 g) can unsweetened coconut milk');
  eq(fmt('2 (28-oz.) cans whole peeled tomatoes'), '2 (790 g) cans whole peeled tomatoes');
  eq(fmt('2 15-oz. cans chickpeas, rinsed'), '2 (430 g) cans chickpeas, rinsed');
  eq(fmt('1 2-inch piece ginger, peeled'), '1 (5 cm) piece ginger, peeled');
});
test('spoons stay as tbsp/tsp, including alternatives', () => {
  eq(fmt('1 Tbsp. Diamond Crystal or 1¾ tsp. Morton kosher salt'), '1 tbsp Diamond Crystal or 1¾ tsp Morton kosher salt');
  eq(fmt('1 teaspoon baking soda'), '1 tsp baking soda');
  eq(fmt('2 T olive oil'), '2 tbsp olive oil');
});
test('items without amounts pass through', () => {
  eq(fmt('Kosher salt and freshly ground pepper'), 'Kosher salt and freshly ground pepper');
  eq(fmt('A pinch of saffron'), '1 pinch saffron');
});
test('oven temperatures, sizes and amounts in method text', () => {
  eq(convertText('Preheat oven to 425°.'), 'Preheat oven to 220°C.');
  eq(convertText('Preheat the oven to 350°F (180°C).'), 'Preheat the oven to 180°C.');
  eq(convertText('Heat oven to 375 degrees F.'), 'Heat oven to 190°C.');
  eq(convertText('until a thermometer registers 165°F'), 'until a thermometer registers 74°C');
  eq(convertText('Grease a 9x13-inch baking dish.'), 'Grease a 23 x 33 cm baking dish.');
  eq(convertText('Cut into 1-inch pieces.'), 'Cut into 2.5 cm pieces.');
  eq(convertText('Heat a 12" skillet.'), 'Heat a 30 cm skillet.');
  eq(convertText('Roll out to ¼-inch-thick.'), 'Roll out to 5 mm thick.');
  eq(convertText('Add 1 cup water and 8 oz. pasta.'), 'Add 240 ml water and 225 g pasta.');
  eq(convertText('Whisk in ½ cup sugar.'), 'Whisk in 100 g sugar.');
  eq(convertText('Rotate the pan 180 degrees.'), 'Rotate the pan 180 degrees.');
  eq(convertText('Bake at 200°C for 20 minutes.'), 'Bake at 200°C for 20 minutes.');
});

// ---------------------------------------------------------------- scaling
test('scaling rescales amounts and switches units', () => {
  eq(fmt('1 (14-oz.) can coconut milk', 2), '2 (400 g) cans coconut milk');
  eq(fmt('4 Tbsp. unsalted butter', 3), '170 g unsalted butter');
  eq(fmt('1 Tbsp. Diamond Crystal or 1¾ tsp. Morton kosher salt', 2), '2 tbsp Diamond Crystal or 3½ tsp Morton kosher salt');
  eq(fmt('2 large eggs', 0.5), '1 large egg');
  eq(fmt('1 lemon', 2), '2 lemons');
  eq(fmt('1 1/2 lb potatoes', 2), '1.35 kg potatoes');
  eq(fmt('2-3 cups water', 1.5), '0.7–1.05 l water');
  eq(fmt('1 tsp salt', 3), '1 tbsp salt');
  eq(fmt('½ cup granulated sugar', 1.5), '150 g granulated sugar');
});
test('servings scale', () => {
  eq(formatServings(parseServings('4 servings'), 1.5), '6 servings');
  eq(formatServings(parseServings('Serves 4 to 6'), 2), 'Serves 8–12');
  eq(formatServings(parseServings('Makes about 24 cookies'), 0.5), 'Makes about 12 cookies');
  eq(formatServings(parseServings('Servings: 4'), 1), '4 servings');
});

// ---------------------------------------------------------------- shopping list
test('shopping list combines matching units', () => {
  const egg = parseIngredient('2 large eggs');
  let list = addToList([], [toShoppingEntry(egg, 1), toShoppingEntry(egg, 1)]);
  eq(list.length, 1); eq(formatEntry(list[0]), '4 large eggs');
  list = addToList(list, [toShoppingEntry(parseIngredient('1 cup (125 g) flour')), toShoppingEntry(parseIngredient('200 g flour'))]);
  eq(list.length, 2); eq(formatEntry(list[1]), '330 g flour');
  list = addToList(list, [toShoppingEntry(parseIngredient('1 tbsp olive oil')), toShoppingEntry(parseIngredient('1 tsp olive oil'))]);
  eq(formatEntry(list[2]), '4 tsp olive oil');
  list = addToList(list, [toShoppingEntry(parseIngredient('1 cup olive oil'))]);
  eq(list.length, 4, 'ml does not merge with spoons');
  list[0].checked = true;
  list = addToList(list, [toShoppingEntry(egg, 1)]);
  eq(list.length, 5, 'ticked items are not merged into');
});
test('shopping entries are scaled and named without prep notes', () => {
  const e = toShoppingEntry(parseIngredient('1 large onion, finely chopped'), 2);
  eq(formatEntry(e), '2 large onions');
  eq(formatEntry(toShoppingEntry(parseIngredient('2 lb. chicken thighs'), 1.5)), '1.35 kg chicken thighs');
  eq(formatEntry(toShoppingEntry(parseIngredient('2 lb bone-in, skin-on chicken thighs'))), '910 g bone-in, skin-on chicken thighs');
  eq(formatEntry(toShoppingEntry(parseIngredient('4 garlic cloves, smashed'))), '4 garlic cloves');
});

// ---------------------------------------------------------------- whole pastes
test('Bon Appétit-style paste', () => {
  const r = parseRecipe(BA_PASTE);
  eq(r.title, 'Crispy Gochujang Chicken Thighs With Charred Scallions');
  eq(formatServings(r.servings), '4 servings');
  const items = r.ingredients.filter((i) => i.type === 'item');
  eq(items.length, 11);
  eq(r.ingredients.filter((i) => i.type === 'heading').map((h) => h.text), ['Sauce']);
  eq(formatIngredient(items[4]).text, '1 bunch scallions, trimmed');
  eq(r.steps.length, 5);
  eq(r.steps[0].text.startsWith('Preheat oven to 220°C.'), true);
  ok(r.steps[1].text.includes('2.5 cm pieces') && r.steps[1].text.includes('74°C'), r.steps[1].text);
  ok(r.steps[2].text.includes('240 ml water'), r.steps[2].text);
  eq(r.source.name, 'Bon Appétit');
});
test('food-blog paste with story, ads, nutrition and comments', () => {
  const r = parseRecipe(BLOG_PASTE);
  eq(r.title, 'Brown Butter Chocolate Chip Cookies');
  eq(formatServings(r.servings), '24 cookies');
  const texts = r.ingredients.map((i) => (i.type === 'heading' ? `# ${i.text}` : formatIngredient(i).text));
  eq(texts, [
    '225 g unsalted butter', '280 g all-purpose flour', '1 tsp baking soda', '1 tsp fine sea salt',
    '215 g packed light brown sugar', '100 g granulated sugar', '2 large eggs room temperature',
    '1 tbsp vanilla extract', '340 g semisweet chocolate chips', '60 g chopped walnuts optional',
    '# For the topping', 'Flaky sea salt',
  ]);
  eq(r.steps.length, 5);
  eq(r.steps[0].text, 'Preheat the oven to 180°C. Line two baking sheets with parchment paper.');
  ok(r.steps[4].text.includes('5 cm apart'), r.steps[4].text);
  ok(!r.steps.some((s) => /Nutrition|Calories|Instagram|Sarah/.test(s.text)), 'junk removed');
});
test('JSON-LD in pasted HTML is used first', () => {
  const r = parseRecipe(JSONLD_HTML);
  eq(r.via, 'json-ld');
  eq(r.title, 'Creamy Lemon Pasta');
  eq(formatServings(r.servings), '4 servings');
  eq(r.ingredients.map((i) => formatIngredient(i).text), [
    '450 g spaghetti', '120 ml heavy cream', '2 tbsp unsalted butter', '100 g finely grated Parmesan', '2 lemons, zested and juiced',
  ]);
  eq(r.steps.map((s) => s.type), ['step', 'heading', 'step', 'step']);
  ok(r.steps[2].text.includes('30 cm skillet'), r.steps[2].text);
  eq(r.source.url, 'https://example.com/lemon-pasta/');
});
test('JSON-LD from the clipboard HTML beats the plain text', () => {
  const r = parseRecipe('some messy text', { html: JSONLD_HTML });
  eq(r.title, 'Creamy Lemon Pasta');
});
test('paste with no headings at all', () => {
  const r = parseRecipe(HEADERLESS);
  eq(r.title, 'Quick Tomato Soup');
  eq(r.ingredients.map((i) => formatIngredient(i).text), [
    '2 tbsp olive oil', '1 onion, chopped', '2 (790 g) cans whole peeled tomatoes', '470 ml vegetable stock',
  ]);
  eq(r.steps.length, 2);
});
test('a bare link explains that it cannot be fetched', () => {
  eq(parseRecipe('https://www.bonappetit.com/recipe/something').error, 'url');
  eq(parseRecipe('Check out this recipe\nhttps://www.bonappetit.com/recipe/something').error, 'url');
});
test('editor text round-trips', () => {
  const r = parseRecipe(BLOG_PASTE);
  const txt = ingredientsToText(r.ingredients);
  ok(txt.includes('For the topping:'), txt);
  const again = txt.split('\n').map((l) => formatIngredient(parseIngredient(l)).text);
  eq(again[0], '225 g unsalted butter');
  eq(again[1], '280 g all-purpose flour');
});
test('toMetric keeps spoons with density for later', () => {
  const m = toMetric(2, null, 'tbsp', 'butter');
  eq(m.unit, 'tbsp'); eq(m.density, 227);
  eq(formatAmount(1500, null, 'g'), '1.5 kg');
});

// ---------------------------------------------------------------- link import, photos, tags
import { imageFromLd, ogImage } from '../js/parser.js';
import { findUrl, isLinkOnly, decodeImportHash, encodeSousExport, decodeSousExport, encodeSousBundle, decodeSousAny, bookmarkletCode } from '../js/importer.js';
import { recipeMatches, customLabels } from '../js/scale.js';

test('recipe photo comes from JSON-LD or og:image', () => {
  eq(imageFromLd('https://a.com/x.jpg'), 'https://a.com/x.jpg');
  eq(imageFromLd([{ '@type': 'ImageObject', url: 'https://a.com/y.jpg' }]), 'https://a.com/y.jpg');
  eq(imageFromLd({ url: ['https://a.com/z.jpg'] }), 'https://a.com/z.jpg');
  eq(ogImage('<meta property="og:image" content="https://a.com/og.jpg?w=1&amp;h=2">'), 'https://a.com/og.jpg?w=1&h=2');
  eq(ogImage('<meta content="https://a.com/rev.jpg" property="og:image" />'), 'https://a.com/rev.jpg');
  const r = parseRecipe(JSONLD_HTML.replace('"name":"Creamy Lemon Pasta"', '"name":"Creamy Lemon Pasta","image":["https://example.com/pasta.jpg"]'));
  eq(r.image, 'https://example.com/pasta.jpg');
});
test('links in pastes are recognised', () => {
  eq(findUrl('Look at this https://www.bonappetit.com/recipe/x).'), 'https://www.bonappetit.com/recipe/x');
  ok(isLinkOnly('Crispy Rice Salad\nhttps://www.bonappetit.com/recipe/crispy-rice'));
  ok(!isLinkOnly(BLOG_PASTE));
});
test('Send to Sous payload is decoded and parsed', () => {
  const ld = JSON.stringify({ '@type': 'Recipe', name: 'Button Soup', recipeIngredient: ['2 cups water', '1 lb. carrots'], recipeInstructions: 'Simmer.', image: 'https://x.com/s.jpg' });
  const hash = '#import=' + encodeURIComponent(JSON.stringify({ u: 'https://www.bonappetit.com/recipe/button-soup', t: 'Button Soup', i: 'https://x.com/og.jpg', l: ld }));
  const p = decodeImportHash(hash);
  eq(p.url, 'https://www.bonappetit.com/recipe/button-soup');
  const r = parseRecipe('', { html: `<script type="application/ld+json">${p.ld}</script>` });
  eq(r.title, 'Button Soup');
  eq(r.ingredients.map((i) => formatIngredient(i).text), ['470 ml water', '450 g carrots']);
  eq(r.image, 'https://x.com/s.jpg');
  eq(decodeImportHash('#other'), null);
});
test('the button code is valid JavaScript with no bare # or %', () => {
  const code = bookmarkletCode('https://robinexists.github.io/sous/');
  ok(code.startsWith('javascript:'));
  const body = code.slice('javascript:'.length);
  ok(!/[#%]/.test(body), 'no # or % characters');
  new Function(body); // throws on a syntax error
});
test('recipes copy between Safari and the home-screen app', () => {
  const r = { id: 'abc', title: 'T', ingredients: [parseIngredient('1 cup milk')], steps: [], tags: ['easy'] };
  const back = decodeSousExport(encodeSousExport(r));
  eq(back.title, 'T'); eq(back.id, undefined); eq(back.tags, ['easy']);
  eq(decodeSousExport('{"foo":1}'), null);
});
test('saved search and tag filters', () => {
  const a = { title: 'Gochujang Chicken', source: { name: 'bonappetit.com' }, tags: ['solo dinner', 'easy'], ingredients: [parseIngredient('2 Tbsp. gochujang'), parseIngredient('1 lb. chicken thighs')] };
  const b = { title: 'Brownies', source: { name: '' }, tags: ['treats', 'hard', 'chocolate'], ingredients: [parseIngredient('200 g dark chocolate')] };
  const c = { title: 'Desk Salad', tags: ['work lunch', 'easy'], ingredients: [parseIngredient('1 cup quinoa')] };
  const pick = (q, t) => [a, b, c].filter((r) => recipeMatches(r, q, t)).map((r) => r.title);
  eq(pick('chicken'), ['Gochujang Chicken']);
  eq(pick('thighs'), ['Gochujang Chicken'], 'matches ingredients');
  eq(pick('bonappetit'), ['Gochujang Chicken'], 'matches source');
  eq(pick('', ['easy']), ['Gochujang Chicken', 'Desk Salad']);
  eq(pick('', ['solo dinner', 'work lunch']), ['Gochujang Chicken', 'Desk Salad'], 'any within a group');
  eq(pick('', ['work lunch', 'hard']), [], 'every group must match');
  eq(pick('', ['chocolate']), ['Brownies'], 'custom labels');
  eq(customLabels([a, b, c]), ['chocolate']);
});

// ---------------------------------------------------------------- imperial switch
import { setUnitSystem, toImperialText } from '../js/units.js';
test('imperial switch shows US units from the stored metric', () => {
  setUnitSystem('imperial');
  try {
    eq(fmt('2 ¼ cups all-purpose flour'), '2¼ cups all-purpose flour');
    eq(fmt('2 lb. chicken thighs'), '2 lb chicken thighs');
    eq(fmt('12 oz semisweet chocolate chips'), '2 cups semisweet chocolate chips');
    eq(fmt('8 oz. dried pasta'), '8 oz dried pasta');
    eq(fmt('1 cup whole milk'), '1 cup whole milk');
    eq(fmt('500 ml chicken stock'), '2 cups chicken stock');
    eq(fmt('2 litres water'), '2 quarts water');
    eq(fmt('1 (14-oz.) can coconut milk'), '1 (14 oz) can coconut milk');
    eq(fmt('3 Tbsp. olive oil', 4), '¾ cup olive oil');
    eq(fmt('1 tsp salt'), '1 tsp salt');
    eq(toImperialText('Preheat oven to 220°C. Grease a 23 x 33 cm dish; cut into 2.5 cm pieces.'), 'Preheat oven to 425°F. Grease a 9 x 13 inch dish; cut into 1 inch pieces.');
    eq(toImperialText('Add 240 ml water and 225 g pasta, then 100 g sugar.'), 'Add 1 cup water and 8 oz pasta, then ½ cup sugar.');
    eq(toImperialText('until it reaches 74°C'), 'until it reaches 165°F');
    eq(formatServings(parseServings('Makes 1 (9x5-inch) loaf')), 'Makes 1 (9 x 5 inch) loaf');
    eq(formatEntry(toShoppingEntry(parseIngredient('1 kg potatoes'))), '2¼ lb potatoes');
  } finally { setUnitSystem('metric'); }
});

test('method text is stored in metric even while Imperial is showing, and given grams win', () => {
  setUnitSystem('imperial');
  try {
    eq(convertText('Add 1 cup water.'), 'Add 240 ml water.');
  } finally { setUnitSystem('metric'); }
  eq(convertText('Whisk 1½ cups plus 1 Tbsp. (200 g) all-purpose flour, 1¼ tsp. (4 g) Diamond Crystal salt.'),
    'Whisk 200 g all-purpose flour, 1¼ tsp Diamond Crystal salt.');
});

test('made-it filter', () => {
  const a = { title: 'A', tags: ['easy'], made: true, ingredients: [] };
  const b = { title: 'B', tags: ['easy'], ingredients: [] };
  eq([a, b].filter((r) => recipeMatches(r, '', ['made it'])).map((r) => r.title), ['A']);
  eq([a, b].filter((r) => recipeMatches(r, '', ['not tried yet', 'easy'])).map((r) => r.title), ['B']);
});

test('recipe-plugin clutter is tidied but the original is kept', () => {
  const it = parseIngredient('1 tsp baking soda (, sifted (bi-carbonate soda) (Note 1))');
  eq(formatIngredient(it).text, '1 tsp baking soda (sifted (bi-carbonate soda))');
  eq(it.raw, '1 tsp baking soda (, sifted (bi-carbonate soda) (Note 1))');
  eq(fmt('1/2 tsp cooking salt ((half for table salt))'), '½ tsp cooking salt (half for table salt)');
  eq(fmt('80g (5 tbsp) unsalted butter (, melted)'), '80 g unsalted butter (melted)');
});

test('copy all recipes and paste them into another Sous', () => {
  const a = { id: '1', title: 'A', ingredients: [parseIngredient('1 cup milk')], steps: [] };
  const b = { id: '2', title: 'B', ingredients: [], steps: [], made: true };
  const list = decodeSousAny(encodeSousBundle([a, b]));
  eq(list.map((r) => r.title), ['A', 'B']); eq(list[0].id, undefined); eq(list[1].made, true);
  eq(decodeSousAny(encodeSousExport(a)).map((r) => r.title), ['A'], 'single recipe works too');
  eq(decodeSousAny('hello'), null);
});

// ---------------------------------------------------------------- protein
import { estimateProtein, formatProtein } from '../js/nutrition.js';
test('protein estimate per serving', () => {
  const r = parseRecipe(`Test Bowl
Serves 4
Ingredients
2 lb. boneless chicken breasts
4 large eggs
1 (15-oz.) can chickpeas, drained
1 cup jasmine rice
2 Tbsp. olive oil
Kosher salt
1 tsp. ground cumin
3 dragonfruit glazes
Instructions
Cook everything together until done, about 20 minutes.`);
  const e = estimateProtein(r);
  // chicken 907 g x 23% = 209; eggs 4 x 50 g x 13% = 26; chickpeas 425 g x 0.6 x 7% = 18; rice 190 g x 7% = 13
  ok(Math.abs(e.total - 266) < 8, `total ${e.total}`);
  eq(formatProtein(e), '≈ 67 g protein per serving');
  eq(e.notCounted, ['dragonfruit glazes']);
  eq(e.items[0].name, 'boneless chicken breasts');
  eq(formatProtein(estimateProtein(r, 2)), '≈ 67 g protein per serving', 'per serving does not change with batch size');
});
test('protein: bone-in meat, tofu blocks, no servings', () => {
  const r = { servings: null, ingredients: [parseIngredient('1 (14-oz.) block extra-firm tofu'), parseIngredient('1 lb. bone-in chicken thighs')] };
  const e = estimateProtein(r);
  // tofu 400 g x 15% = 60; thighs 454 g x 19% x 0.7 = 60
  ok(Math.abs(e.total - 120) < 4, `total ${e.total}`);
  eq(formatProtein(e), '≈ 120 g protein in total');
});

// ---------------------------------------------------------------- the story before the recipe
import { extractStory } from '../js/story.js';
test('the story and description before a recipe are kept for See original', () => {
  const html = `<html><head><script type="application/ld+json">{"@type":"Recipe","name":"Plum Cake","description":"A soft, jammy cake for late summer."}</script></head>
  <body><nav><p>Home Recipes About this blog and its many many pages of things</p></nav>
  <article><p>Every September my grandmother baked this cake with plums from the tree behind her house.</p>
  <p>Jump to recipe and print it, or subscribe to the newsletter for more recipes like this!</p>
  <p>The trick is to let the batter rest so the plums sink just a little into the crumb.</p>
  <div class="wprm-recipe-container"><p>Preheat the oven to 180C and butter a 23cm tin, then get going.</p></div>
  <div id="comments"><p>I made this and it was lovely, thank you so much for sharing!</p></div></article></body></html>`;
  eq(extractStory(html, { title: 'Plum Cake' }), [
    'A soft, jammy cake for late summer.',
    'Every September my grandmother baked this cake with plums from the tree behind her house.',
    'The trick is to let the batter rest so the plums sink just a little into the crumb.',
  ]);
  const pasted = 'Plum Cake\nBy Jo Bloggs\nEvery September my grandmother baked this cake with plums from the tree.\nPrep time 20 mins\nIngredients\n200 g flour\nMethod\nMix.';
  eq(extractStory(pasted, { title: 'Plum Cake' }), ['Every September my grandmother baked this cake with plums from the tree.']);
  eq(extractStory('{"@type":"Recipe","description":"Short and sweet."}', { story: 'A long story about plums and summers by the sea.\n\nAnd a second paragraph about the tree.' }),
    ['Short and sweet.', 'A long story about plums and summers by the sea.', 'And a second paragraph about the tree.']);
});

// ---------------------------------------------------------------- plain-text export
import { recipesToText } from '../js/scale.js';
test('all recipes save as a readable plain-text file', () => {
  const r = parseRecipe(BA_PASTE);
  const txt = recipesToText([{ ...r, source: { url: 'https://example.com/x' }, tags: ['easy'], made: true, mult: 1 },
    { title: 'Toast', ingredients: [parseIngredient('2 slices bread')], steps: [{ type: 'step', text: 'Toast it.' }] }]);
  ok(txt.startsWith(String(r.title).toUpperCase()), 'title first');
  ok(txt.includes('Source: https://example.com/x') && txt.includes('Tags: easy') && txt.includes('Made it: yes'));
  ok(/\nINGREDIENTS\n- /.test(txt) && /\nMETHOD\n1\. /.test(txt), 'sections with bullets and numbered steps');
  ok(txt.includes('========================================\n\nTOAST\n') && txt.includes('- 2 slices bread') && txt.includes('1. Toast it.'));
  ok(!/[{}"]/.test(txt.split('TOAST')[1]), 'no JSON');
});

// ---------------------------------------------------------------- recipes in parts
test('ingredient and method subheadings in their many forms', () => {
  const r = parseRecipe(`**Layer Cake**\nServes 8\n\nIngredients\nFor the sponge\n200 g flour\n2 eggs\n## Filling\n100 g jam\n**Buttercream**\n150 g butter\nTo serve\nfresh berries\nGARNISH\n1 tbsp sprinkles\n\nMethod\nFor the sponge:\nMix the flour and eggs. Bake for 20 minutes.\n## Buttercream\nBeat the butter until pale.\nTo assemble\nSandwich the cakes together.`);
  eq(r.title, 'Layer Cake');
  eq(r.ingredients.filter((x) => x.type === 'heading').map((x) => x.text), ['For the sponge', 'Filling', 'Buttercream', 'To serve', 'GARNISH']);
  eq(r.ingredients.filter((x) => x.type === 'item').length, 6);
  eq(r.steps.filter((x) => x.type === 'heading').map((x) => x.text), ['For the sponge', 'Buttercream', 'To assemble']);
  const t = parseRecipe('# Plum Tart\nServes 8\n\nIngredients\nFor the pastry:\n200 g plain flour\n100 g cold butter, cubed\nFor the filling:\n50 g butter, softened\n6 plums, halved\nTo serve:\ncrème fraîche\n\nMethod\nTo make the pastry:\nRub the butter into the flour.\n\nTo finish:\nBake at 200°C for 35 minutes.');
  eq(t.title, 'Plum Tart');
  eq(t.ingredients.map((x) => (x.type === 'heading' ? `[${x.text}]` : x.raw)), ['[For the pastry]', '200 g plain flour', '100 g cold butter, cubed', '[For the filling]', '50 g butter, softened', '6 plums, halved', '[To serve]', 'crème fraîche']);
  eq(t.steps.map((x) => (x.type === 'heading' ? `[${x.text}]` : x.text)), ['[To make the pastry]', 'Rub the butter into the flour.', '[To finish]', 'Bake at 200°C for 35 minutes.']);
});
