// The story and description that came before a recipe, kept for "See original".
import { findJsonLdRecipe, htmlToText, decodeEntities } from './parser.js';

const MAX = 20000;
const JUNK = /\b(jump to recipe|print recipe|pin (it|this)|subscribe|newsletter|sign up|advertisement|affiliate|commission|cookie|privacy policy|all rights reserved|leave a (comment|review)|rate this|star rating|share on|follow (me|us)|this post may contain|skip to)\b/i;
// Where the recipe card or the comments start on common recipe sites
const CARD = /<(?:div|section|article)[^>]*(?:class|id)\s*=\s*["'][^"']*\b(?:wprm-recipe-container|wprm-recipe\b|tasty-recipes|mv-create-card|recipe-card|easyrecipe|zlrecipe|recipe-container|comments?-area|comment-list|comments)\b/i;

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function ldDescription(raw) {
  try { const r = findJsonLdRecipe(String(raw || '')); return r && r.description ? htmlToText(decodeEntities(String(r.description))).trim() : ''; } catch { return ''; }
}

function htmlParas(html) {
  let h = String(html);
  const cut = h.search(CARD);
  if (cut > 0) h = h.slice(0, cut);
  h = h.replace(/<(script|style|noscript|nav|footer|header|aside|form)[\s\S]*?<\/\1>/gi, ' ');
  const out = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(h))) {
    const t = htmlToText(m[1]).replace(/\s+/g, ' ').trim();
    if (t.length >= 50 && !JUNK.test(t)) out.push(t);
  }
  return out;
}

function plainParas(text, { title = '' } = {}) {
  const lines = String(text).replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim());
  const stop = lines.findIndex((l) => /^(?:ingredients?|ingredient list|what you['’]?ll need|you['’]?ll need)\b/i.test(l));
  const head = stop >= 0 ? lines.slice(0, stop) : [];
  const t = norm(title);
  return head.filter((l) => l.length >= 40 && !JUNK.test(l) && norm(l) !== t && !/^(prep|cook|total|serves|servings|yield|makes)\b/i.test(l));
}

// raw: what was imported (page HTML, recipe JSON or pasted text)
// story: paragraphs the Send to Sous button collected from the page, if any
export function extractStory(raw, { story = '', title = '' } = {}) {
  const s = String(raw || '');
  let paras;
  if (story) paras = String(story).split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length >= 30);
  else if (/<p[\s>]/i.test(s)) paras = htmlParas(s);
  else if (/^\s*[[{]/.test(s)) paras = [];
  else paras = plainParas(s, { title });
  const desc = ldDescription(s);
  if (desc && !paras.some((p) => norm(p).includes(norm(desc).slice(0, 60)))) paras.unshift(desc);
  const out = []; let n = 0;
  for (const p of paras) { if (n + p.length > MAX) break; out.push(p); n += p.length; }
  return out;
}
