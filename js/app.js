// Sous: UI wiring. All data lives in this browser's localStorage.
import { parseRecipe, parseIngredient, parseServings, hostOf, cleanLine, isIngredientHeading } from './parser.js';
import { convertText, hasFahrenheitContext, setUnitSystem, unitSystem } from './units.js';
import {
  formatIngredient, formatServings, toShoppingEntry, addToList, formatEntry, listToText,
  ingredientsToText, stepsToText, stepText, recipesToText, TAG_GROUPS, STATUS_TAGS, customLabels, normTag, recipeMatches,
} from './scale.js';
import { RELAY, findUrl, isLinkOnly, decodeImportHash, encodeSousExport, encodeSousBundle, decodeSousAny, bookmarkletCode } from './importer.js';
import { cacheImage, imageSrc, deleteImage, forgetImageUrl } from './images.js';
import { estimateProtein, formatProtein } from './nutrition.js';
import * as sync from './sync.js';
import { extractStory } from './story.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

// ---------------------------------------------------------------- storage
const KEYS = { current: 'sous-current', recipes: 'sous-recipes', list: 'sous-list', plan: 'sous-plan' };
function load(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } }
function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { toast('Could not save: storage is full'); } }

const cur = load(KEYS.current, null);
const state = {
  recipe: cur && cur.recipe || null,
  mult: cur && cur.mult || 1,
  selected: new Set(),
  weekOffset: 0,
  pasteHtml: '',
  editing: false,
  savedScope: 'mine',
  sharedList: null,
};
let recipes = load(KEYS.recipes, []);
let shopList = load(KEYS.list, []);
let plan = load(KEYS.plan, { days: {} });
setUnitSystem(load('sous-units', 'metric'));
function renderUnits() { document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.units === unitSystem())); }
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  setUnitSystem(b.dataset.units); store('sous-units', unitSystem()); renderUnits();
  if (state.tab === 'list') renderList(); else renderRecipe();
}));
renderUnits();

const saveCurrent = () => store(KEYS.current, { recipe: state.recipe, mult: state.mult });
const saveRecipes = () => { store(KEYS.recipes, recipes); sync.changed('recipes'); };
const saveList = () => { store(KEYS.list, shopList); renderBadge(); sync.changed('list'); };
const savePlan = () => { store(KEYS.plan, plan); sync.changed('plan'); };

// ---------------------------------------------------------------- toast & modal
let toastTimer;
function toast(msg) {
  const t = $('toast');
  const host = $('modal').hasAttribute('open') ? $('modal') : document.body;
  if (t.parentNode !== host) host.appendChild(t);
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
function openModal(title, bodyHtml, footButtons = []) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = bodyHtml;
  const foot = $('modalFoot');
  foot.innerHTML = '';
  for (const b of footButtons) {
    const el = document.createElement('button');
    el.textContent = b.label; if (b.primary) el.className = 'primary'; if (b.id) el.id = b.id;
    el.addEventListener('click', b.onClick);
    foot.appendChild(el);
  }
  const m = $('modal');
  if (typeof m.showModal === 'function') { if (!m.open) m.showModal(); }
  else { m.setAttribute('open', ''); m.classList.add('fallback'); } // older iPhones without <dialog>
}
const closeModal = () => { const m = $('modal'); if (typeof m.close === 'function') m.close(); else m.removeAttribute('open'); };
$('modalClose').addEventListener('click', closeModal);
$('modal').addEventListener('click', (e) => { if (e.target === $('modal')) closeModal(); });

// ---------------------------------------------------------------- tabs
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((s) => { s.hidden = s.id !== `tab-${name}`; });
  state.tab = name;
  if (name === 'recipe') renderRecipe();
  if (name === 'plan') renderPlan();
  if (name === 'list') renderList();
  if (name === 'saved') renderSaved();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------------------------------------------------------------- recipe view
function renderRecipe() {
  const r = state.recipe;
  $('pasteView').hidden = !!r || state.editing;
  $('recipeView').hidden = !r || state.editing;
  $('editView').hidden = !state.editing;
  renderSelBar();
  if (!r || state.editing) return;
  $('rTitle').textContent = r.title || 'Untitled recipe';
  const src = r.source || {};
  const bits = [];
  if (src.url) bits.push(`From <a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.name || hostOf(src.url) || 'source')}</a>`);
  else if (src.name) bits.push(`From ${esc(src.name)}`);
  else bits.push(r.original ? 'Pasted recipe' : 'Your recipe');
  if (r.edited && r.original) bits.push('edited');
  if (r.sharedBy) bits.push(`Shared by <span class="by">${esc(r.sharedBy)}</span>`);
  $('rSource').innerHTML = bits.join(' · ');
  $('rServings').textContent = formatServings(r.servings, state.mult);
  $('rServings').hidden = !r.servings;
  renderProtein();
  $('mult').value = String(+state.mult.toFixed(3));
  document.querySelectorAll('.quick button').forEach((b) => b.classList.toggle('on', +b.dataset.mult === state.mult));
  renderServScale(true);

  $('ingredients').innerHTML = r.ingredients.map((it, i) => {
    if (it.type === 'heading') return `<li class="heading">${esc(it.text)}</li>`;
    const f = formatIngredient(it, state.mult);
    const sel = state.selected.has(i);
    return `<li class="item${sel ? ' sel' : ''}" data-i="${i}"><span class="dot">${sel ? '✓' : ''}</span><span>${f.amount ? `<span class="amt">${esc(f.amount)}</span> ` : ''}${esc(f.name)}</span></li>`;
  }).join('') || '<li class="tiny">No ingredients found.</li>';
  $('steps').innerHTML = r.steps.map((s) => (s.type === 'heading' ? `<li class="heading">${esc(s.text)}</li>` : `<li class="step">${esc(stepText(s.text))}</li>`)).join('') || '<li class="tiny">No method found.</li>';
  $('saveBtn').textContent = r.id && recipes.some((x) => x.id === r.id) ? 'Saved ✓' : 'Save recipe';
  $('rTags').innerHTML = (r.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  $('tagsBtn').textContent = (r.tags || []).length ? 'Edit tags' : '+ Add tags';
  $('madeBtn').classList.toggle('on', !!r.made);
  $('madeBtn').setAttribute('aria-pressed', String(!!r.made));
  $('madeBtn').title = r.made && r.madeAt ? `Made ${new Date(r.madeAt).toLocaleDateString()}` : 'Tick when you’ve made this';
  const img = $('rImage');
  const want = r.id || r.image || '';
  img.dataset.want = want;
  img.hidden = true;
  imageSrc(r).then((src) => {
    if (img.dataset.want !== want || !src) return;
    img.onerror = () => { img.hidden = true; };
    img.onload = () => { img.hidden = false; };
    img.src = src;
  });
  $('originalBtn').hidden = !r.original;
  if (r.id && recipes.some((x) => x.id === r.id)) markViewed(r.id);
  const othersCopy = r.sharedFrom && !(r.id && recipes.some((x) => x.id === r.id));
  $('shareBtn').hidden = !sync.syncAvailable() || othersCopy;
  $('shareBtn').textContent = r.hideShared ? 'Share' : 'Make private';
  if (othersCopy) $('saveBtn').textContent = 'Save to my recipes';
}

// When each recipe was last opened on this device (for the planner's list)
const viewed = load('sous-viewed', {});
function markViewed(id) {
  const now = Date.now();
  if (now - (viewed[id] || 0) < 60000) return;
  viewed[id] = now; store('sous-viewed', viewed);
}
const byRecent = (a, b) => (viewed[b.id] || 0) - (viewed[a.id] || 0)
  || String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));

