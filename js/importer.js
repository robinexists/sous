// Link import helpers. Pure functions here; the network calls live in app.js.

// Reader service that fetches a page for us (browsers can't read other sites directly).
export const RELAY = 'https://r.jina.ai/';
// Image service that adds the CORS header and shrinks photos, so we can keep a copy offline.
export const IMAGE_RELAY = (url) => `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=900&h=900&fit=inside&output=jpg&q=72`;

export function findUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s"'<>]+/);
  return m ? m[0].replace(/[),.]+$/, '') : '';
}
// A paste that is basically just a link (maybe with a title line from a share sheet)
export function isLinkOnly(text) {
  const t = String(text || '').trim();
  if (!t || !findUrl(t)) return false;
  const rest = t.replace(/https?:\/\/[^\s"'<>]+/g, '').trim();
  return rest.length < 200 && t.split('\n').filter((l) => l.trim()).length <= 4;
}

// Data passed in the address by the Send to Sous button: #import=<json>
export function decodeImportHash(hash) {
  const m = String(hash || '').match(/^#import=(.*)$/s);
  if (!m) return null;
  try {
    const p = JSON.parse(decodeURIComponent(m[1]));
    return { url: p.u || '', title: p.t || '', image: p.i || '', ld: p.l || '', text: p.x || '', story: p.s || '' };
  } catch { return null; }
}

// What Sous shares between the Safari copy and the home-screen copy on iPhone
export function encodeSousExport(recipe) {
  const { id, ...rest } = recipe;
  return JSON.stringify({ sous: 1, recipe: rest });
}
export function encodeSousBundle(recipes) {
  return JSON.stringify({ sous: 1, recipes: recipes.map(({ id, ...rest }) => rest) });
}
// One recipe or a whole set, as copied from another copy of Sous -> array of recipes (or null)
export function decodeSousAny(text) {
  const t = String(text || '').trim();
  if (!t.startsWith('{"sous":')) return null;
  try {
    const o = JSON.parse(t);
    const list = Array.isArray(o.recipes) ? o.recipes : o.recipe ? [o.recipe] : [];
    const ok = list.filter((r) => r && Array.isArray(r.ingredients));
    return ok.length ? ok : null;
  } catch { return null; }
}
export function decodeSousExport(text) {
  const t = String(text || '').trim();
  if (!t.startsWith('{"sous":')) return null;
  try { const o = JSON.parse(t); return o && o.recipe && Array.isArray(o.recipe.ingredients) ? o.recipe : null; } catch { return null; }
}

// The bookmark ("bookmarklet") that runs on a recipe page in your own browser,
// where you are already signed in, and sends the recipe to Sous.
export function bookmarkletCode(base) {
  const src = `(function(){var S=${JSON.stringify(base)};var R=null;`
    + 'function f(n,d){if(!n||d>8)return null;if(Array.isArray(n)){for(var i=0;i<n.length;i++){var r=f(n[i],d+1);if(r)return r}return null}'
    + "if(typeof n=='object'){var t=[].concat(n['@type']||[]);if(t.indexOf('Recipe')>-1)return n;return f(n['@graph']||n.mainEntity||null,d+1)}return null}"
    + "document.querySelectorAll('script[type=\"application/ld+json\"]').forEach(function(s){if(R)return;try{R=f(JSON.parse(s.textContent),0)}catch(e){}});"
    + "var m=document.querySelector('meta[property=\"og:image\"],meta[name=\"og:image\"],meta[name=\"twitter:image\"]');"
    + "var p={u:location.href,t:document.title,i:m?m.content:''};"
    + "var C=document.querySelector('.wprm-recipe-container,.wprm-recipe,.tasty-recipes,.mv-create-card,.recipe-card,[class*=recipe-card]');"
    + "var Q=[];[].slice.call(document.querySelectorAll('p')).forEach(function(e){if(C&&(C.contains(e)||!(C.compareDocumentPosition(e)&2)))return;"
    + "if(e.closest('footer,nav,aside,form,[class*=comment],[id*=comment]'))return;var t=(e.innerText||'').trim();if(t.length>50)Q.push(t)});"
    + "p.s=Q.join('\\n\\n').slice(0,15000);"
    + 'if(R){delete R.review;delete R.comment;delete R.aggregateRating;p.l=JSON.stringify(R)}'
    + "else{p.x=(window.getSelection&&String(window.getSelection()).length>200?String(window.getSelection()):document.body.innerText).slice(0,40000)}"
    + "location.href=S+'\\x23import='+encodeURIComponent(JSON.stringify(p))})()";
  return `javascript:${src}`;
}
