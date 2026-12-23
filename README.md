# Sous

A small phone-friendly web app for cooking from recipes found online.

- **Paste any recipe**: the whole page from a food blog, or text copied from the Bon Appétit app or site. Sous strips the headnotes, life stories, ads, nav, ratings, nutrition panels and comments, keeping the title, servings, ingredients (with section headings) and numbered steps. If the paste contains schema.org `Recipe` JSON-LD (e.g. page HTML), that is used first.
- **Metric everywhere**: g/kg, ml/l, °C and cm, including temperatures and pan sizes in the method. Cups of common dry goods (flour, sugar, butter, rice, nuts, oats…) become grams, other cups become ml. Spoons stay as tbsp/tsp. Handles fractions (½, 1 1/2), ranges (2–3), sticks of butter, "1 (14-oz.) can" and metric amounts already given in the line.
- **Scale the batch**: type any multiplier or tap ½× 1× 2× 3×. Amounts and servings update as you go.
- **Shopping list**: tap ingredients to add them. Duplicates with matching units are combined. Tick items off, add your own, then copy or share as text.
- **Save, edit and write recipes**: saved recipes keep the original paste and its source, so **See original** always shows where a recipe came from and its original ingredient lines.
- **Week plan**: add saved recipes to any day with **+**, then **Make shopping list** gathers every ingredient so you can untick what you already have.

Everything stays in your browser (`localStorage`). There's no server, no account and no API keys.

## Live app

https://robinexists.github.io/sous/

On iPhone, open it in Safari, tap **Share**, then **Add to Home Screen**. On Android, open it in Chrome, tap **⋮**, then **Add to Home screen** (or **Install app**).

## Development

Plain HTML/CSS/JS ES modules with no build step. To run it locally:

```bash
python3 -m http.server 8765
```

Then open http://127.0.0.1:8765/. Tests: open http://127.0.0.1:8765/tests/ in a browser, or run `node tests/run.mjs`. GitHub Actions runs the tests on every push to `main`, then deploys to GitHub Pages.

Code: `js/units.js` (numbers, units, metric conversion, formatting), `js/parser.js` (paste → recipe), `js/scale.js` (scaling and shopping list) and `js/app.js` (UI).

## Known limitations

- Browsers can't fetch other websites, so you paste text rather than a link.
- Amounts written inside a sentence, such as "juice of 1 lemon" or amounts in the method, are converted to metric but not scaled.
- Cups of ingredients without a known density (chopped vegetables, herbs) stay in ml.
- US cups and ounces are assumed. Bare "°" temperatures are read as °F unless the recipe uses °C.
- Pages with unusual layouts can confuse the heading detection. You can fix anything with **Edit**.