function renderProtein() {
  const r = state.recipe;
  const est = r ? estimateProtein(r, state.mult) : null;
  const txt = formatProtein(est);
  $('rProtein').hidden = !txt;
  $('rProteinText').textContent = txt;
}
$('proteinBtn').addEventListener('click', () => {
  const r = state.recipe; if (!r) return;
  const est = estimateProtein(r, state.mult);
  const rnd = (x) => (x < 10 ? Math.round(x * 2) / 2 : Math.round(x));
  const rows = est.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="n">${rnd(i.protein)} g</td></tr>`).join('');
  openModal('Protein estimate', `<p>${esc(formatProtein(est))}${est.servings ? `, based on ${esc(formatServings(r.servings, state.mult))}` : ''}. Total for this batch: about ${rnd(est.total)} g.</p>
    <p class="tiny">A rough guide, worked out from the ingredient amounts and typical values for each food (raw or dry, as bought). Ingredients with little protein, such as oil, sugar and spices, count as zero.</p>
    ${rows ? `<table class="ptable">${rows}</table>` : ''}
    ${est.notCounted.length ? `<h4>Not counted</h4><p class="tiny">Sous didn't recognise these or couldn't tell how much there is:</p><ul>${est.notCounted.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`,
  [{ label: 'Close', onClick: closeModal }]);
});
function setMult(m) {
  if (!Number.isFinite(m) || m <= 0) return;
  state.mult = Math.min(100, m);
  saveCurrent();
  renderRecipe();
}
$('mult').addEventListener('input', (e) => { const v = parseFloat(String(e.target.value).replace(',', '.')); if (v > 0) { state.mult = v; saveCurrent(); renderRecipeKeepInput(); } });
function renderRecipeKeepInput() {
  const r = state.recipe; if (!r) return;
  $('rServings').textContent = formatServings(r.servings, state.mult);
  renderProtein();
  document.querySelectorAll('.quick button').forEach((b) => b.classList.toggle('on', +b.dataset.mult === state.mult));
  renderServScale(false);
  document.querySelectorAll('#ingredients li.item').forEach((li) => {
    const it = r.ingredients[+li.dataset.i]; const f = formatIngredient(it, state.mult);
    li.lastElementChild.innerHTML = `${f.amount ? `<span class="amt">${esc(f.amount)}</span> ` : ''}${esc(f.name)}`;
  });
}
document.querySelectorAll('.quick button').forEach((b) => b.addEventListener('click', () => setMult(+b.dataset.mult)));

// Size by servings when the recipe says how many it serves; otherwise fall back to Batch ×.
const baseServings = (r) => (r && r.servings && r.servings.qty > 0 ? r.servings.qty : null);
const roundServ = (x) => Math.round(x * 100) / 100;
function servLabels(s) {
  const makes = /^\s*makes\b/i.test(s.pre || '');
  const unit = String(s.post || '').trim();
  if (makes) return { label: 'Makes', unit };
  return { label: 'Servings', unit: /^servings?$/i.test(unit) || !unit ? '' : unit };
}
function renderServScale(setInput) {
  const r = state.recipe;
  const base = baseServings(r);
  $('servScale').hidden = !base;
  $('multScale').hidden = !!base;
  if (!base) return;
  const { label, unit } = servLabels(r.servings);
  $('servLabel').textContent = label;
  $('servUnit').textContent = unit;
  const now = roundServ(base * state.mult);
  if (setInput) $('servInput').value = String(now);
  const changed = Math.abs(state.mult - 1) > 1e-9;
  $('servReset').hidden = !changed;
  $('servReset').textContent = `Original: ${roundServ(base)}`;
}
function setServings(n) {
  const base = baseServings(state.recipe);
  if (!base || !Number.isFinite(n) || n <= 0) return;
  setMult(n / base);
}
function stepServings(dir) {
  const base = baseServings(state.recipe); if (!base) return;
  const now = roundServ(base * state.mult);
  const next = dir > 0 ? Math.floor(now + 1e-9) + 1 : Math.ceil(now - 1e-9) - 1;
  if (next >= 1) setServings(next);
  else if (dir < 0 && now > 0.5) setServings(0.5);
}
$('servMinus').addEventListener('click', () => stepServings(-1));
$('servPlus').addEventListener('click', () => stepServings(1));
$('servReset').addEventListener('click', () => setMult(1));
$('servInput').addEventListener('input', (e) => {
  const base = baseServings(state.recipe);
  const v = parseFloat(String(e.target.value).replace(',', '.'));
  if (base && v > 0) { state.mult = Math.min(100, v / base); saveCurrent(); renderRecipeKeepInput(); }
});

$('ingredients').addEventListener('click', (e) => {
  const li = e.target.closest('li.item'); if (!li) return;
  const i = +li.dataset.i;
  if (state.selected.has(i)) state.selected.delete(i); else state.selected.add(i);
  li.classList.toggle('sel', state.selected.has(i));
  li.querySelector('.dot').textContent = state.selected.has(i) ? '✓' : '';
  renderSelBar();
});
$('selectAll').addEventListener('click', () => {
  const items = state.recipe.ingredients.map((it, i) => (it.type === 'item' ? i : -1)).filter((i) => i >= 0);
  const all = items.every((i) => state.selected.has(i));
  state.selected = new Set(all ? [] : items);
  renderRecipe();
});
function renderSelBar() {
  const n = state.selected.size;
  $('selBar').hidden = !(n && state.recipe && !state.editing && state.tab === 'recipe');
  $('selCount').textContent = `${n} selected`;
  $('selectAll').textContent = state.recipe && state.recipe.ingredients.filter((x) => x.type === 'item').length === n ? 'Select none' : 'Select all';
}
$('selClear').addEventListener('click', () => { state.selected.clear(); renderRecipe(); });
$('addSel').addEventListener('click', () => {
  const r = state.recipe;
  const entries = [...state.selected].sort((a, b) => a - b).map((i) => toShoppingEntry(r.ingredients[i], state.mult, r.title));
  shopList = addToList(shopList, entries); saveList();
  toast(`Added ${entries.length} to your shopping list`);
  state.selected.clear(); renderRecipe();
});

// ---------------------------------------------------------------- paste & clean
function makeOriginal(parsed, rawText, story = '') {
  return {
    title: parsed.title,
    intro: extractStory(rawText, { story, title: parsed.title }),
    servings: formatServings(parsed.servings),
    ingredients: parsed.ingredients.map((it) => (it.type === 'heading' ? `${it.text}:` : it.raw)),
    steps: parsed.steps.map((s) => (s.type === 'heading' ? `${s.text}:` : (s.raw || s.text))),
    source: parsed.source || { url: '', name: '' },
    rawText: String(rawText || '').slice(0, 60000),
    importedAt: new Date().toISOString(),
  };
}
function clean() {
  const text = $('pasteBox').value;
  if (!text.trim() && !state.pasteHtml) { showMsg('Paste a recipe into the box first.'); return; }
  const shared = decodeSousAny(text);
  if (shared) { importBundle(shared); $('pasteBox').value = ''; return; }
  if (isLinkOnly(text) && !state.pasteHtml) { importFromUrl(findUrl(text)); return; }
  const parsed = parseRecipe(text, { html: state.pasteHtml });
  if (parsed.error === 'url') { importFromUrl(findUrl(text)); return; }
  if (parsed.error) { showMsg('Couldn’t find a list of ingredients in that. Try copying the whole page, including the “Ingredients” heading.'); return; }
  showMsg('');
  state.recipe = {
    id: null, title: parsed.title, servings: parsed.servings, ingredients: parsed.ingredients, steps: parsed.steps,
    source: parsed.source || { url: '', name: '' }, original: makeOriginal(parsed, text || state.pasteHtml),
    image: parsed.image || '', tags: [], createdAt: new Date().toISOString(),
  };
  state.mult = 1; state.selected.clear(); state.pasteHtml = '';
  saveCurrent();
  renderRecipe();
  window.scrollTo(0, 0);
}
function showMsg(m) { $('pasteMsg').textContent = m; $('pasteMsg').hidden = !m; }
function failMsg(m) {
  if (!$('pasteView').hidden) showMsg(m);
  else openModal('Couldn’t import that', `<p>${esc(m)}</p>`, [{ label: 'OK', primary: true, onClick: closeModal }]);
}
$('cleanBtn').addEventListener('click', clean);

