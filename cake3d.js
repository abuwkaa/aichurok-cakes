// 3D-сцена конструктора: торт на поворотной подставке в студийном свете.
// Вся геометрия строится кодом: корпус с кремом, глазурь с каплями, крем из насадки-звезды, ягоды, розы, макаронс.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2, V2 = (x, y) => new THREE.Vector2(x, y), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rng = seed => { let s = (seed >>> 0) || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = t => t * t * (3 - 2 * t);
// углы считаются от направления «к зрителю» (+Z) в сторону +X; вырезанный кусок — спереди справа
const WEDGE = [0.3, 1.1];
const polar = (a, r, y = 0) => V3(Math.sin(a) * r, y, Math.cos(a) * r);
const inWedge = (a, pad = .12) => { a = ((a % TAU) + TAU) % TAU; return a > WEDGE[0] - pad && a < WEDGE[1] + pad; };
const luminance = hex => { const c = new THREE.Color(hex); return .299 * c.r + .587 * c.g + .114 * c.b; };
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const GOLD = '#D4AF6A';

// ---------- вспомогательная геометрия ----------
// поверхность по сетке: f(u, v) -> [x, y, z]; u замыкается по кругу
function surf(rows, cols, f, wrap = true) {
  const pos = [], idx = [], C = wrap ? cols : cols + 1;
  for (let j = 0; j <= rows; j++) for (let i = 0; i < C; i++) { const p = f(i / cols, j / rows); pos.push(p[0], p[1], p[2]); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * C + i, b = j * C + (i + 1) % C, c = a + C, d = b + C; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const shared = g => { g.userData.shared = true; return g; };
const SPH = shared(new THREE.SphereGeometry(1, 28, 20)), SPH_LO = shared(new THREE.SphereGeometry(1, 9, 7));
// крем из насадки «звезда»: капля с рёбрами, закрученными по спирали
const KISS = shared(surf(16, 42, (u, v) => {
  const rho = (v < .16 ? lerp(.72, 1, smooth(v / .16)) : Math.pow(1 - (v - .16) / .84, .8)) * .088, a = u * TAU, m = 1 + .17 * Math.cos(7 * a + v * 2.6);
  return [Math.cos(a) * rho * m, Math.pow(v, .92) * .19, Math.sin(a) * rho * m];
}));
// шапка капкейка: жгут крема, уложенный спиралью
const SWIRL = shared(surf(150, 14, (u, v) => {
  const ph = v * TAU * 3.3, R = lerp(.185, .0, Math.pow(v, 1.15)), y = lerp(.33, .66, Math.pow(v, .9)), rho = lerp(.082, .028, v), ps = u * TAU, m = 1 + .2 * Math.cos(5 * ps);
  const rad = R + Math.cos(ps) * rho * m; return [Math.cos(ph) * rad, y + Math.sin(ps) * rho * m, Math.sin(ph) * rad];
}));
const PLEATS = shared(surf(1, 96, (u, v) => { const a = u * TAU, r = lerp(.19, .27, v) * (1 + .03 * Math.cos(a * 24)); return [Math.cos(a) * r, v * .31, Math.sin(a) * r]; }));
function rasterNormals(draw, size = 256, strength = 2) {   // карта высот, нарисованная на холсте, -> карта нормалей
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size);
  const src = g.getImageData(0, 0, size, size).data, out = g.createImageData(size, size), H = (x, y) => src[(((y + size) % size) * size + (x + size) % size) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    out.data[i] = (-dx / l * .5 + .5) * 255; out.data[i + 1] = (dy / l * .5 + .5) * 255; out.data[i + 2] = (1 / l * .5 + .5) * 255; out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let CREAM_N = null;   // следы шпателя на креме
const creamNormals = () => CREAM_N || (CREAM_N = rasterNormals((g, s) => {
  const rnd = rng(21); g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 26; i++) { const y = rnd() * s, r = 10 + rnd() * 26, gr = g.createRadialGradient(rnd() * s, y, 0, rnd() * s, y, r * 3); gr.addColorStop(0, `rgba(${rnd() < .5 ? 255 : 0},${rnd() < .5 ? 255 : 0},${rnd() < .5 ? 255 : 0},.05)`); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }
  for (let i = 0; i < 70; i++) { const y = rnd() * s, v = rnd() < .5 ? 255 : 0; g.strokeStyle = `rgba(${v},${v},${v},${.03 + rnd() * .07})`; g.lineWidth = .6 + rnd() * 2.4; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * .3, y + (rnd() - .5) * 5, s * .7, y + (rnd() - .5) * 5, s, y); g.stroke(); }
}, 256, 2.2));

// ---------- материалы ----------
const named = (m, name) => { m.name = name; return m; };
const phys = (color, o) => new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: .6, metalness: 0 }, o));
const creamMat = (color, o) => { const m = phys(color, Object.assign({ roughness: .52, sheen: .45, sheenRoughness: .55, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), .6), normalMap: creamNormals(), normalScale: V2(.32, .32) }, o)); if (m.normalMap) m.normalMap.repeat.set(3, 1); return m; };
const goldMat = () => phys(GOLD, { metalness: 1, roughness: .26 });
const glazeMat = color => { const isGold = color.toUpperCase() === GOLD; return phys(color, { roughness: isGold ? .28 : .16, metalness: isGold ? 1 : 0, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide }); };
const mesh = (geo, material, cast = true) => { const m = new THREE.Mesh(geo, material); m.castShadow = cast; m.receiveShadow = true; return m; };
const ball = (material, r) => { const m = mesh(SPH, material); m.scale.setScalar(r); return m; };

