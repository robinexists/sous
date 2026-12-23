// Read recipe text from photos (e.g. a cookbook page) in the browser, free, with Tesseract.js.
// The first use downloads the reader (~2–4 MB, then cached by the browser).
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

let loading = null;
function loadTesseract() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TESSERACT; s.async = true;
      s.onload = () => (globalThis.Tesseract ? resolve(globalThis.Tesseract) : reject(new Error('no Tesseract')));
      s.onerror = () => { loading = null; reject(new Error('Couldn’t download the photo reader. Check your internet connection.')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// Phone photos are huge: shrink to a size the reader handles quickly (keeps the right way up)
async function prepare(file) {
  const MAX = 2400;
  let src;
  try { src = await createImageBitmap(file); } catch {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  const w = src.width, h = src.height, k = Math.min(1, MAX / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d');
  g.filter = 'grayscale(1) contrast(1.2)';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// onProgress(text) gets short status messages
export async function readPhotos(files, onProgress = () => {}) {
  onProgress('Getting the photo reader ready…');
  const T = await loadTesseract();
  let cur = '';
  const worker = await T.createWorker('eng', 1, {
    logger: (m) => { if (m.status === 'recognizing text') onProgress(`${cur}${Math.round(m.progress * 100)}%`); },
  });
  const parts = [];
  try {
    for (let i = 0; i < files.length; i++) {
      cur = files.length > 1 ? `Reading photo ${i + 1} of ${files.length}… ` : 'Reading the photo… ';
      onProgress(cur);
      const canvas = await prepare(files[i]);
      const { data } = await worker.recognize(canvas);
      parts.push(data.text || '');
    }
  } finally { await worker.terminate(); }
  return tidyOcr(parts.join('\n\n'));
}

// Clean up typical text-recognition slips so the recipe parser can do its job
export function tidyOcr(text) {
  let t = String(text || '').replace(/\r/g, '');
  t = t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u00AD/g, '');
  // Fractions the reader often gets wrong: "V2 cup", "Y2 tsp", "1 V4 cups"
  t = t.replace(/(^|[\s\d])[VY][2z](?=\s|$)/gm, '$1½').replace(/(^|[\s\d])[VY]4(?=\s|$)/gm, '$1¼');
  // Words split with a hyphen at the end of a line
  t = t.replace(/([a-z])-\n([a-z])/g, '$1$2');
  const lines = t.split('\n').map((l) => {
    const c = l.replace(/[ \t]+/g, ' ').replace(/^[|•·*«»"'_~—–-]+\s*/, '').trim();
    return c || !l.trim() ? c : null; // null = a line of stray marks only
  }).filter((l) => l !== null);
  const out = [];
  for (const l of lines) {
    if (/^\d{1,3}$/.test(l)) continue; // page numbers
    if (l && l.length <= 2 && !/^\d/.test(l)) continue; // stray marks
    if (l && isGibberish(l)) continue; // smudges, page edges, pictures
    const prev = out.length ? out[out.length - 1] : '';
    // A line that carries on the previous one (starts lower-case, previous doesn't end a sentence)
    if (l && prev && /^[a-z(]/.test(l) && !/[.!?:]$/.test(prev)) { out[out.length - 1] = `${prev} ${l}`; continue; }
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const SHORT_OK = /^(a|an|of|to|in|on|or|at|by|if|is|it|up|as|g|kg|ml|l|oz|lb|tsp|tbsp|cm|mm|x|°c|°f|c|f)$/i;
function isGibberish(line) {
  const words = line.split(' ').filter(Boolean);
  if (words.length < 4) return false;
  const real = words.filter((w) => /^[\d½¼¾⅓⅔.,/–-]+[a-z]*$/i.test(w) || /^[A-Za-zÀ-ÿ'’]{3,}[,.;:!?)]*$/.test(w) || SHORT_OK.test(w.replace(/[,.;:]$/, ''))).length;
  return real / words.length < 0.5;
}