$('pasteBox').addEventListener('paste', (e) => {
  const html = e.clipboardData && e.clipboardData.getData('text/html');
  state.pasteHtml = html || '';
  const wasEmpty = !$('pasteBox').value.trim();
  if (wasEmpty) setTimeout(clean, 60);
});
async function readClipboard() {
  let text = '', html = '';
  if (navigator.clipboard && navigator.clipboard.read) {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
        if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text();
      }
    } catch { /* fall through */ }
  }
  if (!text && navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText();
  return { text, html };
}
$('clipBtn').addEventListener('click', async () => {
  try {
    let text = '', html = '';
    if (navigator.clipboard && navigator.clipboard.read) {
      try {
        const items = await navigator.clipboard.read();
        for (const it of items) {
          if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
          if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text();
        }
      } catch { /* fall through */ }
    }
    if (!text && navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText();
    if (!text && !html) throw new Error('empty');
    $('pasteBox').value = text; state.pasteHtml = html;
    clean();
  } catch {
    showMsg('Couldn’t read the clipboard. Press and hold in the box and choose Paste instead.');
  }
});
$('newBtn').addEventListener('click', () => {
  state.recipe = null; state.selected.clear(); state.mult = 1; $('pasteBox').value = ''; saveCurrent(); renderRecipe();
});
$('exampleBtn').addEventListener('click', () => { $('pasteBox').value = EXAMPLE; state.pasteHtml = ''; clean(); });

// ---------------------------------------------------------------- save
function upsertRecipe(r) {
  const now = new Date().toISOString();
  if (!r.id) r.id = uid();
  r.updatedAt = now;
  delete r.sharedFrom; // once saved it's your own copy
  const copy = JSON.parse(JSON.stringify({ ...r, mult: state.mult }));
  const i = recipes.findIndex((x) => x.id === r.id);
  if (i >= 0) recipes[i] = copy; else recipes.unshift(copy);
  saveRecipes();
  if (r.image) cacheImage(r.id, r.image).then((ok) => { if (ok && state.recipe && state.recipe.id === r.id) renderRecipe(); });
}
$('saveBtn').addEventListener('click', () => {
  upsertRecipe(state.recipe); saveCurrent(); renderRecipe(); toast('Saved. Find it under Saved, or plan it on the Plan tab');
});

// ---------------------------------------------------------------- editor
function openEditor(r) {
  state.editing = true;
  state.editTarget = r;
  $('editHeading').textContent = r ? 'Edit recipe' : 'New recipe';
  $('eTitle').value = r ? r.title : '';
  $('eServings').value = r ? formatServings(r.servings) : '';
  $('eSource').value = r && r.source ? (r.source.url || r.source.name || '') : '';
  $('eIngredients').value = r ? ingredientsToText(r.ingredients) : '';
  $('eSteps').value = r ? stepsToText(r.steps).replace(/\n\n/g, '\n') : '';
  showTab('recipe');
  $('eTitle').focus();
}
$('editBtn').addEventListener('click', () => openEditor(state.recipe));
$('scratchBtn').addEventListener('click', () => openEditor(null));
$('eCancel').addEventListener('click', () => { state.editing = false; renderRecipe(); });
$('eSave').addEventListener('click', () => {
  const title = $('eTitle').value.trim() || 'Untitled recipe';
  const ingText = $('eIngredients').value;
  const stepText = $('eSteps').value;
  const ctx = { assumeF: hasFahrenheitContext(`${ingText}\n${stepText}`) };
  const ingredients = ingText.split('\n').map(cleanLine).filter(Boolean).map((l) => (
    isIngredientHeading(l) ? { type: 'heading', text: l.replace(/:$/, '').trim() } : parseIngredient(l, ctx)));
  const steps = stepText.split('\n').map(cleanLine).filter(Boolean).map((l) => (
    /:$/.test(l) && l.length <= 50 ? { type: 'heading', text: l.replace(/:$/, '').trim() } : { type: 'step', text: convertText(l, ctx) }));
  const sv = $('eServings').value.trim();
  const servings = sv ? (parseServings(sv, ctx) || parseServings(`Makes ${sv}`, ctx) || { pre: sv, qty: null, qtyMax: null, post: '' }) : null;
  const srcText = $('eSource').value.trim();
  const source = /^https?:\/\//i.test(srcText) ? { url: srcText, name: hostOf(srcText) } : { url: '', name: srcText };
  const base = state.editTarget;
  const r = {
    ...(base || { id: null, original: null, createdAt: new Date().toISOString() }),
    title, servings, ingredients, steps, source,
    edited: !!base,
  };
  state.recipe = r;
  state.editing = false;
  if (!base) state.mult = 1;
  state.selected.clear();
  upsertRecipe(r);
  saveCurrent();
  renderRecipe();
  toast(base ? 'Changes saved' : 'Recipe saved');
});

// ---------------------------------------------------------------- see original
$('originalBtn').addEventListener('click', () => {
  const o = state.recipe && state.recipe.original;
  if (!o) return;
  const src = o.source || {};
  const when = o.importedAt ? new Date(o.importedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  // Older imports didn't store the story: work it out from what was kept
  const intro = o.intro || extractStory(o.rawText, { title: o.title });
  const srcHtml = src.url ? `<a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.url)}</a>` : esc(src.name || 'Pasted text (no link found)');
  openModal('Original recipe', `<div class="orig">
    <p class="tiny"><b>Source:</b> ${srcHtml}${when ? `<br><b>Imported:</b> ${esc(when)}` : ''}</p>
    <h4>${esc(o.title || 'Untitled')}</h4>${o.servings ? `<p class="tiny">${esc(o.servings)}</p>` : ''}
    ${intro.length ? `<h4>Introduction</h4><div class="story">${intro.map((p) => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
    <h4>Original ingredients</h4><ul>${o.ingredients.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <h4>Original method</h4><ol>${o.steps.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
    <details><summary>Everything you pasted</summary><pre>${esc(o.rawText)}</pre></details></div>`,
  [{ label: 'Close', onClick: closeModal }]);
});

// ---------------------------------------------------------------- shopping list
function renderBadge() {
  const n = shopList.filter((x) => !x.checked).length;
  $('listCount').textContent = n; $('listCount').hidden = !n;
}
function renderList() {
  $('shopList').innerHTML = shopList.map((e) => `<li class="${e.checked ? 'done' : ''}" data-id="${esc(e.id)}">
    <label><input type="checkbox" ${e.checked ? 'checked' : ''}><span class="txt">${esc(formatEntry(e))}${e.sources && e.sources.length ? `<span class="from">${esc(e.sources.join(', '))}</span>` : ''}</span></label>
    <button class="del" aria-label="Remove">✕</button></li>`).join('');
  $('shopEmpty').hidden = shopList.length > 0;
  renderBadge();
}
$('shopList').addEventListener('change', (e) => {
  const li = e.target.closest('li'); const it = shopList.find((x) => x.id === li.dataset.id);
  if (it) { it.checked = e.target.checked; saveList(); li.classList.toggle('done', it.checked); }
});
$('shopList').addEventListener('click', (e) => {
  if (!e.target.classList.contains('del')) return;
  const id = e.target.closest('li').dataset.id;
  shopList = shopList.filter((x) => x.id !== id); saveList(); renderList();
});
$('addItemForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('addItemInput').value.trim(); if (!v) return;
  shopList = addToList(shopList, [toShoppingEntry(parseIngredient(v), 1)]);
  $('addItemInput').value = ''; saveList(); renderList();
});
function copyFallback(text) {
  // Old-style copy. On iPhone the text box has to be editable, on screen and outside anything blocked by an open dialog.
  const host = $('modal').hasAttribute('open') ? $('modal') : document.body;
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;';
  host.appendChild(ta);
  ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ }
  ta.remove(); return ok;
}
async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  }
  return copyFallback(text);
}
const listText = () => listToText(shopList.filter((x) => !x.checked).length ? shopList.filter((x) => !x.checked) : shopList);
$('copyList').addEventListener('click', async () => { if (!shopList.length) return; toast((await copyText(listText())) ? 'Copied' : 'Couldn’t copy'); });
$('shareList').addEventListener('click', async () => {
  if (!shopList.length) return;
  const text = listText();
  if (navigator.share) { try { await navigator.share({ title: 'Shopping list', text }); return; } catch (err) { if (err && err.name === 'AbortError') return; } }
  toast((await copyText(text)) ? 'Copied: paste it anywhere' : 'Couldn’t share');
});
$('clearTicked').addEventListener('click', () => { shopList = shopList.filter((x) => !x.checked); saveList(); renderList(); });
$('clearList').addEventListener('click', () => {
  if (!shopList.length || !confirm('Remove everything from the shopping list?')) return;
  shopList = []; saveList(); renderList();
});

// ---------------------------------------------------------------- saved
state.savedQuery = '';
state.savedTags = new Set();
function renderSaved() {
  const scopeOn = sync.syncAvailable();
  $('savedScope').hidden = !scopeOn;
  document.querySelectorAll('#savedScope button').forEach((b) => b.classList.toggle('on', b.dataset.scope === state.savedScope));
  $('sharedMsg').hidden = true;
  if (scopeOn && state.savedScope === 'everyone') { renderEveryone(); return; }
  $('savedSearch').placeholder = 'Search saved recipes';
  $('copyAllBtn').parentElement.hidden = false;
  // filter chips
  const groups = [{ label: 'Status', tags: STATUS_TAGS }, ...TAG_GROUPS.map((g) => ({ label: g.label, tags: g.tags })), { label: 'Labels', tags: customLabels(recipes) }].filter((g) => g.tags.length);
  $('savedFilters').innerHTML = groups.map((g) => `<div class="filter-group"><span class="fg-label">${esc(g.label)}</span>${g.tags.map((t) => `<button class="chip${state.savedTags.has(t) ? ' on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>`).join('');
  $('savedFilters').hidden = !recipes.length;
  $('savedSearch').hidden = !recipes.length;
  const sorted = [...recipes].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .filter((r) => recipeMatches(r, state.savedQuery, [...state.savedTags]));
  $('savedList').innerHTML = sorted.map((r) => {
    const from = r.source && (r.source.name || hostOf(r.source.url)) || (r.original ? 'pasted' : 'your recipe');
    const tags = (r.tags || []).map((t) => `<span class="tag small">${esc(t)}</span>`).join('');
    return `<li data-id="${esc(r.id)}"><img class="thumb" alt="" hidden data-id="${esc(r.id)}"><button class="open">${esc(r.title || 'Untitled')}<span class="meta">${r.made ? '<span class="made-badge">✓ Made</span> · ' : ''}${sync.syncAvailable() && r.hideShared ? 'Private · ' : ''}${esc(from)}${r.edited ? ' · edited' : ''}</span>${tags ? `<span class="tags">${tags}</span>` : ''}</button>
      <button class="del link" aria-label="Delete">Delete</button></li>`;
  }).join('');
  $('savedEmpty').hidden = recipes.length > 0;
  $('savedNone').hidden = !recipes.length || sorted.length > 0;
  for (const img of document.querySelectorAll('#savedList img.thumb')) {
    const r = recipes.find((x) => x.id === img.dataset.id);
    imageSrc(r).then((src) => { if (!src) return; img.onload = () => { img.hidden = false; }; img.src = src; });
  }
}
// Everyone's shared recipes
async function renderEveryone() {
  $('copyAllBtn').parentElement.hidden = true;
  $('savedEmpty').hidden = true; $('savedNone').hidden = true;
  $('savedSearch').placeholder = 'Search everyone’s recipes';
  const say = (html) => { $('sharedMsg').hidden = !html; $('sharedMsg').innerHTML = html || ''; };
  const me = sync.currentUser();
  if (!me) {
    $('savedSearch').hidden = true; $('savedFilters').hidden = true; $('savedList').innerHTML = '';
    say('Sign in to see the recipes everyone has shared. <button class="link" id="sharedSignIn">Sign in</button>');
    $('sharedSignIn').addEventListener('click', openAccount);
    return;
  }
  $('savedSearch').hidden = false;
  if (!state.sharedList) {
    $('savedList').innerHTML = '<li class="tiny">Loading shared recipes…</li>';
    try { state.sharedList = await sync.listShared(); } catch (e) {
      $('savedList').innerHTML = ''; say(`Couldn’t load shared recipes. ${esc(sync.authMessage(e))}`); return;
    }
    if (state.savedScope !== 'everyone' || state.tab !== 'saved') return;
  }
  const all = state.sharedList;
  const groups = [...TAG_GROUPS.map((g) => ({ label: g.label, tags: g.tags })), { label: 'Labels', tags: customLabels(all) }].filter((g) => g.tags.length);
  $('savedFilters').innerHTML = groups.map((g) => `<div class="filter-group"><span class="fg-label">${esc(g.label)}</span>${g.tags.map((t) => `<button class="chip${state.savedTags.has(t) ? ' on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>`).join('');
  $('savedFilters').hidden = !all.length;
  const tags = [...state.savedTags].filter((t) => !STATUS_TAGS.includes(t));
  const q = state.savedQuery.trim().toLowerCase();
  const list = all.filter((r) => recipeMatches(r, '', tags) && (!q || recipeMatches(r, q, []) || String(r.sharedBy || '').toLowerCase().includes(q)));
  $('savedList').innerHTML = list.map((r) => {
    const mine = r.sharedByUid === me.uid;
    const from = r.source && (r.source.name || hostOf(r.source.url));
    const t = (r.tags || []).map((x) => `<span class="tag small">${esc(x)}</span>`).join('');
    return `<li data-key="${esc(r.sharedKey)}"><img class="thumb" alt="" hidden><button class="open">${esc(r.title || 'Untitled')}<span class="meta">by <span class="by">${mine ? 'you' : esc(r.sharedBy)}</span>${from ? ` · ${esc(from)}` : ''}</span>${t ? `<span class="tags">${t}</span>` : ''}</button></li>`;
  }).join('');
  if (!all.length) say('Nobody has shared a recipe yet. Recipes people save appear here automatically.');
  else if (!list.length) say('No shared recipes match.');
  document.querySelectorAll('#savedList li[data-key]').forEach((li) => {
    const r = all.find((x) => x.sharedKey === li.dataset.key); const img = li.querySelector('img');
    if (r && r.image) { img.onload = () => { img.hidden = false; }; img.src = r.image; }
  });
}
function openShared(key) {
  const r = (state.sharedList || []).find((x) => x.sharedKey === key); if (!r) return;
  const me = sync.currentUser();
  if (me && r.sharedByUid === me.uid && recipes.some((x) => x.id === r.recipeId || x.id === r.id)) { openSaved(r.id); return; }
  const copy = JSON.parse(JSON.stringify(r));
  delete copy.sharedKey; delete copy.sharedByUid; delete copy.sharedAt;
  copy.sharedFrom = key; copy.id = null; copy.made = false;
  copy.hideShared = true; // saving someone else's recipe doesn't share it again under your name
  state.recipe = copy; state.mult = 1; state.selected.clear(); state.editing = false;
  saveCurrent(); showTab('recipe');
}
document.querySelectorAll('#savedScope button').forEach((b) => b.addEventListener('click', () => {
  state.savedScope = b.dataset.scope;
  if (b.dataset.scope === 'everyone') state.sharedList = null; // fresh list each time
  renderSaved();
}));

// Share button on a recipe
async function chooseUsername() {
  return new Promise((resolve) => {
    openModal('Choose a username', `<p class="tiny">Your username is shown on recipes you share, so friends know whose they are. You can’t change it later.</p>
      <form id="unForm"><label class="field">Username<input id="unInput" autocapitalize="off" autocomplete="nickname" maxlength="20" required></label>
      <p id="unMsg" class="msg" hidden></p><div class="actions"><button type="submit" class="primary">Save username</button></div></form>`, []);
    let done = false;
    $('modal').addEventListener('close', () => { if (!done) resolve(null); }, { once: true });
    $('unForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { const p = await sync.setUsername($('unInput').value.trim()); done = true; closeModal(); resolve(p); }
      catch (err) { $('unMsg').hidden = false; $('unMsg').textContent = sync.authMessage(err); }
    });
  });
}
$('shareBtn').addEventListener('click', async () => {
  const r = state.recipe; if (!r) return;
  if (!sync.currentUser()) { toast('Sign in first'); return; }
  if (!r.hideShared) {
    r.hideShared = true;
    upsertRecipe(r); saveCurrent(); renderRecipe(); state.sharedList = null;
    toast('Made private. Only you can see it now');
    return;
  }
  let p; try { p = await sync.getProfile(); } catch (e) { toast(sync.authMessage(e)); return; }
  if (!p.username) { p = await chooseUsername(); if (!p) return; }
  r.hideShared = false;
  upsertRecipe(r); saveCurrent(); renderRecipe(); state.sharedList = null;
  toast(`Shared as ${p.username}. Anyone signed in to Sous can find it`);
});
$('savedSearch').addEventListener('input', (e) => { state.savedQuery = e.target.value; renderSaved(); });
$('savedFilters').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  const t = b.dataset.tag;
  if (state.savedTags.has(t)) state.savedTags.delete(t); else state.savedTags.add(t);
  renderSaved();
});
function openSaved(id) {
  const r = recipes.find((x) => x.id === id); if (!r) return;
  state.recipe = JSON.parse(JSON.stringify(r)); state.mult = r.mult || 1; state.selected.clear(); state.editing = false;
  saveCurrent(); showTab('recipe');
}
$('savedList').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  if (li.dataset.key) { if (e.target.closest('.open')) openShared(li.dataset.key); return; }
  if (e.target.closest('.open')) openSaved(li.dataset.id);
  if (e.target.classList.contains('del')) {
    const r = recipes.find((x) => x.id === li.dataset.id);
    if (!confirm(`Delete “${r ? r.title : 'this recipe'}”? It will also be removed from your week plan.`)) return;
    state.sharedList = null;
    recipes = recipes.filter((x) => x.id !== li.dataset.id); saveRecipes();
    deleteImage(li.dataset.id); forgetImageUrl(li.dataset.id);
    for (const k of Object.keys(plan.days)) plan.days[k] = plan.days[k].filter((s) => s.recipeId !== li.dataset.id);
    savePlan(); renderSaved();
  }
});

// ---------------------------------------------------------------- week planner
const DAY = 86400000;
function isoDate(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function weekDays(offset) {
  const now = new Date(); now.setHours(12, 0, 0, 0);
  const monday = new Date(now.getTime() - ((now.getDay() + 6) % 7) * DAY + offset * 7 * DAY);
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * DAY));
}
function renderPlan() {
  const days = weekDays(state.weekOffset);
  const fmt = (d, o) => d.toLocaleDateString(undefined, o);
  $('weekLabel').textContent = state.weekOffset === 0 ? 'This week' : state.weekOffset === 1 ? 'Next week' : state.weekOffset === -1 ? 'Last week'
    : `${fmt(days[0], { day: 'numeric', month: 'short' })} – ${fmt(days[6], { day: 'numeric', month: 'short' })}`;
  const today = isoDate(new Date());
  $('week').innerHTML = days.map((d) => {
    const key = isoDate(d);
    const slots = (plan.days[key] || []).map((s) => {
      const r = recipes.find((x) => x.id === s.recipeId);
      if (!r) return '';
      return `<div class="slot" data-day="${key}" data-slot="${esc(s.id)}"><button class="open">${esc(r.title)}</button>
        ${slotChip(r, s)}<button class="x" aria-label="Remove">✕</button></div>`;
    }).join('');
    return `<div class="day${key === today ? ' today' : ''}"><div class="day-head"><b>${esc(fmt(d, { weekday: 'long' }))}<span>${esc(fmt(d, { day: 'numeric', month: 'short' }))}</span></b>
      <button class="plus" data-day="${key}" aria-label="Add a recipe to ${esc(fmt(d, { weekday: 'long' }))}">+</button></div>${slots}</div>`;
  }).join('');
}
$('prevWeek').addEventListener('click', () => { state.weekOffset--; renderPlan(); });
$('nextWeek').addEventListener('click', () => { state.weekOffset++; renderPlan(); });
function slotChip(r, s) {
  const base = baseServings(r);
  if (base) {
    const n = roundServ(base * (+s.mult || 1));
    const { label, unit } = servLabels(r.servings);
    const word = label === 'Makes' ? (unit || 'made') : (n === 1 ? 'serving' : 'servings');
    return `<button class="chip" title="Change servings">${esc(`${n} ${word}`)}</button>`;
  }
  return `<button class="chip" title="Batch size">×${esc(+(+s.mult || 1).toFixed(2))}</button>`;
}
$('week').addEventListener('click', (e) => {
  const plus = e.target.closest('.plus');
  if (plus) { pickRecipe(plus.dataset.day); return; }
  const slotEl = e.target.closest('.slot'); if (!slotEl) return;
  const day = slotEl.dataset.day; const list = plan.days[day] || [];
  const slot = list.find((s) => s.id === slotEl.dataset.slot); if (!slot) return;
  if (e.target.closest('.x')) { plan.days[day] = list.filter((s) => s !== slot); savePlan(); renderPlan(); return; }
  if (e.target.closest('.chip')) {
    const r = recipes.find((x) => x.id === slot.recipeId);
    const base = baseServings(r);
    if (base) {
      const v = parseFloat(String(prompt(`How many ${servLabels(r.servings).label === 'Makes' ? (servLabels(r.servings).unit || 'portions') : 'servings'} for this meal? (the recipe makes ${roundServ(base)})`, roundServ(base * (slot.mult || 1))) || '').replace(',', '.'));
      if (v > 0) { slot.mult = v / base; savePlan(); renderPlan(); }
    } else {
      const v = parseFloat(String(prompt('Batch size for this meal (e.g. 0.5, 1, 2):', slot.mult || 1) || '').replace(',', '.'));
      if (v > 0) { slot.mult = v; savePlan(); renderPlan(); }
    }
    return;
  }
  if (e.target.closest('.open')) {
    const r = recipes.find((x) => x.id === slot.recipeId); if (!r) return;
    state.recipe = JSON.parse(JSON.stringify(r)); state.mult = slot.mult || 1; state.selected.clear(); state.editing = false;
    saveCurrent(); showTab('recipe');
  }
});
function pickRecipe(day) {
  const label = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
  if (!recipes.length) {
    openModal(`Add to ${label}`, '<p>You haven’t saved any recipes yet. Clean up or write a recipe, tap <b>Save recipe</b>, and it will show up here.</p>',
      [{ label: 'Go to Recipe', primary: true, onClick: () => { closeModal(); showTab('recipe'); } }]);
    return;
  }
  const sorted = [...recipes].sort(byRecent);
  openModal(`Add to ${label}`, `<input id="pickSearch" type="search" placeholder="Search your recipes" autocapitalize="off">
    <p class="tiny" id="pickHint">Most recently viewed first</p>
    <ul class="pick" id="pickList">${sorted.map((r) => `<li data-id="${esc(r.id)}"><button>${esc(r.title || 'Untitled')}</button></li>`).join('')}</ul>
    <p class="tiny" id="pickNone" hidden>No recipes match.</p>`,
  [{ label: 'Cancel', onClick: closeModal }]);
  $('pickSearch').addEventListener('input', () => {
    const q = $('pickSearch').value.trim();
    let shown = 0;
    document.querySelectorAll('#pickList li').forEach((li) => {
      const r = recipes.find((x) => x.id === li.dataset.id);
      li.hidden = !!q && !recipeMatches(r, q, []);
      if (!li.hidden) shown++;
    });
    $('pickNone').hidden = shown > 0;
    $('pickHint').hidden = !!q;
  });
  $('pickList').addEventListener('click', (e) => {
    const li = e.target.closest('li'); if (!li) return;
    const r = recipes.find((x) => x.id === li.dataset.id);
    (plan.days[day] = plan.days[day] || []).push({ id: uid(), recipeId: r.id, mult: r.mult || 1 });
    savePlan(); closeModal(); renderPlan(); toast(`Added ${r.title}`);
  });
}
// "Add to planner" on a recipe: pick a day in the next two weeks
$('planBtn').addEventListener('click', () => {
  const r = state.recipe; if (!r) return;
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const days = Array.from({ length: 14 }, (_, i) => new Date(today.getTime() + i * DAY));
  const fmtDay = (d, i) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }));
  openModal(`Add “${r.title || 'this recipe'}” to…`, `<div class="day-pick">${days.map((d, i) => {
    const n = (plan.days[isoDate(d)] || []).length;
    return `<button data-day="${isoDate(d)}">${esc(fmtDay(d, i))}${n ? `<span class="tiny"> · ${n} planned</span>` : ''}</button>`;
  }).join('')}</div>`, [{ label: 'Cancel', onClick: closeModal }]);
  $('modalBody').querySelector('.day-pick').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-day]'); if (!b) return;
    const wasSaved = r.id && recipes.some((x) => x.id === r.id);
    if (!wasSaved) upsertRecipe(r); // the planner holds saved recipes
    (plan.days[b.dataset.day] = plan.days[b.dataset.day] || []).push({ id: uid(), recipeId: r.id, mult: state.mult || 1 });
    savePlan(); saveCurrent(); closeModal(); renderRecipe();
    toast(`${wasSaved ? 'Added' : 'Saved and added'} to ${b.firstChild.textContent}`);
  });
});
$('makeList').addEventListener('click', () => {
  const days = weekDays(state.weekOffset).map(isoDate);
  let combined = [];
  let meals = 0;
  for (const d of days) {
    for (const s of plan.days[d] || []) {
      const r = recipes.find((x) => x.id === s.recipeId); if (!r) continue;
      meals++;
      const entries = r.ingredients.filter((it) => it.type === 'item').map((it) => toShoppingEntry(it, s.mult || 1, r.title));
      combined = addToList(combined, entries);
    }
  }
  if (!meals) { toast('Add some recipes to this week first'); return; }
  openModal('Make shopping list', `<p class="tiny">Everything from ${meals} planned meal${meals > 1 ? 's' : ''}. Untick anything you already have.</p>
    <div class="row"><button id="tickAll" class="link">Tick all</button><button id="untickAll" class="link">Untick all</button></div>
    <ul class="pick" id="mkList">${combined.map((e, i) => `<li><label><input type="checkbox" data-i="${i}" checked><span>${esc(formatEntry(e))}<span class="tiny" style="display:block">${esc(e.sources.join(', '))}</span></span></label></li>`).join('')}</ul>`,
  [{ label: 'Add to shopping list', primary: true, id: 'mkAdd', onClick: () => {
    const picked = [...document.querySelectorAll('#mkList input:checked')].map((c) => combined[+c.dataset.i]);
    if (!picked.length) { closeModal(); return; }
    shopList = addToList(shopList, picked.map((e) => ({ ...e, id: undefined }))); saveList();
    closeModal(); toast(`Added ${picked.length} item${picked.length > 1 ? 's' : ''} to your shopping list`);
  } }, { label: 'Cancel', onClick: closeModal }]);
  const update = () => {
    const n = document.querySelectorAll('#mkList input:checked').length;
    $('mkAdd').textContent = `Add ${n} to shopping list`;
  };
  update();
  $('mkList').addEventListener('change', update);
  $('tickAll').addEventListener('click', () => { document.querySelectorAll('#mkList input').forEach((c) => { c.checked = true; }); update(); });
  $('untickAll').addEventListener('click', () => { document.querySelectorAll('#mkList input').forEach((c) => { c.checked = false; }); update(); });
});

