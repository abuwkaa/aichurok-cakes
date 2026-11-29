// Сцена конструктора: торт складывается из фотореалистичных слоёв, заранее отрисованных в Blender (assets/render).
// Слой «_a» — торт с белым кремом и белой глазурью, «_m» — маска (красный = крем, зелёный = глазурь), «_g» — блики.
// Цвет считается по пикселям: картинка × краска + блики × (1 − краска). Сверху кладутся срез выбранной начинки, декор и надпись.
const BASE = 'assets/render/', ORDER = ['gold', 'candles', 'flowers', 'macarons', 'berries', 'choco'];
const GROUND = .86;   // на какой высоте кадра стоит низ подставки: там на фото мраморная стойка
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = hex => { const [r, g, b] = rgb(hex); return .299 * r + .587 * g + .114 * b; };
const LIFT = Float32Array.from({ length: 256 }, (_, v) => .66 + .34 * (1 - Math.pow(1 - v / 255, 1.6)));
const cache = new Map();
function load(url) {   // картинка и её пиксели, один раз на адрес
  if (!cache.has(url)) cache.set(url, new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('нет файла ' + url)); im.src = url; }));
  return cache.get(url);
}
const pixels = new Map();
async function data(url) {
  if (!pixels.has(url)) { const im = await load(url), c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); pixels.set(url, g.getImageData(0, 0, c.width, c.height)); }
  return pixels.get(url);
}

