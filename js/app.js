// Sous: UI wiring. All data lives in this browser's localStorage.
import { parseRecipe, parseIngredient, parseServings, hostOf, cleanLine } from './parser.js';
import { convertText, hasFahrenheitContext } from './units.js';
import {
  formatIngredient, formatServings, toShoppingEntry, addToList, formatEntry, listToText,
  ingredientsToText, stepsToText,
} from './scale.js';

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
};
let recipes = load(KEYS.recipes, []);
let shopList = load(KEYS.list, []);
let plan = load(KEYS.plan, { days: {} });

const saveCurrent = () => store(KEYS.current, { recipe: state.recipe, mult: state.mult });
const saveRecipes = () => store(KEYS.recipes, recipes);
const saveList = () => { store(KEYS.list, shopList); renderBadge(); };
const savePlan = () => store(KEYS.plan, plan);

// ---------------------------------------------------------------- toast & modal
let toastTimer;
function toast(msg) {
  const t = $('toast');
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
  if (!m.open) m.showModal();
}
const closeModal = () => $('modal').close();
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
  $('rSource').innerHTML = bits.join(' · ');
  $('rServings').textContent = formatServings(r.servings, state.mult);
  $('rServings').hidden = !r.servings;
  $('mult').value = String(+state.mult.toFixed(3));
  document.querySelectorAll('.quick button').forEach((b) => b.classList.toggle('on', +b.dataset.mult === state.mult));

  $('ingredients').innerHTML = r.ingredients.map((it, i) => {
    if (it.type === 'heading') return `<li class="heading">${esc(it.text)}</li>`;
    const f = formatIngredient(it, state.mult);
    const sel = state.selected.has(i);
    return `<li class="item${sel ? ' sel' : ''}" data-i="${i}"><span class="dot">${sel ? '✓' : ''}</span><span>${f.amount ? `<span class="amt">${esc(f.amount)}</span> ` : ''}${esc(f.name)}</span></li>`;
  }).join('') || '<li class="tiny">No ingredients found.</li>';
  $('steps').innerHTML = r.steps.map((s) => (s.type === 'heading' ? `<li class="heading">${esc(s.text)}</li>` : `<li class="step">${esc(s.text)}</li>`)).join('') || '<li class="tiny">No method found.</li>';
  $('saveBtn').textContent = r.id && recipes.some((x) => x.id === r.id) ? 'Saved ✓' : 'Save recipe';
  $('originalBtn').hidden = !r.original;
}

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
  document.querySelectorAll('.quick button').forEach((b) => b.classList.toggle('on', +b.dataset.mult === state.mult));
  document.querySelectorAll('#ingredients li.item').forEach((li) => {
    const it = r.ingredients[+li.dataset.i]; const f = formatIngredient(it, state.mult);
    li.lastElementChild.innerHTML = `${f.amount ? `<span class="amt">${esc(f.amount)}</span> ` : ''}${esc(f.name)}`;
  });
}
document.querySelectorAll('.quick button').forEach((b) => b.addEventListener('click', () => setMult(+b.dataset.mult)));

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
function makeOriginal(parsed, rawText) {
  return {
    title: parsed.title,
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
  const parsed = parseRecipe(text, { html: state.pasteHtml });
  if (parsed.error === 'url') { showMsg('That looks like a link. Browsers can’t open other websites for Sous, so open the link, select all the text on the page (or tap Share → Copy in the app), then paste it here.'); return; }
  if (parsed.error) { showMsg('Couldn’t find a list of ingredients in that. Try copying the whole page, including the “Ingredients” heading.'); return; }
  showMsg('');
  state.recipe = {
    id: null, title: parsed.title, servings: parsed.servings, ingredients: parsed.ingredients, steps: parsed.steps,
    source: parsed.source || { url: '', name: '' }, original: makeOriginal(parsed, text || state.pasteHtml),
    createdAt: new Date().toISOString(),
  };
  state.mult = 1; state.selected.clear(); state.pasteHtml = '';
  saveCurrent();
  renderRecipe();
  window.scrollTo(0, 0);
}
function showMsg(m) { $('pasteMsg').textContent = m; $('pasteMsg').hidden = !m; }
$('cleanBtn').addEventListener('click', clean);
$('pasteBox').addEventListener('paste', (e) => {
  const html = e.clipboardData && e.clipboardData.getData('text/html');
  state.pasteHtml = html || '';
  const wasEmpty = !$('pasteBox').value.trim();
  if (wasEmpty) setTimeout(clean, 60);
});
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
  const copy = JSON.parse(JSON.stringify({ ...r, mult: state.mult }));
  const i = recipes.findIndex((x) => x.id === r.id);
  if (i >= 0) recipes[i] = copy; else recipes.unshift(copy);
  saveRecipes();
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
    /:$/.test(l) && !/^\d/.test(l) ? { type: 'heading', text: l.replace(/:$/, '').trim() } : parseIngredient(l, ctx)));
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
  const srcHtml = src.url ? `<a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.url)}</a>` : esc(src.name || 'Pasted text (no link found)');
  openModal('Original recipe', `<div class="orig">
    <p class="tiny"><b>Source:</b> ${srcHtml}${when ? `<br><b>Imported:</b> ${esc(when)}` : ''}</p>
    <h4>${esc(o.title || 'Untitled')}</h4>${o.servings ? `<p class="tiny">${esc(o.servings)}</p>` : ''}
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
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove(); return ok;
  }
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
function renderSaved() {
  const sorted = [...recipes].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  $('savedList').innerHTML = sorted.map((r) => {
    const from = r.source && (r.source.name || hostOf(r.source.url)) || (r.original ? 'pasted' : 'your recipe');
    return `<li data-id="${esc(r.id)}"><button class="open">${esc(r.title || 'Untitled')}<span class="meta">${esc(from)}${r.edited ? ' · edited' : ''}</span></button>
      <button class="del link" aria-label="Delete">Delete</button></li>`;
  }).join('');
  $('savedEmpty').hidden = recipes.length > 0;
}
function openSaved(id) {
  const r = recipes.find((x) => x.id === id); if (!r) return;
  state.recipe = JSON.parse(JSON.stringify(r)); state.mult = r.mult || 1; state.selected.clear(); state.editing = false;
  saveCurrent(); showTab('recipe');
}
$('savedList').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  if (e.target.closest('.open')) openSaved(li.dataset.id);
  if (e.target.classList.contains('del')) {
    const r = recipes.find((x) => x.id === li.dataset.id);
    if (!confirm(`Delete “${r ? r.title : 'this recipe'}”? It will also be removed from your week plan.`)) return;
    recipes = recipes.filter((x) => x.id !== li.dataset.id); saveRecipes();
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
        <button class="chip" title="Batch size">×${esc(+(+s.mult || 1).toFixed(2))}</button><button class="x" aria-label="Remove">✕</button></div>`;
    }).join('');
    return `<div class="day${key === today ? ' today' : ''}"><div class="day-head"><b>${esc(fmt(d, { weekday: 'long' }))}<span>${esc(fmt(d, { day: 'numeric', month: 'short' }))}</span></b>
      <button class="plus" data-day="${key}" aria-label="Add a recipe to ${esc(fmt(d, { weekday: 'long' }))}">+</button></div>${slots}</div>`;
  }).join('');
}
$('prevWeek').addEventListener('click', () => { state.weekOffset--; renderPlan(); });
$('nextWeek').addEventListener('click', () => { state.weekOffset++; renderPlan(); });
$('week').addEventListener('click', (e) => {
  const plus = e.target.closest('.plus');
  if (plus) { pickRecipe(plus.dataset.day); return; }
  const slotEl = e.target.closest('.slot'); if (!slotEl) return;
  const day = slotEl.dataset.day; const list = plan.days[day] || [];
  const slot = list.find((s) => s.id === slotEl.dataset.slot); if (!slot) return;
  if (e.target.closest('.x')) { plan.days[day] = list.filter((s) => s !== slot); savePlan(); renderPlan(); return; }
  if (e.target.closest('.chip')) {
    const v = parseFloat(String(prompt('Batch size for this meal (e.g. 0.5, 1, 2):', slot.mult || 1) || '').replace(',', '.'));
    if (v > 0) { slot.mult = v; savePlan(); renderPlan(); }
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
  const sorted = [...recipes].sort((a, b) => String(a.title).localeCompare(String(b.title)));
  openModal(`Add to ${label}`, `${recipes.length > 6 ? '<input id="pickSearch" type="text" placeholder="Search saved recipes">' : ''}
    <ul class="pick" id="pickList">${sorted.map((r) => `<li data-id="${esc(r.id)}"><button>${esc(r.title || 'Untitled')}</button></li>`).join('')}</ul>`,
  [{ label: 'Cancel', onClick: closeModal }]);
  const search = $('pickSearch');
  if (search) search.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    document.querySelectorAll('#pickList li').forEach((li) => { li.hidden = !li.textContent.toLowerCase().includes(q); });
  });
  $('pickList').addEventListener('click', (e) => {
    const li = e.target.closest('li'); if (!li) return;
    const r = recipes.find((x) => x.id === li.dataset.id);
    (plan.days[day] = plan.days[day] || []).push({ id: uid(), recipeId: r.id, mult: r.mult || 1 });
    savePlan(); closeModal(); renderPlan(); toast(`Added ${r.title}`);
  });
}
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

// ---------------------------------------------------------------- start
renderBadge();
showTab('recipe');
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