// ---------------------------------------------------------------- made it
$('madeBtn').addEventListener('click', () => {
  const r = state.recipe; if (!r) return;
  r.made = !r.made;
  r.madeAt = r.made ? new Date().toISOString() : null;
  upsertRecipe(r); saveCurrent(); renderRecipe();
  toast(r.made ? 'Marked as made, and saved' : 'Unmarked');
});

// ---------------------------------------------------------------- tags
$('tagsBtn').addEventListener('click', () => {
  const r = state.recipe; if (!r) return;
  const chosen = new Set(r.tags || []);
  const draw = () => {
    const labels = [...new Set([...customLabels(recipes), ...[...chosen].filter((t) => !TAG_GROUPS.some((g) => g.tags.includes(t)))])].sort();
    const groups = [...TAG_GROUPS, { key: 'labels', label: 'Your labels', tags: labels, multi: true }];
    $('modalBody').innerHTML = groups.map((g) => `<h4>${esc(g.label)}${g.multi ? '' : ' <span class="tiny">(pick one)</span>'}</h4>
      <div class="chips">${g.tags.map((t) => `<button class="chip${chosen.has(t) ? ' on' : ''}" data-tag="${esc(t)}" data-group="${g.key}">${esc(t)}</button>`).join('') || '<span class="tiny">None yet</span>'}</div>`).join('')
      + '<form id="newTagForm" class="add-item" style="margin-top:12px"><input id="newTag" type="text" placeholder="New label, e.g. vegetarian" maxlength="30"><button type="submit">Add</button></form>';
    $('newTagForm').addEventListener('submit', (e) => { e.preventDefault(); const t = normTag($('newTag').value); if (t) { chosen.add(t); draw(); } });
  };
  openModal('Tags', '', [{ label: 'Save tags', primary: true, onClick: () => {
    r.tags = [...chosen];
    upsertRecipe(r); saveCurrent(); closeModal(); renderRecipe(); toast('Tags saved');
  } }, { label: 'Cancel', onClick: closeModal }]);
  draw();
  $('modalBody').onclick = (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    const t = b.dataset.tag;
    const g = TAG_GROUPS.find((x) => x.key === b.dataset.group);
    if (chosen.has(t)) chosen.delete(t);
    else { if (g && !g.multi) g.tags.forEach((x) => chosen.delete(x)); chosen.add(t); }
    draw();
  };
});