export function createStage(canvas) {
  const ctx = canvas.getContext('2d'); let manifest = null, last = null, frame = null, prev = null, fade = 1, raf = 0, headroom = 0, job = 0;
  const ready = fetch(BASE + 'manifest.json', { cache: 'no-cache' }).then(r => r.json()).then(m => { manifest = m; });   // в манифесте — версия рендеров: она дописывается к адресам картинок
  const variantOf = st => st.kind === 'wed' ? (st.tiers > 1 ? 'wed' + st.tiers : 'cake') : st.kind;

  async function compose(st) {
    await ready; const v = variantOf(st), info = manifest[v], dir = BASE + v + '/', q = '.webp?v=' + manifest._v, cut = st.kind === 'cake' && st.cut;
    const tag = v === 'cup' ? 's_' + st.flavor : `s_${st.drip ? 1 : 0}${st.border ? 1 : 0}${cut ? 1 : 0}`;
    const decor = ORDER.filter(k => st.decor.includes(k) && info.decor.includes(k));
    const [A, G, M, cutIm, ...dec] = await Promise.all([data(dir + tag + '_a' + q), data(dir + tag + '_g' + q), data(dir + tag + '_m' + q),
      cut ? load(dir + 'c_' + st.fill + q) : null, ...decor.map(k => load(dir + 'd_' + k + q))]);
    const W = A.width, H = A.height, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const out = g.createImageData(W, H), o = out.data, a = A.data, gl = G.data, m = M.data, coat = rgb(st.coat), glz = rgb(st.drip || st.coat);
    for (let i = 0; i < o.length; i += 4) {
      const al = a[i + 3]; if (!al) continue;
      const mc = m[i] / 255, mg = m[i + 1] / 255, w = Math.max(0, 1 - mc - mg);
      // глазурь в рендере зеркальная и отражает тёмный потолок: высветляем её, иначе светлые цвета выходят серыми
      for (let k = 0; k < 3; k++) { const t = w + coat[k] * mc + glz[k] * mg, src = a[i + k] / 255, lit = mg ? src + (LIFT[a[i + k]] - src) * mg : src; o[i + k] = Math.min(255, lit * 255 * t + gl[i + k] * (1 - t)); }
      o[i + 3] = al;
    }
    g.putImageData(out, 0, 0);
    if (cutIm) g.drawImage(cutIm, 0, 0);
    if (st.text && v !== 'cup') drawText(g, st, info, cut);
    for (const im of dec) g.drawImage(im, 0, 0);
    return { canvas: c, info };
  }
  function drawText(g, st, info, cut) {   // надпись лежит на верхней плоскости торта: оси плоскости взяты из рендера
    const r = info.r, k = cut ? .0048 : .0064, ex = [(info.topX[0] - info.top[0]) / r, (info.topX[1] - info.top[1]) / r], ez = [(info.topZ[0] - info.top[0]) / r, (info.topZ[1] - info.top[1]) / r];
    const cx = cut ? -.36 * r : 0, cz = cut ? .3 * r : .36 * r, maxW = (cut ? .98 : 1.45) * r / k;
    const text = st.text.trim(), words = text.split(/\s+/); let lines = [text];
    if (text.length > 13 && words.length > 1) { let best = 1, diff = 1e9; for (let i = 1; i < words.length; i++) { const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length); if (d < diff) { diff = d; best = i; } } lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')]; }
    const top = st.drip || st.coat, ink = luminance(top) > .55 ? '#4A2318' : '#FFF4E2';
    g.save(); g.setTransform(ex[0] * k, ex[1] * k, ez[0] * k, ez[1] * k, info.top[0] + ex[0] * cx + ez[0] * cz, info.top[1] + ex[1] * cx + ez[1] * cz);
    let size = lines.length > 1 ? 66 : 84; const font = () => { g.font = `italic 600 ${size}px ${st.font}`; }; font();
    while (size > 22 && Math.max(...lines.map(l => g.measureText(l).width)) > maxW) { size -= 3; font(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const put = (dx, dy, style) => { g.fillStyle = style; lines.forEach((l, i) => g.fillText(l, dx, dy + (i - (lines.length - 1) / 2) * size * 1.04)); };
    put(1, 2.4, 'rgba(0,0,0,.28)'); put(0, 0, ink); g.restore();
  }
  function place(info, w, h) {   // торт целиком помещается под заголовком и стоит на мраморной стойке
    const gy = h * GROUND, [x0, yTop, x1] = info.box, s = Math.min(w * .96 / (x1 - x0), (gy - headroom - 14) / (info.ground[1] - yTop), w * 1.25 / info.w);
    return { s, dx: w / 2 - ((x0 + x1) / 2) * s, dy: gy - info.ground[1] * s };
  }
  function paint() {
    const w = canvas.width, h = canvas.height; ctx.clearRect(0, 0, w, h);
    const draw = (f, alpha, zoom) => { if (!f || alpha <= 0) return; const p = place(f.info, w, h), k = p.s * zoom, gx = f.info.ground[0], gy = f.info.ground[1]; ctx.globalAlpha = alpha; ctx.drawImage(f.canvas, p.dx + gx * (p.s - k), p.dy + gy * (p.s - k), f.info.w * k, f.info.h * k); };
    const e = 1 - Math.pow(1 - fade, 3); draw(prev, 1 - e, 1); draw(frame, e, .97 + .03 * e); ctx.globalAlpha = 1;
  }
  function tick() { fade = Math.min(1, fade + .07); paint(); raf = fade < 1 ? requestAnimationFrame(tick) : 0; if (fade >= 1) prev = null; }
  async function update(st) {
    last = st; const id = ++job;
    try { const f = await compose(st); if (id !== job) return; prev = frame; frame = f; fade = prev ? 0 : .4; if (!raf) raf = requestAnimationFrame(tick); canvas.dispatchEvent(new CustomEvent('ready')); }
    catch (e) { console.warn(e); canvas.dispatchEvent(new CustomEvent('failed')); }
  }
  function resize() { const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d); if (!w || !h || (w === canvas.width && h === canvas.height)) return; canvas.width = w; canvas.height = h; paint(); }
  new ResizeObserver(resize).observe(canvas); resize();
  return {
    update, redraw() { if (last) update(last); },
    // сколько места сверху занято заголовком (в пикселях экрана): торт туда не заходит
    setHeadroom(px) { const d = Math.min(devicePixelRatio || 1, 2); if (Math.abs(headroom - px * d) > 2) { headroom = px * d; paint(); } },
    // картинка торта вместе с фоном — чтобы сохранить или отправить кондитеру
    snapshot(bg) {
      const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const g = c.getContext('2d');
      if (bg && bg.complete && bg.naturalWidth) { const k = Math.max(c.width / bg.naturalWidth, c.height / bg.naturalHeight), w = bg.naturalWidth * k, h = bg.naturalHeight * k; g.drawImage(bg, (c.width - w) / 2, c.height - h, w, h); }
      else { g.fillStyle = '#EFE4F6'; g.fillRect(0, 0, c.width, c.height); }
      if (frame) { const p = place(frame.info, c.width, c.height); g.drawImage(frame.canvas, p.dx, p.dy, frame.info.w * p.s, frame.info.h * p.s); }
      return c;
    }
  };
}