// ---------- разрез: слои начинки ----------
function sectionTexture(layers, coat, top) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), rnd = rng(7);
  const total = layers.reduce((a, l) => a + l[2], 0), H = S - 30; let y = S; const wob = (x, ph) => Math.sin(x * .021 + ph) * 2.4 + Math.sin(x * .057 + ph * 2) * 1.3;
  for (const [type, color, w] of layers) {
    const h = w / total * H, y1 = y, y0 = y - h, p0 = rnd() * 9, p1 = rnd() * 9; y = y0;
    g.save(); g.beginPath(); g.moveTo(0, y1 + wob(0, p1) + 2); for (let x = 0; x <= S; x += 8) g.lineTo(x, y1 + wob(x, p1) + 2); for (let x = S; x >= 0; x -= 8) g.lineTo(x, y0 + wob(x, p0)); g.closePath(); g.clip();
    const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, shade(color, 1.04)); gr.addColorStop(1, shade(color, .94)); g.fillStyle = gr; g.fillRect(0, y0 - 6, S, h + 12);
    if (type === 's') {   // бисквит: поры и крошка
      for (let i = 0; i < h * 16; i++) { g.fillStyle = `rgba(0,0,0,${.04 + rnd() * .1})`; g.beginPath(); g.ellipse(rnd() * S, y0 + rnd() * h, .8 + rnd() * 2.6, .6 + rnd() * 1.6, rnd() * 3, 0, TAU); g.fill(); }
      for (let i = 0; i < h * 7; i++) { g.fillStyle = `rgba(255,255,255,${.05 + rnd() * .1})`; g.beginPath(); g.arc(rnd() * S, y0 + rnd() * h, .6 + rnd() * 1.4, 0, TAU); g.fill(); }
    } else if (type === 'j' || type === 'n') {   // ягодная или карамельная прослойка: блеск
      for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(255,255,255,${.1 + rnd() * .16})`; g.beginPath(); g.ellipse(rnd() * S, y0 + h * (.2 + rnd() * .3), 3 + rnd() * 9, 1 + rnd() * 1.6, 0, 0, TAU); g.fill(); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${.08 + rnd() * .12})`; g.beginPath(); g.arc(rnd() * S, y0 + rnd() * h, .8 + rnd() * 1.8, 0, TAU); g.fill(); }
      if (type === 'n') for (let i = 0; i < 22; i++) { const x = 14 + rnd() * (S - 28), yy = y0 + h * (.3 + rnd() * .4), a = rnd() * 3; g.fillStyle = '#E3C48C'; g.beginPath(); g.ellipse(x, yy, 11, 7, a, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(x - 2, yy - 2, 5, 2, a, 0, TAU); g.fill(); }
    } else for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(0,0,0,${.012 + rnd() * .02})`; g.fillRect(0, y0 + rnd() * h, S, 1 + rnd() * 3); }
    g.restore();
  }
  g.fillStyle = coat; g.fillRect(0, 0, S, 32); g.fillRect(S - 26, 0, 26, S);
  if (top !== coat) { g.fillStyle = top; g.fillRect(0, 0, S, 12); g.fillRect(S - 9, 0, 9, 60); }
  const ao = g.createLinearGradient(0, 0, 0, S); ao.addColorStop(0, 'rgba(0,0,0,0)'); ao.addColorStop(1, 'rgba(0,0,0,.14)'); g.fillStyle = ao; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------- корпус, глазурь, бортик ----------
function bodyGeo(r, h) {   // фаски вместо острых рёбер — иначе свет ложится неправдоподобно
  const e = .05, p = [V2(0, 0), V2(r - .012, 0), V2(r, .012), V2(r, h * .5), V2(r, h - e)];
  for (let i = 1; i <= 6; i++) { const a = i / 6 * Math.PI / 2; p.push(V2(r - e + Math.cos(a) * e, h - e + Math.sin(a) * e)); }
  p.push(V2(r * .5, h), V2(0, h)); return new THREE.LatheGeometry(p, 128);
}
function glazeGeo(r, h, seed, k) {   // глазурь: зеркало сверху и «шторка» с каплями разной длины
  const rnd = rng(seed), N = Math.round(r * 9) + 3, D = [];
  for (let i = 0; i < N; i++) D.push({ a: (i + .5 + (rnd() - .5) * .6) / N * TAU, L: (rnd() < .36 ? .36 + rnd() * .26 : .1 + rnd() * .2) * k, w: (.042 + rnd() * .022) / r });
  // капля — столбик с круглым низом: по бокам ровная, внизу полукруг
  const t0 = .026, drip = a => { let L = 0, d = 0; for (const q of D) { let x = Math.abs(a - q.a); x = Math.min(x, TAU - x) / q.w; if (x >= 1) continue; const c = Math.sqrt(1 - x * x), len = Math.max(0, q.L - q.w * r * (1 - c)); if (len > L) L = len; if (c > d) d = c; } return [L, d]; };
  const side = surf(18, 720, (u, v) => {
    const a = u * TAU, [L, d] = drip(a), len = .035 + L; let rad, y;
    if (v < .18) { const s = v / .18; rad = r - .09 + s * .1; y = h + t0 * (1 - .5 * s * s); }
    else { const s = (v - .18) / .82, th = (.01 + .034 * d) * (.6 + .5 * Math.sin(Math.PI * Math.min(1, s * 1.02)) ** .5); rad = r + th; y = h - len * s; }
    return [Math.sin(a) * rad, y, Math.cos(a) * rad];
  });
  const top = new THREE.LatheGeometry([V2(0, h + t0), V2(r * .5, h + t0), V2(r - .08, h + t0)], 96); top.deleteAttribute('uv');
  return mergeGeometries([side, top]);
}
function ringOf(geo, material, radius, y, step, scale = 1, skip = null) {
  const n = Math.max(6, Math.round(TAU * radius / step)), im = new THREE.InstancedMesh(geo, material, n), o = new THREE.Object3D(); let k = 0;
  for (let i = 0; i < n; i++) { const a = i / n * TAU; if (skip && skip(a)) continue; o.position.copy(polar(a, radius, y)); o.rotation.y = a; o.scale.setScalar(scale); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); }
  im.count = k; im.castShadow = im.receiveShadow = true; return im;
}

// ---------- декор ----------
const fib = (n, f) => { const out = []; for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; out.push(f(Math.cos(a) * r, y, Math.sin(a) * r, i)); } return out; };
const RASP = shared(mergeGeometries(fib(64, (x, y, z) => { const g = SPH_LO.clone(); g.scale(.021, .021, .021); const k = y > 0 ? 1 - y * .28 : 1; g.translate(x * .058 * k, y * .066 + .07, z * .058 * k); return g; }).filter((_, i) => i > 2)));
const STRAW = shared(new THREE.LatheGeometry([V2(0, 0), V2(.035, .006), V2(.075, .04), V2(.102, .1), V2(.106, .15), V2(.092, .2), V2(.06, .235), V2(.02, .248), V2(0, .25)], 28));
const SEEDS = shared(mergeGeometries(fib(90, (x, y, z) => { const t = (y + 1) / 2, rr = [0, .075, .104, .1, .06, 0][Math.min(4, Math.floor(t * 5))], r2 = [0, .075, .104, .1, .06, 0][Math.min(5, Math.floor(t * 5) + 1)], rad = lerp(rr, r2, t * 5 % 1) + .001, l = Math.hypot(x, z) || 1; const g = SPH_LO.clone(); g.scale(.0052, .0075, .0035); g.rotateY(Math.atan2(x, z)); g.translate(x / l * rad, .012 + t * .225, z / l * rad); return g; })));
const LEAF = shared(surf(6, 5, (u, v) => { const w = Math.sin(v * Math.PI) * .028 * (1 - v * .3), x = (u - .5) * 2 * w; return [x, .012 - v * v * .03 + Math.abs(x) * .25, v * .085]; }, false));
function strawberry(rnd) {
  const g = new THREE.Group(); g.add(mesh(STRAW, named(phys('#C2172F', { roughness: .3, clearcoat: .75, clearcoatRoughness: .25 }), 'straw')), mesh(SEEDS, named(phys('#E8C76A', { roughness: .5 }), 'seed'), false));
  const lm = named(phys('#4F8A3C', { roughness: .65, side: THREE.DoubleSide }), 'leaf'); for (let i = 0; i < 6; i++) { const l = mesh(LEAF, lm, false); l.position.y = .245; l.rotation.y = i / 6 * TAU + rnd(); g.add(l); }
  const o = new THREE.Group(); o.add(g); g.rotation.set(1.05 + rnd() * .3, 0, 0); g.position.set(0, .1, -.1); o.rotation.y = rnd() * TAU; return o;
}
function raspberry(rnd) { const m = mesh(RASP, named(phys('#C8274F', { roughness: .36, clearcoat: .35, sheen: .5, sheenColor: new THREE.Color('#FFB3C6') }), 'rasp')); m.rotation.set((rnd() - .5) * .5, rnd() * TAU, (rnd() - .5) * .5); return m; }
function blueberries(rnd) {
  const g = new THREE.Group(), mt = named(phys('#2A3766', { roughness: .62, sheen: .9, sheenRoughness: .4, sheenColor: new THREE.Color('#9FB1E6') }), 'blue'), cr = named(phys('#161C38', { roughness: .8 }), 'bluecrown');
  for (let i = 0; i < 3; i++) { const b = new THREE.Group(), s = ball(mt, .054); s.scale.y = .049; b.add(s); const c = mesh(new THREE.TorusGeometry(.016, .006, 6, 5), cr, false); c.rotation.x = Math.PI / 2; c.position.y = .047; b.add(c);
    b.position.set(Math.cos(i * 2.1) * .07, .05, Math.sin(i * 2.1) * .07); b.rotation.set((rnd() - .5) * 1.2, rnd() * 6, (rnd() - .5) * 1.2); g.add(b); }
  return g;
}
const PETAL = shared(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * .95, Math.PI * .12, Math.PI * .5));
function rose(color, rnd, size = 1) {   // лепестки по спирали: в центре сомкнуты, к краю раскрываются
  const g = new THREE.Group(), mt = named(phys(color, { roughness: .62, sheen: .7, sheenRoughness: .5, sheenColor: new THREE.Color('#fff'), side: THREE.DoubleSide }), 'petal');
  for (let i = 0; i < 15; i++) { const p = mesh(PETAL, mt, i > 8), t = i / 14, s = lerp(.03, .074, t), a = i * 2.4 + rnd() * .3; p.scale.set(s * 1.05, s * lerp(1.5, 1, t), s);
    const h = new THREE.Group(); h.add(p); p.rotation.y = -Math.PI / 2 - Math.PI * .475; p.position.set(0, lerp(.012, .0, t), -lerp(.004, .045, t)); p.rotation.x = -lerp(.02, .62, t * t); h.rotation.y = a; g.add(h); }
  const lm = named(phys('#7FA36B', { roughness: .7, side: THREE.DoubleSide }), 'leaf'); for (let i = 0; i < 2; i++) { const l = mesh(LEAF, lm, false); l.scale.setScalar(1.5); l.position.y = .012; l.rotation.y = rnd() * TAU; g.add(l); }
  g.scale.setScalar(1.25 * size); g.rotation.set((rnd() - .5) * .35, rnd() * TAU, (rnd() - .5) * .35); return g;
}
const SHELL = shared((() => { const g = new THREE.LatheGeometry([V2(0, 0), V2(.098, 0), V2(.116, .008), V2(.121, .02), V2(.114, .03), V2(.117, .042), V2(.108, .064), V2(.08, .084), V2(.04, .094), V2(0, .096)], 48), p = g.attributes.position, rnd = rng(5);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > .004 && y < .032) { const k = 1 + (rnd() - .5) * .07; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); p.setY(i, y + (rnd() - .5) * .004); } } g.computeVertexNormals(); return g; })());
function macaron(color, rnd) {
  const o = new THREE.Group(), g = new THREE.Group(), sm = named(phys(color, { roughness: .7, sheen: .3 }), 'shell');
  const a = mesh(SHELL, sm); a.position.y = .016; const b = mesh(SHELL, sm); b.rotation.x = Math.PI; b.position.y = -.016;
  const f = mesh(new THREE.LatheGeometry([V2(0, -.02), V2(.1, -.02), V2(.108, 0), V2(.1, .02), V2(0, .02)], 32), named(phys('#FFF4E4', { roughness: .55 }), 'mfill'), false);
  g.add(a, b, f); g.rotation.z = 1.16; g.position.y = .118; o.add(g); o.rotation.y = rnd() * TAU; return o;
}
function chocoBall(isGold, rnd, r = .095) {
  const g = new THREE.Group(); g.add(ball(isGold ? named(goldMat(), 'gold') : named(phys('#2F170E', { roughness: .18, clearcoat: 1, clearcoatRoughness: .1 }), 'choco'), r));
  if (!isGold) { const gm = named(goldMat(), 'gold'); gm.side = THREE.DoubleSide; for (let i = 0; i < 4; i++) { const f = mesh(new THREE.CircleGeometry(.014 + rnd() * .014, 5), gm, false), d = V3(rnd() - .5, .5 + rnd(), rnd() - .5).normalize(); f.position.copy(d.clone().multiplyScalar(r * 1.012)); f.lookAt(d.multiplyScalar(2)); g.add(f); } }
  g.position.y = r; return g;
}
const FLAME = shared(new THREE.LatheGeometry([V2(0, 0), V2(.012, .008), V2(.017, .024), V2(.012, .046), V2(.004, .066), V2(0, .074)], 12));
function candle(color, flames) {
  const g = new THREE.Group(); const c = mesh(new THREE.CylinderGeometry(.013, .016, .38, 12), named(phys(color, { roughness: .45, clearcoat: .3 }), 'candle')); c.position.y = .19; g.add(c);
  const w = mesh(new THREE.CylinderGeometry(.0025, .0025, .025, 5), named(phys('#2B2020'), 'wick'), false); w.position.y = .39; g.add(w);
  const f = new THREE.Mesh(FLAME, named(new THREE.MeshBasicMaterial({ color: '#FFD98A', toneMapped: false }), 'flame')); f.position.y = .395;
  const halo = named(new THREE.Mesh(FLAME, new THREE.MeshBasicMaterial({ color: '#FF9A3C', transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), 'halo'); halo.scale.setScalar(1.9); halo.position.y = -.012; f.add(halo);
  g.add(f); flames.push(f); return g;
}
function sprinkles(R, y, count, seed) {
  const rnd = rng(seed), im = new THREE.InstancedMesh(SPH_LO, named(goldMat(), 'gold'), count), o = new THREE.Object3D(); let n = 0;
  for (let i = 0; i < count * 6 && n < count; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * R; o.position.copy(polar(a, r, y)); if (o.position.z > -.16 * R && r < R * .86) continue; if (inWedge(a, .1)) continue;
    const s = .009 + rnd() * .013; o.scale.set(s, s * (rnd() < .35 ? .3 : 1), s * (.6 + rnd() * .8)); o.rotation.y = rnd() * 6; o.updateMatrix(); im.setMatrixAt(n++, o.matrix); }
  im.count = n; im.castShadow = true; return im;
}
const PASTEL = ['#FFFDF8', '#F4BFCB', '#D7BDEE', '#F8DFA6'];
// бордюр: низкая розочка из жгута крема (насадка «звезда»)
const ROSETTE = shared(surf(72, 12, (u, v) => {
  const ph = v * TAU * 1.8, R = lerp(.08, 0, Math.pow(v, 1.1)), y = lerp(.03, .09, Math.pow(v, .85)), rho = lerp(.036, .02, v), ps = u * TAU, m = 1 + .22 * Math.cos(5 * ps);
  const rad = R + Math.cos(ps) * rho * m; return [Math.cos(ph) * rad, y + Math.sin(ps) * rho * m, Math.sin(ph) * rad];
}));
function mint(rnd) { const g = new THREE.Group(), lm = named(phys('#5C9A4A', { roughness: .6, side: THREE.DoubleSide }), 'leaf'); for (let i = 0; i < 2; i++) { const l = mesh(LEAF, lm, false); l.scale.setScalar(2.3); l.rotation.set(-.5, i * 2.2 + rnd() * 2, 0); l.position.y = .03; g.add(l); } return g; }
// у каждого вида декора своё место на торте, поэтому любые сочетания складываются без наложений; перед тортом остаётся место под надпись
function topDecor(R, y, sel, flames) {
  const g = new THREE.Group(), s = clamp(R / .95, .62, 1.05) * 1.5, has = k => sel.includes(k);
  const zone = (name, items) => { const z = new THREE.Group(); z.name = 'decor_' + name; items.forEach(([obj, a, rr, sc]) => { const o = new THREE.Group(); o.add(obj); o.scale.setScalar(s * sc); o.position.copy(polar(a, R * rr, y)); z.add(o); }); g.add(z); };
  if (has('berries')) { const r = rng(11); zone('berries', [[strawberry(r), 3.78, .7, 1], [strawberry(r), 4.32, .6, .9], [strawberry(r), 3.55, .86, .85], [raspberry(r), 4.02, .5, 1], [raspberry(r), 3.5, .5, .95], [raspberry(r), 4.56, .8, .9], [blueberries(r), 3.96, .84, 1], [blueberries(r), 4.26, .38, .9], [mint(r), 4.12, .7, 1], [mint(r), 3.64, .62, .9]]); }
  if (has('flowers')) { const r = rng(12); zone('flowers', [[rose(PASTEL[1], r, 1.35), 2.3, .68, 1], [rose(PASTEL[0], r, 1.05), 1.86, .74, 1], [rose(PASTEL[2], r, .95), 2.62, .5, 1], [rose(PASTEL[0], r, .7), 2.06, .44, 1]]); }
  if (has('macarons')) { const r = rng(13); zone('macarons', [[macaron(PASTEL[2], r), 3.0, .74, 1], [macaron(PASTEL[1], r), 3.3, .68, 1], [macaron(PASTEL[3], r), 3.14, .5, .9]]); }
  if (has('choco')) { const r = rng(14); zone('choco', [[chocoBall(false, r, .1), 2.86, .3, 1], [chocoBall(true, r, .075), 3.32, .25, 1], [chocoBall(false, r, .08), 3.68, .33, 1], [chocoBall(true, r, .06), 2.5, .3, 1]]); }
  if (has('gold')) { const sp = sprinkles(R * .95, y + .006, 120, 9); sp.name = 'decor_gold'; g.add(sp); }
  if (has('candles')) zone('candles', [2.4, 2.77, 3.14, 3.51, 3.88].map((a, i) => [candle(PASTEL[i % 4], flames), a, .9, .64]));
  return g;
}
function textMesh(text, R, y, color, cut, font) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const words = text.trim().split(/\s+/); let lines = [text.trim()];
  if (text.length > 13 && words.length > 1) { let best = 1, diff = 1e9; for (let i = 1; i < words.length; i++) { const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length); if (d < diff) { diff = d; best = i; } } lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')]; }
  let size = lines.length > 1 ? 170 : 210; const f = () => { g.font = `italic 600 ${size}px ${font}`; };
  f(); while (size > 50 && Math.max(...lines.map(l => g.measureText(l).width)) > 960) { size -= 8; f(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const draw = (dx, dy, style) => { g.fillStyle = style; lines.forEach((l, i) => g.fillText(l, 512 + dx, 256 + dy + (i - (lines.length - 1) / 2) * size * 1.02)); };
  draw(2.5, 4, 'rgba(0,0,0,.22)'); draw(0, 0, color); draw(-1.2, -1.6, luminance(color) > .5 ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.14)'); draw(0, 0, color);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(R * (cut ? 1.02 : 1.3), R * (cut ? .51 : .65)), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(cut ? -R * .3 : 0, y + .005, R * (cut ? .12 : .22)); m.renderOrder = 2; return m;
}
function cupcake(coat, sponge, sel, i, rnd, flames, cream = creamMat) {
  const g = new THREE.Group(), paper = named(phys('#F6EEE4', { roughness: .9, side: THREE.DoubleSide }), 'paper'), put = (m, name) => { m.name = name; g.add(m); return m; };
  put(mesh(PLEATS, paper), 'paper'); const base = put(mesh(new THREE.CircleGeometry(.19, 24), paper, false), 'paper'); base.rotation.x = Math.PI / 2;
  const top = put(mesh(SPH, named(phys(sponge, { roughness: .95 }), 'sponge')), 'sponge'); top.scale.set(.262, .075, .262); top.position.y = .305;
  const sw = put(mesh(SWIRL, named(cream(coat, { side: THREE.DoubleSide, normalScale: V2(.15, .15) }), 'frost')), 'frost'); sw.rotation.y = rnd() * TAU;
  const topping = (kind, make, sc) => { if (!sel.includes(kind)) return; const o = new THREE.Group(); o.name = 'decor_' + kind; o.add(make()); o.scale.setScalar(sc); o.position.y = .665; g.add(o); };
  if (i % 3 === 0) topping('berries', () => (i ? strawberry(rnd) : raspberry(rnd)), i ? .7 : 1.1);
  if (i % 3 === 1) topping('flowers', () => rose(PASTEL[i % 3], rnd, .85), 1);
  if (i === 2) topping('macarons', () => macaron(PASTEL[2], rnd), .62);
  if (i === 5) topping('choco', () => chocoBall(false, rnd, .07), 1);
  if (sel.includes('gold')) { const sp = sprinkles(.15, .5, 14, 11 + i); sp.name = 'decor_gold'; g.add(sp); }
  if (sel.includes('candles')) { const o = new THREE.Group(); o.name = 'decor_candles'; const c = candle(PASTEL[i % 4], flames); c.scale.setScalar(.6); c.position.set(0, .6, -.06); o.add(c); g.add(o); }
  return g;
}

// собирает торт по выбору гостя. wrapCake / wrapSlice добавляют материалам отсечение для разреза; plain — без разреза, для выгрузки форм в Blender
function assemble(st, opt = {}) {
  const g = new THREE.Group(), flames = [], y0 = 1, seed = 3 + st.tiers, topColor = st.drip || st.coat, ink = luminance(topColor) > .55 ? '#4A2318' : '#FFF4E2';
  const pipeColor = luminance(st.coat) > .82 ? '#FFFFFF' : '#FFF9F0', cream = (c, o) => creamMat(c, opt.plain ? Object.assign({ normalMap: null }, o) : o);
  const out = { group: g, flames, slice: null, sliceGoal: V3(), topH: 2, standScale: 1, top: null };
  if (st.kind === 'cup') {
    const n = opt.plain ? 6 : clamp(st.qty, 1, 7), rnd = rng(9), sponge = st.layers[0][1];
    for (let i = 0; i < n; i++) { const c = cupcake(st.coat, sponge, st.decor, i, rnd, flames, cream); c.name = 'cup' + i; if (n > 1) c.position.copy(i === 0 && n === 7 ? V3() : polar((i + (n === 7 ? -1 : 0)) / (n === 7 ? 6 : n) * TAU + .26, n < 4 ? .5 : .95, 0)); c.position.y = y0; c.scale.setScalar(1.08); g.add(c); }
    out.topH = y0 + .95; out.top = { y: y0 + .7, r: 1.2 }; return out;
  }
  const bento = st.kind === 'bento', n = st.kind === 'wed' ? st.tiers : 1, R = bento ? [.72] : n === 1 ? [1.2] : n === 2 ? [1.32, .9] : [1.38, 1.0, .68], H = bento ? .62 : n === 1 ? 1.0 : .82;
  const cut = st.cut && n === 1 && !opt.plain, tex = cut ? sectionTexture(st.layers, st.coat, topColor) : null; out.standScale = bento ? .64 : 1; let y = bento ? .64 : y0;
  R.forEach((r, i) => {
    const isTop = i === n - 1, clipped = cut && isTop, T = new THREE.Group(); T.name = 'tier' + i; T.position.y = y; g.add(T);
    const parts = (wrap, target) => {   // всё, что лежит на ярусе и режется вместе с ним
      const add = (m, name) => { m.name = name; m.material.name = name; target.add(m); };
      add(mesh(bodyGeo(r, H), wrap(cream(st.coat))), 'coat');
      if (isTop && st.drip) add(mesh(glazeGeo(r, H, seed, Math.min(1, H / .95)), wrap(glazeMat(st.drip))), 'glaze');
      if (st.border) add(ringOf(ROSETTE, wrap(cream(pipeColor, { normalScale: V2(.1, .1), side: THREE.DoubleSide })), r - .125, H - .014 + (isTop && st.drip ? .026 : 0), .245, bento ? 1.0 : 1.3), 'border');
      if (st.kind === 'wed') add(ringOf(SPH, wrap(phys('#FFFDF8', { roughness: .18, clearcoat: 1 })), r + .03, .04, .085, .038), 'pearl');
    };
    if (!clipped) parts(m => m, T);
    else {
      parts(opt.wrapCake, T); out.slice = new THREE.Group(); parts(opt.wrapSlice, out.slice); T.add(out.slice);
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: .9, side: THREE.DoubleSide });
      const face = a => { const geo = new THREE.PlaneGeometry(r, H); geo.translate(r / 2, H / 2, 0); const m = mesh(geo, faceMat, false); m.rotation.y = a - Math.PI / 2; return m; };
      T.add(face(WEDGE[0]), face(WEDGE[1])); out.slice.add(face(WEDGE[0]), face(WEDGE[1])); out.sliceGoal.copy(polar((WEDGE[0] + WEDGE[1]) / 2, bento ? .26 : .38));
    }
    if (isTop) {
      const ty = H + (st.drip ? .028 : 0); out.top = { y: y + ty, r };
      T.add(topDecor(r - (st.border ? .2 : .06), ty, st.decor, flames));
      if (st.text && !opt.plain) T.add(textMesh(st.text, r, ty, ink, cut, st.font));
    } else if (st.decor.includes('flowers')) { const rnd = rng(40 + i), z = new THREE.Group(); z.name = 'decor_flowers'; [5.5, 5.95, .2].forEach((a, k) => { const f = rose(PASTEL[(i + k) % 3], rnd, 1.5); f.position.copy(polar(a - i * .5, (r + R[i + 1]) / 2 + .02, H)); z.add(f); }); T.add(z); }
    y += H;
  });
  out.topH = y; return out;
}
// формы для Blender: подставка и торт без разреза, все экземпляры превращены в обычные сетки
export function buildExport(st) {
  const a = assemble(st, { plain: true }), g = new THREE.Group(), stand = makeStand(); stand.scale.setScalar(a.standScale); stand.name = 'stand'; g.add(stand, a.group); g.updateMatrixWorld(true);
  const swap = []; g.traverse(o => { if (o.isInstancedMesh) swap.push(o); });
  for (const im of swap) { const parts = [], m = new THREE.Matrix4(); for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); const c = im.geometry.clone(); c.applyMatrix4(m); parts.push(c); } const flat = new THREE.Mesh(mergeGeometries(parts), im.material); flat.name = im.name; flat.position.copy(im.position); flat.rotation.copy(im.rotation); flat.scale.copy(im.scale); im.parent.add(flat); im.parent.remove(im); }
  g.traverse(o => { if (o.material) { o.material.normalMap = null; if (!o.material.name) o.material.name = 'misc'; } });
  return { group: g, meta: { top: a.top, topH: a.topH, standScale: a.standScale } };
}
function makeStand() {
  const stand = new THREE.Group(), porcelain = named(phys('#FDFBF7', { roughness: .16, clearcoat: 1, clearcoatRoughness: .12 }), 'porcelain');
  stand.add(mesh(new THREE.LatheGeometry([V2(0, 0), V2(.56, 0), V2(.59, .012), V2(.6, .03), V2(.56, .05), V2(.3, .1), V2(.15, .2), V2(.105, .36), V2(.1, .62), V2(.115, .74), V2(.2, .83), V2(.42, .89), V2(1.56, .925), V2(1.605, .935), V2(1.62, .955), V2(1.613, .98), V2(1.58, .998), V2(1.4, 1), V2(0, 1)], 128), porcelain));
  const rimG = mesh(new THREE.TorusGeometry(1.619, .013, 10, 128), named(goldMat(), 'gold'), false); rimG.rotation.x = Math.PI / 2; rimG.position.y = .957; const footG = rimG.clone(); footG.scale.setScalar(.369); footG.position.y = .03; stand.add(rimG, footG);
  return stand;
}

// ---------- студия ----------
function studioEnv(renderer) {   // окружение для отражений: мягкий свет сверху и слева, как в фотостудии
  const s = new THREE.Scene(), box = (w, h, d, x, y, z, hex, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  box(40, 22, 40, 0, 6, 0, '#B9ADC4', .32); box(18, .2, 18, 0, 10, 0, '#FFFFFF', 2.1); box(.2, 10, 14, -11, 5, 3, '#FFF3E2', 3.2); box(.2, 8, 10, 11, 4, -2, '#E2D2FF', 1.3); box(14, 8, .2, 0, 4, 12, '#FFFFFF', .7); box(40, .2, 40, 0, -4.9, 0, '#F2E9E0', .55);
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, .03).texture; pm.dispose(); return t;
}
export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .96; renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); try { scene.environment = studioEnv(renderer); } catch (e) { scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture; }
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 80);
  const key = new THREE.DirectionalLight('#FFF2E0', 1.7); key.position.set(-4.5, 8, 5.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3.6, right: 3.6, top: 4.6, bottom: -2.2, near: 1, far: 26 }); key.shadow.bias = -.0003; key.shadow.normalBias = .018; key.shadow.radius = 7;
  const rim = new THREE.DirectionalLight('#E6D6FF', .55); rim.position.set(5, 4, -5); scene.add(key, rim, new THREE.HemisphereLight('#FFFFFF', '#CDBBD8', .22));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: .2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const blobC = document.createElement('canvas'); blobC.width = blobC.height = 128; { const g = blobC.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(40,20,50,.42)'); gr.addColorStop(.55, 'rgba(40,20,50,.14)'); gr.addColorStop(1, 'rgba(40,20,50,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blobC), transparent: true, depthWrite: false })); blob.rotation.x = -Math.PI / 2; blob.position.y = .004; scene.add(blob);
  // поворотная часть: подставка и торт
  const turn = new THREE.Group(); scene.add(turn);
  const stand = makeStand();
  const root = new THREE.Group(); turn.add(stand, root);
  // разрез: плоскости отсечения в осях торта, каждый кадр переводятся в мировые
  const n0 = V3(Math.cos(WEDGE[0]), 0, -Math.sin(WEDGE[0])), n1 = V3(-Math.cos(WEDGE[1]), 0, Math.sin(WEDGE[1]));
  const LOCAL = { keep: [new THREE.Plane(n0.clone(), 0), new THREE.Plane(n1.clone(), 0)], drop: [new THREE.Plane(n0.clone().negate(), 0), new THREE.Plane(n1.clone().negate(), 0)] };
  const cakeP = [new THREE.Plane(), new THREE.Plane()], sliceP = [new THREE.Plane(), new THREE.Plane()];
  const clipCake = m => { m.clippingPlanes = cakeP; m.clipIntersection = true; m.clipShadows = true; return m; }, clipSlice = m => { m.clippingPlanes = sliceP; m.clipIntersection = false; m.clipShadows = true; return m; };
  const ONE = V3(1, 1, 1), sliceGoal = V3(); let slice = null, flames = [], last = null, raf = 0, running = true;
  let angle = -.55, vel = 0, auto = true, idle = 0, goalAngle = null, elev = .2, goalElev = .2, dist = 12, goalDist = 12, topH = 2, drag = null;
  const GROUND = .72;   // где на экране низ подставки: 0 — середина кадра, 1 — нижний край (на фото там мраморная стойка)
  function fit() { const tanF = Math.tan(camera.fov * Math.PI / 360), yT = canvas.clientHeight > 560 ? .1 : .44; goalDist = Math.max(1.64 * stand.scale.x * 1.3 / (tanF * camera.aspect), topH * Math.cos(goalElev) / ((yT + GROUND) * tanF)); }

  function clear() { root.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); root.clear(); slice = null; flames = []; }
  function update(st) {
    last = st; clear();
    const a = assemble(st, { wrapCake: clipCake, wrapSlice: clipSlice }); root.add(a.group); slice = a.slice; sliceGoal.copy(a.sliceGoal); flames = a.flames; stand.scale.setScalar(a.standScale);
    topH = a.topH + (st.decor.includes('candles') ? .5 : .3); root.scale.setScalar(.92); fit();
    blob.scale.setScalar(stand.scale.x);
  }
  function loop(now) { raf = running ? requestAnimationFrame(loop) : 0; frame(now); }
  function frame(now) {
    if (goalAngle !== null) { angle += (goalAngle - angle) * .09; if (Math.abs(goalAngle - angle) < .004) goalAngle = null; }
    else if (!drag) { angle += vel; vel *= .93; if (auto) angle += .0028; else if (idle && now - idle > 5000) auto = true; }
    elev += (goalElev - elev) * .08; dist += (goalDist - dist) * .08;
    const tanF = Math.tan(camera.fov * Math.PI / 360), look = GROUND * tanF * dist / (Math.cos(elev) + GROUND * tanF * Math.sin(elev));
    turn.rotation.y = angle; root.scale.lerp(ONE, .14); if (slice) slice.position.lerp(sliceGoal, .07);
    flames.forEach((f, i) => { const k = 1 + Math.sin(now * .012 + i * 2.1) * .09 + Math.sin(now * .031 + i) * .05; f.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k)); });
    camera.position.set(0, look + Math.sin(elev) * dist, Math.cos(elev) * dist); camera.lookAt(0, look, 0);
    turn.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) { cakeP[i].copy(LOCAL.drop[i]).applyMatrix4(turn.matrixWorld); if (slice) sliceP[i].copy(LOCAL.keep[i]).applyMatrix4(slice.matrixWorld); }
    renderer.render(scene, camera);
  }
  // вращение пальцем или мышью; по вертикали страница прокручивается как обычно
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; vel = 0; auto = false; goalAngle = null; idle = 0; canvas.setPointerCapture(e.pointerId); canvas.dispatchEvent(new CustomEvent('touched')); });
  canvas.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; angle += dx * .0085; vel = dx * .0085; if (e.pointerType === 'mouse') goalElev = clamp(goalElev + dy * .004, .12, .7); fit(); });
  const release = () => { if (drag) { drag = null; idle = performance.now(); } };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < .8 ? 32 : 26; camera.updateProjectionMatrix(); if (last) { const a = angle; update(last); angle = a; } }
  new ResizeObserver(resize).observe(canvas); resize();
  const wake = on => { running = on; if (on && !raf) raf = requestAnimationFrame(loop); };
  new IntersectionObserver(es => wake(es[0].isIntersecting && !document.hidden)).observe(canvas);
  document.addEventListener('visibilitychange', () => wake(!document.hidden));
  raf = requestAnimationFrame(loop);
  return {
    update, redraw() { if (last) update(last); },
    // развернуть торт надписью к зрителю и посмотреть на него сверху (когда гость печатает надпись)
    faceFront() { auto = false; vel = 0; idle = performance.now() + 4000; goalAngle = Math.round(angle / TAU) * TAU + .1; goalElev = .6; fit(); },
    // картинка торта вместе с фоном — чтобы сохранить или отправить кондитеру
    snapshot(bg) {
      root.scale.copy(ONE); if (slice) slice.position.copy(sliceGoal); frame(performance.now());
      const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const g = c.getContext('2d');
      if (bg && bg.complete && bg.naturalWidth) { const k = Math.max(c.width / bg.naturalWidth, c.height / bg.naturalHeight), w = bg.naturalWidth * k, h = bg.naturalHeight * k; g.drawImage(bg, (c.width - w) / 2, c.height - h, w, h); }
      else { const gr = g.createLinearGradient(0, 0, 0, c.height); gr.addColorStop(0, '#EFE4F6'); gr.addColorStop(1, '#F8F1EC'); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); }
      g.drawImage(canvas, 0, 0); return c;
    }
  };
}