// ---------------------------------------------------------------- link import

function loadImported(recipe, save) {
  state.recipe = recipe; state.mult = 1; state.selected.clear(); state.editing = false;
  if (save) upsertRecipe(state.recipe);
  saveCurrent(); showTab('recipe');
}
function recipeFromParsed(parsed, rawText, url, imageHint, story = '') {
  const source = parsed.source && parsed.source.url ? parsed.source : { url, name: hostOf(url) };
  if (url && !source.url) { source.url = url; source.name = hostOf(url); }
  return {
    id: null, title: parsed.title, servings: parsed.servings, ingredients: parsed.ingredients, steps: parsed.steps,
    source, image: parsed.image || imageHint || '', tags: [],
    original: { ...makeOriginal(parsed, rawText, story), source }, createdAt: new Date().toISOString(),
  };
}
async function importFromUrl(url) {
  if (!/^https?:\/\//i.test(url)) { showMsg('That doesn’t look like a web address.'); return; }
  if (state.recipe && (!state.recipe.id || !recipes.some((x) => x.id === state.recipe.id))) {
    // keep an unsaved recipe on screen; otherwise go back to the import screen
  } else { state.recipe = null; state.editing = false; saveCurrent(); }
  showTab('recipe');
  if (!$('pasteView').hidden) showMsg('Fetching the recipe… (this can take up to 30 seconds)'); else toast('Fetching the recipe…');
  $('linkInput').value = url;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 45000);
  try {
    const res = await fetch(RELAY + url, { headers: { 'X-Return-Format': 'html' }, signal: ctl.signal });
    const html = await res.text();
    if (!res.ok || html.length < 200) throw new Error(`status ${res.status}`);
    const parsed = parseRecipe(html);
    if (parsed.error || !parsed.ingredients.length) throw new Error('no recipe');
    showMsg(''); $('linkInput').value = '';
    const r = recipeFromParsed(parsed, html.length > 60000 ? parsed.title + '\n' + url : html, url);
    if (html.length > 60000) r.original.intro = extractStory(html, { title: parsed.title }); // keep the story even when the page is too big to keep whole
    loadImported(r, true);
    toast('Imported and saved');
  } catch (err) {
    showMsg(''); failMsg('Couldn’t read that page through the link reader. Some sites block it, and recipes that need you to sign in won’t come through. Open the page in your browser and tap your “Send to Sous” button, or copy the page text and paste it below.');
  } finally { clearTimeout(timer); }
}
$('linkForm').addEventListener('submit', (e) => { e.preventDefault(); const u = findUrl($('linkInput').value) || $('linkInput').value.trim(); if (u) importFromUrl(u); });

