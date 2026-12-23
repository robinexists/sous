// Recipe photos, kept in IndexedDB (localStorage is too small for pictures).
import { IMAGE_RELAY } from './importer.js';

const DB = 'sous-images';
let dbp;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('img');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction('img', mode);
    const req = fn(t.objectStore('img'));
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = () => reject(t.error);
  });
}
export const getImage = (id) => tx('readonly', (s) => s.get(id)).catch(() => null);
export const putImage = (id, blob) => tx('readwrite', (s) => s.put(blob, id)).catch(() => null);
export const deleteImage = (id) => tx('readwrite', (s) => s.delete(id)).catch(() => null);

// Download a small copy of the photo. Most recipe sites don't allow direct downloads
// from other sites, so fall back to the image relay (which also shrinks it).
export async function cacheImage(id, url) {
  if (!id || !url || !/^https?:/i.test(url)) return false;
  if (await getImage(id)) return true;
  for (const src of [IMAGE_RELAY(url), url]) {
    try {
      const r = await fetch(src, { mode: 'cors' });
      if (!r.ok) continue;
      const b = await r.blob();
      if (!/^image\//.test(b.type) || b.size < 500) continue;
      await putImage(id, b);
      return true;
    } catch { /* try next */ }
  }
  return false;
}

const urls = new Map();
// URL to show: the saved copy if we have one, otherwise the original web address
export async function imageSrc(recipe) {
  if (!recipe) return '';
  if (recipe.id) {
    if (urls.has(recipe.id)) return urls.get(recipe.id);
    const b = await getImage(recipe.id);
    if (b) { const u = URL.createObjectURL(b); urls.set(recipe.id, u); return u; }
  }
  return recipe.image || '';
}
export function forgetImageUrl(id) { const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id); }
