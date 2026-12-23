# Sous

A small phone-friendly web app for cooking from recipes found online.

- **Import from a link**: paste a web address and Sous fetches it through the free Jina Reader service (r.jina.ai), photo included. For sites that block it, or that need you to sign in (Bon Appétit), use the **Send to Sous** bookmark. It runs in your own browser, on the page you're viewing, so your login is used and Sous never sees a password. On Android, an installed Sous also appears in the Share menu.
- **Photos**: a small copy of each recipe's photo is saved on the device (IndexedDB), downloaded through the free wsrv.nl image service, so it still shows offline.
- **Paste any recipe**: the whole page from a food blog, or text copied from the Bon Appétit app or site. Sous strips the headnotes, life stories, ads, nav, ratings, nutrition panels and comments, keeping the title, servings, ingredients (with section headings) and numbered steps. If the paste contains schema.org `Recipe` JSON-LD (e.g. page HTML), that is used first.
- **Metric everywhere**: g/kg, ml/l, °C and cm, including temperatures and pan sizes in the method. Cups of common dry goods (flour, sugar, butter, rice, nuts, oats…) become grams, other cups become ml. Spoons stay as tbsp/tsp. Handles fractions (½, 1 1/2), ranges (2–3), sticks of butter, "1 (14-oz.) can" and metric amounts already given in the line.
- **Scale the batch**: type any multiplier or tap ½× 1× 2× 3×. Amounts and servings update as you go.
- **Shopping list**: tap ingredients to add them. Duplicates with matching units are combined. Tick items off, add your own, then copy or share as text.
- **Save, edit and write recipes**: saved recipes keep the original paste and its source, so **See original** always shows where a recipe came from and its original ingredient lines.
- **Metric / Imperial switch**: recipes are stored in metric. The switch shows US cups, oz, lb, °F and inches instead, including in the method and the shopping list.
- **Tags, search and "Made it"**: tag recipes by meal (work lunch, solo dinner, friends dinner, appetiser, treats), by difficulty (easy, hard) and with your own labels. Tick **Made it** once you've cooked a recipe. The Saved tab has a search box (title, source, ingredients, tags) and filter buttons.
- **Week plan**: add saved recipes to any day with **+**, then **Make shopping list** gathers every ingredient so you can untick what you already have.

Your recipes, plan and list stay in your browser (`localStorage` and IndexedDB). There's no Sous server, no account and no API keys. The only outside services are Jina Reader, which fetches a page when you import a link (so it sees that link), and wsrv.nl, which fetches the recipe photo.

## Live app

https://robinexists.github.io/sous/

On iPhone, open it in Safari, tap **Share**, then **Add to Home Screen**. On Android, open it in Chrome, tap **⋮**, then **Add to Home screen** (or **Install app**).

## Recipes from photos

**📷 From photos of a recipe** on the Recipe tab reads one or more cookbook pages in the browser with
[Tesseract.js](https://tesseract.projectnaptha.com/) (free, downloaded on first use), joins them in the order picked,
and cleans the text up like a paste. Straight-on, well-lit photos work best; check amounts afterwards, as fractions
and accents can be misread.

## Accounts, sync and shared recipes (optional)

With accounts switched on, each person signs in with an email and password. Their recipes,
shopping list and week plan are saved to their account and show up on every device where they
sign in. Nobody else can see them. Every recipe someone saves also goes into a shared database, unless they tap **Make private** on it (copies saved from someone else's share stay private).
Everyone signed in can then find it under **Saved → Everyone's**, with the sharer's username.
Only the person who shared a recipe can change it or stop sharing it, and others can save
their own copy. You must sign in to use Sous. If you were signed in before and are offline, Sous opens with what is on the device. With `firebaseConfig` set to null, Sous runs without accounts and keeps everything on the device.

Accounts run on Google Firebase (free Spark plan, no card needed). One-time setup:

1. Go to https://console.firebase.google.com, click **Create a project**, name it (e.g. `sous`) and switch off Google Analytics.
2. **Build → Authentication → Get started → Email/Password**: switch on the first toggle and click **Save**.
3. **Authentication → Settings → Authorized domains → Add domain**: `robinexists.github.io`.
4. **Build → Firestore Database → Create database**: pick a location near you (e.g. `europe-west2`, London) and **Start in production mode**.
5. In Firestore, open the **Rules** tab, replace everything with the contents of [`firestore.rules`](firestore.rules), and click **Publish**.
6. Click the gear icon → **Project settings** → **Your apps** → the web icon `</>`. Name it `Sous` and click **Register app** (no Hosting needed). Copy the `firebaseConfig = { ... }` block into [`js/firebase-config.js`](js/firebase-config.js).

The values in `firebaseConfig` are not secret: they only say which Firebase project to use.
The rules in step 5 decide who can read and write what. Anyone who finds the site can create
an account, but an account can only see its own recipes plus the shared ones.

## Development

Plain HTML/CSS/JS ES modules with no build step. To run it locally:

```bash
python3 -m http.server 8765
```

Then open http://127.0.0.1:8765/. Tests: open http://127.0.0.1:8765/tests/ in a browser, or run `node tests/run.mjs`. GitHub Actions runs the tests on every push to `main`, then deploys to GitHub Pages.

Code: `js/units.js` (numbers, units, metric conversion, formatting), `js/parser.js` (paste → recipe), `js/scale.js` (scaling and shopping list) and `js/app.js` (UI).

## Known limitations

- Link import depends on Jina Reader's free tier. Some publishers block it (e.g. Serious Eats, Simply Recipes), and it can't see subscriber-only pages, so use **Send to Sous** or paste the text for those.
- On iPhone, the home-screen Sous and Sous in Safari keep separate storage, so sign in once in each. After that, your account keeps them in sync.
- Amounts written inside a sentence, such as "juice of 1 lemon" or amounts in the method, are converted to metric but not scaled.
- Cups of ingredients without a known density (chopped vegetables, herbs) stay in ml.
- US cups and ounces are assumed. Bare "°" temperatures are read as °F unless the recipe uses °C.
- Pages with unusual layouts can confuse the heading detection. You can fix anything with **Edit**.