function handleIncoming() {
  // From the Send to Sous button: #import=...
  const p = decodeImportHash(location.hash);
  if (p) {
    history.replaceState(null, '', location.pathname);
    const html = p.ld ? `<script type="application/ld+json">${p.ld}</script>` : '';
    const parsed = parseRecipe(p.text || '', { html });
    if (parsed.error || !parsed.ingredients.length) {
      showTab('recipe');
      failMsg('That page didn’t include a recipe Sous could read. Try selecting the recipe text, then tapping the button again, or copy and paste it.');
      return true;
    }
    const recipe = recipeFromParsed(parsed, p.ld || p.text, p.url, p.image, p.story);
    loadImported(recipe, true);
    toast(sync.currentUser() ? 'Recipe added and saved to your account' : 'Recipe added and saved');
    return true;
  }
  // Android share sheet (installed app): ?url=...&text=...
  const q = new URLSearchParams(location.search);
  const shared = q.get('url') || findUrl(q.get('text') || '') || findUrl(q.get('title') || '');
  if (shared) { history.replaceState(null, '', location.pathname); importFromUrl(shared); return true; }
  if (q.get('text')) { history.replaceState(null, '', location.pathname); $('pasteBox').value = q.get('text'); clean(); return true; }
  return false;
}
// Add recipes copied from another copy of Sous; same recipe again replaces the old one
function importBundle(list) {
  const keyOf = (r) => `${(r.title || '').toLowerCase()}|${r.source && r.source.url || ''}|${r.createdAt || ''}`;
  let added = 0, updated = 0, last = null;
  for (const raw of list) {
    const r = JSON.parse(JSON.stringify(raw));
    const existing = recipes.find((x) => keyOf(x) === keyOf(r));
    r.id = existing ? existing.id : null;
    if (existing) { forgetImageUrl(existing.id); updated++; } else added++;
    upsertRecipe(r);
    last = r;
  }
  if (list.length === 1) { state.recipe = JSON.parse(JSON.stringify(last)); state.mult = last.mult || 1; state.selected.clear(); saveCurrent(); showTab('recipe'); }
  else showTab('saved');
  toast(list.length === 1 ? (updated ? 'Recipe updated' : 'Recipe added') : `Added ${added}, updated ${updated} recipes`);
}
// A readable .txt of every recipe (share sheet on phones, a download on computers)
$('copyAllBtn').addEventListener('click', async () => {
  if (!recipes.length) { toast('No saved recipes yet'); return; }
  const sorted = [...recipes].sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
  const name = `sous-recipes-${new Date().toISOString().slice(0, 10)}.txt`;
  const file = new File([recipesToText(sorted)], name, { type: 'text/plain' });
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Sous recipes' }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(`Saved ${recipes.length} recipe${recipes.length > 1 ? 's' : ''} as ${name}`);
});
// An exact copy (tags, Made it, originals) that Paste backup can restore
$('backupBtn').addEventListener('click', async () => {
  if (!recipes.length) { toast('No saved recipes yet'); return; }
  const ok = await copyText(encodeSousBundle(recipes));
  toast(ok ? `Copied a backup of ${recipes.length} recipe${recipes.length > 1 ? 's' : ''}. Keep it somewhere safe, e.g. in Notes` : 'Couldn’t copy');
});
$('pasteRecipesBtn').addEventListener('click', async () => {
  try {
    const { text } = await readClipboard();
    const list = decodeSousAny(text);
    if (!list) { toast('No Sous backup on the clipboard. Tap Copy exact backup first'); return; }
    importBundle(list);
  } catch { toast('Couldn’t read the clipboard'); }
});

$('sendSetupBtn').addEventListener('click', () => {
  const code = bookmarkletCode(location.origin + location.pathname.replace(/index\.html$/, ''));
  openModal('“Send to Sous” button', `<div class="orig">
    <p>This is a bookmark that sends the recipe page you're looking at straight to Sous. It runs in your own browser, so it works on sites you're signed in to (like Bon Appétit), and it brings the photo too. Sous never sees your password.</p>
    <h4>iPhone or iPad (Safari)</h4>
    <ol><li>Tap <b>Copy button code</b> below.</li>
    <li>Bookmark any page: tap <b>Share</b> → <b>Add Bookmark</b>, name it <b>Send to Sous</b>, and save.</li>
    <li>Open your bookmarks (the book icon), tap <b>Edit</b>, tap <b>Send to Sous</b>, clear the address and paste the code. Tap <b>Done</b>.</li>
    <li>On a recipe page, open your bookmarks and tap <b>Send to Sous</b>.</li></ol>
    <h4>iPhone (Chrome)</h4>
    <ol><li>Tap <b>Copy button code</b> below.</li>
    <li>On any page, tap <b>⋯</b> → <b>Add to Bookmarks</b>.</li>
    <li>Tap <b>⋯</b> → <b>Bookmarks</b>, press and hold the new bookmark, choose <b>Edit Bookmark</b>. Name it <b>Send to Sous</b>, replace the URL with the code, and tap <b>Done</b>.</li>
    <li>On a recipe page, tap the address bar, type <b>Send to Sous</b> and tap the bookmark in the suggestions.</li></ol>
    <h4>Android (Chrome)</h4>
    <ol><li>Tap <b>Copy button code</b>, then bookmark any page (⋮ → ☆).</li>
    <li>Edit the bookmark: name it <b>Send to Sous</b> and paste the code as its address.</li>
    <li>On a recipe page, tap the address bar, type <b>Send to Sous</b> and tap the bookmark when it appears.</li></ol>
    <p class="tiny">On Android you can also install Sous (⋮ → Add to Home screen), then use <b>Share → Sous</b> from other apps to import a link.</p>
    <h4>Computer</h4>
    <p>Drag this to your bookmarks bar: <a class="bm" href="#" id="bmLink">Send to Sous</a></p>
    <h4>The button code</h4>
    <p class="tiny">If the Copy button doesn't work, tap in this box, choose <b>Select All</b>, then <b>Copy</b>.</p>
    <textarea id="bmCode" class="code" readonly rows="4"></textarea>
    <p id="bmCopied" class="msg" hidden></p></div>`,
  [{ label: 'Copy button code', primary: true, id: 'bmCopyBtn', onClick: async () => {
    const ok = await copyText(code);
    const btn = $('bmCopyBtn');
    btn.textContent = ok ? 'Copied ✓' : 'Copy button code';
    $('bmCopied').hidden = false;
    $('bmCopied').textContent = ok ? 'Copied. Now follow the steps above for your phone and paste it as the bookmark’s address.'
      : 'Your browser wouldn’t let Sous copy it. Tap in the box above, choose Select All, then Copy.';
    if (!ok) { const ta = $('bmCode'); ta.focus(); ta.setSelectionRange(0, ta.value.length); }
  } }, { label: 'Close', onClick: closeModal }]);
  $('bmCode').value = code;
  $('bmCode').addEventListener('focus', (e) => { e.target.setSelectionRange(0, e.target.value.length); });
  $('bmLink').setAttribute('href', code);
  $('bmLink').addEventListener('click', (e) => { e.preventDefault(); toast('Drag it to your bookmarks bar instead'); });
});

// ---------------------------------------------------------------- example
const EXAMPLE = `Jump to Recipe
Home » Recipes » Dinner
One-Pan Lemon Chicken With Potatoes
Posted on May 4, 2025 by Sam
I first made this on a rainy Tuesday when the fridge was nearly empty, and it has been on repeat ever since. Here's everything you need to know...
Advertisement
One-Pan Lemon Chicken With Potatoes
4.9 from 52 votes
Servings 4 servings
Ingredients
US Customary - Metric
1x2x3x
▢ 2 lb bone-in, skin-on chicken thighs
▢ 1 ½ lb baby potatoes, halved
▢ 3 tablespoons olive oil
▢ 1 tsp kosher salt
▢ 4 garlic cloves, smashed
▢ 1 lemon, thinly sliced
▢ ½ cup chicken stock
For the herb sauce
▢ 1 cup parsley leaves
▢ 2 Tbsp. capers
Instructions
Preheat the oven to 425°F. Toss the potatoes with 1 tablespoon oil in a 9x13-inch roasting pan.
Season the chicken with salt, then nestle it skin-side up among the potatoes with the garlic and lemon.
Pour the stock around the chicken and roast until golden and the chicken reaches 165°F, 40–45 minutes.
Chop the parsley and capers together, stir in the remaining oil, and spoon over to serve.
Notes
Leftovers keep for 3 days.
Nutrition
Calories: 540kcal`;

// ---------------------------------------------------------------- accounts & sync
let syncStatus = '';
function rerenderTab() {
  renderBadge();
  if (state.tab === 'saved') renderSaved();
  else if (state.tab === 'plan') renderPlan();
  else if (state.tab === 'list') renderList();
  else if (state.tab === 'recipe' && !state.editing) renderRecipe();
}
function renderAccountBtn() {
  const u = sync.currentUser();
  const b = $('accountBtn');
  b.hidden = false;
  b.classList.toggle('in', !!u);
  b.textContent = u ? (u.email || '?')[0].toUpperCase() : 'Sign in';
  b.title = u ? `Signed in as ${u.email}` : 'Sign in to keep your recipes on all your devices';
  b.setAttribute('aria-label', u ? `Account: ${u.email}` : 'Sign in');
}
function openAccount() {
  const u = sync.currentUser();
  if (u) {
    openModal('Your account', `<p>Signed in as <b>${esc(u.email)}</b>.</p>
      <p id="acctName" class="tiny"></p>
      <p class="tiny">Your recipes, shopping list and week plan are saved to your account and appear on every device where you sign in.</p>
      <p id="acctStatus" class="msg"${syncStatus ? '' : ' hidden'}>${esc(syncStatus)}</p>
      <p class="tiny">Signing out removes your recipes from this device. They stay in your account for next time.</p>`,
    [{ label: 'Sign out', onClick: async () => {
      try { await sync.signOutNow(); closeModal(); toast('Signed out'); } catch (e) { toast(sync.authMessage(e)); }
    } }, { label: 'Done', primary: true, onClick: closeModal }]);
    sync.getProfile().then((p) => {
      const el = $('acctName'); if (!el) return;
      if (p && p.username) el.innerHTML = `Username: <b>${esc(p.username)}</b> (shown on recipes you share)`;
      else { el.innerHTML = 'No username yet. <button class="link" id="setNameBtn">Choose one</button> to share recipes.'; $('setNameBtn').addEventListener('click', () => chooseUsername().then((x) => { if (x) toast(`Username set: ${x.username}`); })); }
    }).catch(() => {});
    return;
  }
  openModal('Sign in to Sous', authFormHtml(), []);
  wireAuthForm(() => closeModal());
}
function authFormHtml() {
  return `<p class="tiny">Each account has its own recipes. Sign in on your phone, iPad and computer to see the same recipes everywhere.${recipes.length ? ' Recipes already on this device are added to the account you sign in to.' : ''}</p>
    <form id="authForm" class="auth-form">
      <label class="field">Email<input id="authEmail" type="email" autocomplete="username" autocapitalize="off" required></label>
      <label class="field" id="authNameField" hidden>Username <span class="tiny">(shown on recipes you share)</span><input id="authName" autocapitalize="off" autocomplete="nickname" maxlength="20"></label>
      <label class="field">Password<input id="authPass" type="password" autocomplete="current-password" minlength="6" required></label>
      <p id="authMsg" class="msg" hidden></p>
      <div class="actions"><button type="submit" class="primary" data-act="in">Sign in</button><button type="submit" data-act="up">Create account</button></div>
      <button type="button" id="forgotBtn" class="link">Forgot password?</button>
    </form>
    <p class="tiny">Your password is checked by Google’s Firebase sign-in service. Sous never sees or stores it.</p>`;
}
let signingUp = false;
function wireAuthForm(onDone) {
  const msg = (t) => { $('authMsg').hidden = !t; $('authMsg').textContent = t || ''; };
  let act = 'in';
  $('authForm').querySelectorAll('button[type=submit]').forEach((b) => b.addEventListener('click', (e) => {
    act = b.dataset.act;
    // First tap on Create account shows the username box
    if (act === 'up' && $('authNameField').hidden) { e.preventDefault(); $('authNameField').hidden = false; $('authName').focus(); msg('Pick a username, then tap Create account again.'); }
  }));
  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('authEmail').value.trim(); const pass = $('authPass').value; const name = $('authName').value.trim();
    msg(act === 'up' ? 'Creating your account…' : 'Signing in…');
    try {
      if (act === 'up') {
        if (!sync.USERNAME_RE.test(name)) throw { code: 'sous/bad-username' };
        if (!(await sync.usernameFree(name))) throw { code: 'sous/username-taken' };
        signingUp = true;
        try {
          await sync.signUp(email, pass);
          try { await sync.setUsername(name); } catch { toast('Account created, but that username was just taken. Choose another under your account.'); }
        } finally { signingUp = false; }
      } else await sync.signIn(email, pass);
      onDone(); toast(act === 'up' ? 'Account created. Your recipes will now sync' : 'Signed in. Syncing your recipes');
    } catch (err) { msg(sync.authMessage(err)); }
  });
  $('forgotBtn').addEventListener('click', async () => {
    const email = $('authEmail').value.trim();
    if (!email) { msg('Type your email above first, then tap Forgot password.'); return; }
    try { await sync.resetPassword(email); msg(`If there’s an account for ${email}, a reset link is on its way. Check your inbox.`); } catch (err) { msg(sync.authMessage(err)); }
  });
}
$('accountBtn').addEventListener('click', openAccount);
sync.initSync({
  get: (kind) => (kind === 'recipes' ? recipes : kind === 'list' ? shopList : plan),
  set: (kind, val, opts = {}) => {
    if (kind === 'recipes') {
      recipes = val; store(KEYS.recipes, recipes);
      const open = state.recipe && state.recipe.id && recipes.find((x) => x.id === state.recipe.id);
      if (open && !state.editing && !opts.quiet) { state.recipe = JSON.parse(JSON.stringify(open)); saveCurrent(); }
    } else if (kind === 'list') { shopList = Array.isArray(val) ? val : []; store(KEYS.list, shopList); }
    else { plan = val && val.days ? val : { days: {} }; store(KEYS.plan, plan); }
    if (!opts.quiet) rerenderTab();
  },
  wipe: () => {
    recipes = []; shopList = []; plan = { days: {} }; state.recipe = null; state.mult = 1; state.selected.clear();
    store(KEYS.recipes, recipes); store(KEYS.list, shopList); store(KEYS.plan, plan); saveCurrent();
    rerenderTab();
  },
  onUser: (u) => onUserChanged(u),
  onStatus: (t) => {
    syncStatus = t;
    $('accountBtn').classList.toggle('busy', !!t);
    const el = $('acctStatus'); if (el) { el.hidden = !t; el.textContent = t; }
  },
}).then((on) => {
  if (on) return; // the sign-in state decides what shows (onUser)
  if (!sync.syncAvailable() || localStorage.getItem('sous-owner')) {
    // No accounts set up, or signed in before but offline now: use what's on this device
    unlock();
    if (sync.syncAvailable()) toast('Offline. Your changes are kept on this device');
  } else {
    showGate('<p>Sous needs an internet connection to sign in.</p><div class="actions"><button class="primary" id="gateRetry">Try again</button></div>');
    $('gateRetry').addEventListener('click', () => location.reload());
  }
});

// The sign-in screen in front of the app
let started = false;
function showGate(html) {
  if ($('modal').open) closeModal();
  document.body.classList.add('locked');
  $('gate').hidden = false;
  $('gateBody').innerHTML = html;
}
function unlock() {
  document.body.classList.remove('locked');
  $('gate').hidden = true;
  $('gateBody').innerHTML = '';
  if (!started) { started = true; renderBadge(); if (!handleIncoming()) showTab('recipe'); }
  else rerenderTab();
}
function onUserChanged(u) {
  renderAccountBtn();
  if (u) {
    unlock();
    // Shared recipes carry a username, so ask for one if this account has none yet
    setTimeout(() => {
      if (signingUp || !sync.currentUser()) return;
      sync.getProfile().then((p) => { if (p && !p.username && !$('modal').open) chooseUsername(); }).catch(() => {});
    }, 1500);
    return;
  }
  started = false;
  showGate(authFormHtml());
  wireAuthForm(() => {});
}
window.addEventListener('pagehide', () => { sync.flush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sync.flush(); });

// ---------------------------------------------------------------- start
// Shown once the sign-in state is known (see unlock)
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
