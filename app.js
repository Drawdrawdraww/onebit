import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCreasedNormals, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = s => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const smooth = t => t * t * (3 - 2 * t);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- parts: exploded offsets follow each part's real insertion direction ---------- */
const WIRES = ['wires', 'wire 1', 'wire 2', 'wire 3', 'wire 4', 'wire 5'];
const PARTS = {
  'housing':            { bom: 4,  name: 'Housing',         ex: [0, 0, 0],      edge: 28 },
  'screen cover':       { bom: 8,  name: 'Screen cover',    ex: [0, 0, 36],     edge: 28 },
  'oled':               { bom: 3,  name: 'OLED 1.3″',       ex: [0, 22, -28],   edge: 30 },
  'washers (optional)': { bom: 2,  name: 'Printed washers', ex: [0, 22, -40],   edge: 30 },
  'scereen crewes':     { bom: 5,  name: 'Screws 3×5',      ex: [0, 22, -50],   edge: 35 },
  'bouton':             { bom: 6,  name: 'Button',          ex: [0, -6, -34],   edge: 28 },
  'buzzer':             { bom: 18, name: 'Passive buzzer',  ex: [0, -26, -48],  edge: 35 },
  'esp32':              { bom: 9,  name: 'ESP32‑S3 Zero',   ex: [0, 2, -72],    edge: 45 },
  'cover':              { bom: 7,  name: 'Cover',           ex: [0, 72, 0],     edge: 28 },
  'cover screw':        { bom: 1,  name: 'Screw 3×8',       ex: [0, 126, 0],    edge: 35 },
  'USB cable':          {          name: 'USB‑C cable',     ex: [44, 0, 0],     edge: 40 },
};
WIRES.forEach(w => PARTS[w] = { ex: [0, 0, 0], edge: 90, wire: true });
PARTS.wires.bom = 10; PARTS.wires.name = 'Wires ×8';
// assembly: each part travels along its path (offsets, last = in place) between t0 and t1, in step units 0..5.3
const ASM = {
  'housing':            { show: 0,   path: [[0, 0, 0]], t: [0, 0] },
  'screen cover':       { show: 0,   path: [[0, 0, 32], [0, 0, 0]], t: [.12, .9] },
  'oled':               { show: 1,   path: [[0, 21, -21], [0, 0, -4], [0, 0, 0]], t: [1.08, 1.55] },
  'washers (optional)': { show: 1.5, path: [[0, 0, -14], [0, 0, 0]], t: [1.55, 1.75] },
  'scereen crewes':     { show: 1.6, path: [[0, 0, -26], [0, 0, 0]], t: [1.7, 1.95] },
  'bouton':             { show: 2,   path: [[0, 30, -18], [0, 0, -18], [0, 0, 0]], t: [2.04, 2.4] },
  'buzzer':             { show: 2.3, path: [[0, 20, -20], [0, 0, 0]], t: [2.42, 2.62] },
  'esp32':              { show: 2.4, path: [[0, 28, -28], [0, 0, 0]], t: [2.55, 2.82] },
  'cover':              { show: 3,   path: [[0, 50, 0], [0, 0, 0]], t: [3.1, 3.9] },
  'cover screw':        { show: 4,   path: [[0, 34, 0], [0, 0, 0]], t: [4.08, 5.15], spin: 1 },
};
WIRES.forEach(w => ASM[w] = { show: 2.82, path: [[0, 0, 0]], t: [0, 0] });
// camera through the assembly: [step, ry, rx, zoom]
const CAMK = [[0, -.95, .3, 1.15], [.95, -.95, .3, 1.15], [1.05, 2.5, .4, 1.1], [1.98, 2.5, .4, 1.1], [2.04, 2.45, .36, 1.1], [2.98, 2.45, .36, 1.1], [3.05, 2.55, .3, 1.3], [3.96, 2.55, .3, 1.3], [4.05, 2.75, .78, .85], [5.3, 2.75, .78, .85]];
const LIST = Object.entries(PARTS).filter(([, p]) => p.bom !== undefined).sort((a, b) => a[1].bom - b[1].bom);

const STEPS = [
  { t: 'Slide the screen cover in.', p: 'The screen cover slides in from the front, toward the back, until its tracks lock onto the housing.' },
  { t: 'Mount the OLED.', p: 'The OLED goes in from the back, behind the screen window. Two printed washers and two 3×5 screws hold it to the screen cover.' },
  { t: 'Fit the button, buzzer and ESP32.', p: 'The button slides in from the back: its square body fits into the square socket behind the front hole. The buzzer and the ESP32‑S3 sit in their pockets, then the wires plug onto the ESP32’s pins.' },
  { t: 'Slide the cover down.', p: 'The cover slides down the back of the housing along its tracks.', note: 'Cover, screen cover and housing lock together through interlocking slide tracks.' },
  { t: 'One screw locks it.', p: 'A single 3×8 screw goes down through the back of the cover. That is the whole build.' },
];
const FEATS = [
  { t: 'Flash once.', p: 'Plug in USB‑C and flash the firmware a single time. From then on, every update arrives over Wi‑Fi.', li: ['USB‑C for power and the first flash', 'No battery: it runs from the cable'], play: [['faces', 591, 635]], usb: 1 },
  { t: 'Updates over the air.', p: 'Every change pushed to GitHub is built automatically. Within about a minute OneBit sees the new build, installs it and restarts on it.', li: ['Installs on the faces or the menu, never during a game', 'A new build is on trial: if it crashes three times, OneBit rolls back by itself', 'Wi‑Fi password and token stay on the device'], play: [['ota'], ['boot']] },
  { t: 'Sixteen moods.', p: 'Between games OneBit is a desk companion. One press changes its face, a hold opens the game list.', li: ['16 animated expressions', 'Every appearance is slightly different'], play: [['faces', 591, 726], ['faces', 0, 590]] },
  { t: 'Three games, one button.', p: 'Every game is built around a single press, a double press and a hold.', li: ['DEAD END: first-person zombie survival', 'PARKOUR: a rooftop runner with tricks', 'SPACE RUN: a shooter in deep space'], play: [['list', 18, 92], ['de'], ['list', 50, 70], ['pk', 0, 128], ['list', 76, 96], ['sp']] },
];
const LINKS = [
  { t: 'Hold 3D LINK.', p: '3D LINK sits in the game list, after the games. A hold opens it.', oled: ['list', 95, 117], phone: 'none' },
  { t: 'OneBit makes its own Wi‑Fi.', p: 'With no home network around, OneBit starts a hotspot. Its password is unique to each device.', oled: ['link', 0, 44], phone: 'none' },
  { t: 'Scan to join.', p: 'Step 1 of 2: the QR code holds the hotspot name and its password. The phone joins in one tap.', oled: ['link', 45, 74], phone: 'scan' },
  { t: 'Scan to open the page.', p: 'Step 2 of 2: a second QR code opens OneBit’s own page. Everything comes from OneBit itself, no internet needed.', oled: ['link', 75, 104], phone: 'start' },
  { t: 'Play in 3D.', p: 'The phone shows the 3D game list and the button chooses. The game still runs on OneBit; the phone only draws it, and the OLED becomes a face that reacts.', oled: ['link', 105, 164], oled2: ['ph0'], phone: 'menu' },
];
const GAMES = [
  { k: 'de', img: 'de', t: 'DEAD END', p: 'First-person zombie survival. On the phone: a street at dusk with lights, fog, blood and two weapons. Zombies, waves and score all come from OneBit.' },
  { k: 'pk', img: 'pk', t: 'PARKOUR', p: 'A rooftop runner: jump, roll and chain tricks with one button. On the phone it becomes a neon city.' },
  { k: 'sp', img: 'sr', t: 'SPACE RUN', p: 'A shooter in deep space: press to steer, hold to fire. On the phone, a pixel-art galaxy in its own “Dither Dusk” look.' },
];
const BOM = [[1, 'Screw 3×8', 1], [2, 'Printed washers', 2], [3, 'OLED 1.3″ (I²C)', 1], [4, 'Housing, printed', 1], [5, 'Screws 3×5', 2], [6, 'Button', 1], [7, 'Cover, printed', 1], [8, 'Screen cover, printed', 1], [9, 'ESP32‑S3 Zero', 1], ['10–17', 'Wires, see below', 8], [18, 'Passive buzzer', 1]];
const WIRING = [
  [10, 'Buzzer GND', 'Buzzer → GND', 61, '#e0c021'], [11, 'OLED GND', 'OLED → GND', 31, '#d8342a'],
  [12, 'Buzzer signal', 'Buzzer → pin 05', 53, '#e0c021'], [13, 'Button signal', 'Button → pin 04', 43, '#e67a1e'],
  [14, 'SCL', 'OLED SCL → pin 02', 20, '#d8342a'], [15, 'SDA', 'OLED SDA → pin 02', 20, '#1e8c6c'],
  [16, 'VCC', 'OLED VCC → 3V3', 26, '#1e8c6c'], [17, 'Button GND', 'Button → GND', 34, '#e0c021'],
];

const card = (o, i, num) => `<div class="feat"><h2>${num ? `<span>${i + 1}</span> ` : ''}${o.t}</h2><p>${o.p}</p>${o.note ? `<p class="note">${o.note}</p>` : ''}${o.li ? `<ul>${o.li.map(l => `<li>${l}</li>`).join('')}</ul>` : ''}${o.img ? `<div class="photos">${o.img.map(f => `<img src="assets/${f}" alt="Real parts, step ${i + 1}" loading="lazy">`).join('')}</div>` : ''}</div>`;
$('#partlist').innerHTML = LIST.map(([k, p]) => `<li data-k="${k}"><b>${p.bom === 10 ? '10–17' : p.bom}</b>${p.name}</li>`).join('');
$('#steps').innerHTML = STEPS.map((s, i) => card(s, i, true).replace('class="feat"', 'class="step"')).join('');
$('#feats').innerHTML = FEATS.map((f, i) => card(f, i)).join('');
$('#featdots').innerHTML = FEATS.map(() => '<i></i>').join('');
$('#links').innerHTML = LINKS.map((f, i) => card(f, i, true)).join('');
$('#linkdots').innerHTML = LINKS.map(() => '<i></i>').join('');
$('#gamelist').innerHTML = GAMES.map(g => `<article class="game"><div><h3>${g.t}</h3><p>${g.p}</p><div class="oledbox"><canvas width="128" height="64" data-seq="${g.k}"></canvas></div><p class="cap">On OneBit’s OLED</p></div><div><div class="land-phone"><video src="assets/phone/${g.k}.mp4" poster="assets/phone/${g.img}.jpg" muted loop playsinline preload="metadata" aria-label="${g.t} on a phone through 3D LINK"></video></div><p class="cap">On the phone, through 3D LINK</p></div></article>`).join('');
$('#bomrows').innerHTML = BOM.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('');
$('#wirerows').innerHTML = WIRING.map(w => `<tr><td>${w[0]}</td><td><span class="sw" style="background:${w[4]}"></span>${w[1]}</td><td>${w[2]}</td><td>${w[3]} mm</td></tr>`).join('');

/* ---------- directions ---------- */
const DIRS = {
  a: { bg: 0xffffff, surf: 0xffffff, line: 0x121316, hemi: [0xffffff, 0xcfcfcd, 2.7], dir: 1.0, shadow: [0x000000, .16], accent: 0xED3019 },
  b: { bg: 0x0e0f11, surf: 0x16171a, line: 0xe9e9e5, hemi: [0x9da3ad, 0x0e0f11, 1.3], dir: .55, shadow: [0xffffff, .05], accent: 0xff3b22 },
  c: { bg: 0xebeae6, surf: null, line: 0x15171c, hemi: [0xffffff, 0xbab7ae, 2.4], dir: 1.05, shadow: [0x000000, .18], accent: 0xED3019,
       col: { housing: 0x2f5fc4, cover: 0x2f5fc4, 'screen cover': 0xefebe1, bouton: 0xefebe1, oled: 0x1d3f93, esp32: 0x24397a, buzzer: 0x2b2b30, 'USB cable': 0x3b3c42, 'cover screw': 0xadb1b7, 'scereen crewes': 0xadb1b7, 'washers (optional)': 0xf4f2ea, wires: 0xe0c021, 'wire 1': 0xd8342a, 'wire 2': 0x1e8c6c, 'wire 3': 0x1e8c6c, 'wire 4': 0xe67a1e, 'wire 5': 0xe0c021 } },
};
let dir = matchMedia('(prefers-color-scheme: dark)').matches ? 'b' : 'a';   // light (A) or dark (B); the visitor's own system choice first
try { const saved = localStorage.getItem('onebit-dir'); if (saved === 'a' || saved === 'b') dir = saved; } catch (e) {}

/* ---------- OLED sprite sheets (recorded from the real firmware) ---------- */
const SEQ = { faces: 727, boot: 79, boot0: 79, ota: 71, list: 148, link: 165, de: 200, pk: 141, sp: 203, ph0: 188 };
const sheets = {};
for (const k in SEQ) { const im = new Image(); im.src = `assets/oled/${k}.png`; sheets[k] = im; }
function blit(ctx, seq, f, ox = 0, oy = 0, dx = 0, dy = 0) {
  const im = sheets[seq];
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!im || !im.complete || !im.naturalWidth) return;
  f = Math.max(0, Math.min(SEQ[seq] - 1, f | 0));
  ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, 128, 64); ctx.clip();
  ctx.drawImage(im, (f % 16) * 128, ((f / 16) | 0) * 64, 128, 64, ox + Math.round(dx), oy + Math.round(dy), 128, 64);
  ctx.restore();
}
const FACE_AT = [0, 46, 91, 136, 182, 227, 273, 318, 364, 409, 455, 500, 546, 591, 636, 682, 727], NORMAL = 13;
const faceClip = (e, t) => ['faces', FACE_AT[e] + Math.floor(t * 15) % (FACE_AT[e + 1] - FACE_AT[e])];
// a playlist: [[seq, from, to], ...] looped at 15 fps
function playAt(list, t) {
  const segs = list.map(([s, a = 0, b = SEQ[s] - 1]) => [s, a, b, b - a + 1]);
  const total = segs.reduce((n, s) => n + s[3], 0);
  let f = Math.floor(t * 15) % total;
  for (const s of segs) { if (f < s[3]) return [s[0], s[1] + f]; f -= s[3]; }
  return [segs[0][0], segs[0][1]];
}

/* ---------- three ---------- */
const canvas = $('#gl');
let renderer = null;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); }
catch (e) { $('#loadtxt').textContent = 'This browser could not start 3D (WebGL is off).'; }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 10, 3000);
const hemi = new THREE.HemisphereLight(0xffffff, 0xcccccc, 2.5);
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.position.set(-60, 120, 90);
scene.add(hemi, sun);
const root = new THREE.Group();
const model = new THREE.Group();
root.add(model); scene.add(root);

const hullMat = c => new THREE.ShaderMaterial({
  uniforms: { col: { value: new THREE.Color(c) }, op: { value: 1 }, k: { value: .0011 } },
  vertexShader: 'uniform float k;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);mv.xyz+=n*k*(-mv.z);gl_Position=projectionMatrix*mv;}',
  fragmentShader: 'uniform vec3 col;uniform float op;void main(){gl_FragColor=vec4(col,op);}',
  side: THREE.BackSide, transparent: true,
});

const sc = document.createElement('canvas'); sc.width = sc.height = 256;
{ const g = sc.getContext('2d'); const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.45, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, color: 0 }));
shadow.rotation.x = -Math.PI / 2;
model.add(shadow);

const oc = document.createElement('canvas'); oc.width = 136; oc.height = 72;   // 128×64 pixels + the black glass border
const og = oc.getContext('2d');
const otex = new THREE.CanvasTexture(oc);
otex.magFilter = THREE.NearestFilter; otex.minFilter = THREE.LinearFilter; otex.colorSpace = THREE.SRGBColorSpace;
const screen = new THREE.Mesh(new THREE.PlaneGeometry(31.2, 16.5), new THREE.MeshBasicMaterial({ map: otex, transparent: true }));   // the window is 30 × 15.5 mm

const parts = {};
let ready = false, center = new THREE.Vector3();
const loader = new GLTFLoader();
async function getModel() {
  try { const g = await fetch('assets/onebit.glb'); if (g.ok && (g.headers.get('content-type') || '').indexOf('html') < 0) { $('#loadtxt').textContent = 'Loading 3D model…'; return await g.arrayBuffer(); } } catch (e) {}
  const r = await fetch('assets/onebit.b64.txt');            // fallback for hosts that cannot serve .glb
  if (!r.ok) throw new Error('model ' + r.status);
  const total = +r.headers.get('content-length') || 1973848, rd = r.body.getReader(), chunks = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; $('#loadtxt').textContent = `Loading 3D model… ${Math.min(99, Math.round(got / total * 100))}%`; }
  const txt = new TextDecoder().decode(await new Blob(chunks).arrayBuffer()).trim();
  const bin = atob(txt), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}
function splitByZ(g, z) {                                  // two indexed geometries: triangles in front of z, and behind
  const pos = g.attributes.position, idx = g.index.array, A = [], B = [];
  for (let i = 0; i < idx.length; i += 3) {
    const cz = (pos.getZ(idx[i]) + pos.getZ(idx[i + 1]) + pos.getZ(idx[i + 2])) / 3;
    (cz > z ? A : B).push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const make = list => { const n = new THREE.BufferGeometry(); n.setAttribute('position', pos); n.setIndex(list); return mergeVertices(n.toNonIndexed()); };
  return [[make(A), 'cap'], [make(B), 'body']];
}
const onModel = gltf => {
  const box = new THREE.Box3();
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const key = o.name.replace(/_/g, ' ');               // three.js turns spaces in names into underscores
    const def = PARTS[key] || { ex: [0, 0, 0], edge: 30 };
    const g0 = o.geometry;
    g0.computeBoundingBox();
    const c = g0.boundingBox.getCenter(new THREE.Vector3());
    const grp = new THREE.Group(), pivot = new THREE.Group(), inner = new THREE.Group();
    // the button is two colours: only its round cap is red, the square body matches the other parts
    const pieces = key === 'bouton' ? splitByZ(g0, -4.4) : [[g0, 'body']];
    const subs = pieces.map(([g, role]) => {
      const sm = g.clone(); sm.computeVertexNormals();
      const surf = new THREE.Mesh(toCreasedNormals(g.clone(), THREE.MathUtils.degToRad(32)), new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, transparent: true }));
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(g, def.edge), new THREE.LineBasicMaterial({ color: 0x111111, transparent: true }));
      const hull = new THREE.Mesh(sm, hullMat(0x111111));
      hull.renderOrder = 0; surf.renderOrder = 1; lines.renderOrder = 2;
      inner.add(surf, lines, hull);
      return { surf, lines, hull, role };
    });
    inner.position.copy(c).negate();
    pivot.position.copy(c); pivot.add(inner); grp.add(pivot);
    model.add(grp);
    parts[key] = { grp, pivot, inner, subs, def, c, ex: new THREE.Vector3(...def.ex), cur: new THREE.Vector3(), vis: key === 'USB cable' ? 0 : 1, bb: g0.boundingBox };
    if (key !== 'USB cable') box.union(g0.boundingBox);
  });
  center = box.getCenter(new THREE.Vector3());
  shadow.position.set(center.x + 6, box.min.y - .3, center.z);
  if (parts.oled) { screen.position.set(0, 24.75, .7); parts.oled.inner.add(screen); }
  buildLabels();
  applyDir(dir);
  ready = true;
  $('#loader').classList.add('done');
};
const fail = e => { console.error(e); $('#loadtxt').textContent = 'The 3D model could not load.'; };
if (renderer) getModel().then(buf => loader.parse(buf, '', onModel, fail)).catch(fail);

function applyDir(d) {
  dir = d; document.documentElement.dataset.dir = d;
  try { localStorage.setItem('onebit-dir', d); } catch (e) {}
  const D = DIRS[d];
  if (renderer) renderer.setClearColor(D.bg);
  hemi.color.set(D.hemi[0]); hemi.groundColor.set(D.hemi[1]); hemi.intensity = D.hemi[2]; sun.intensity = D.dir;
  shadow.material.color.set(D.shadow[0]); shadow.material.opacity = D.shadow[1];
  shadow.material.blending = d === 'b' ? THREE.AdditiveBlending : THREE.NormalBlending;
  for (const [k, p] of Object.entries(parts)) {
    let c = D.surf;
    if (D.col) c = D.col[k] ?? 0xdddddd;
    p.lineCol = new THREE.Color(D.line);
    for (const u of p.subs) {
      u.surf.material.color.set(u.role === 'cap' ? (d === 'c' ? 0xe53a24 : D.accent) : c);
      u.lines.material.color.copy(p.lineCol);
      u.hull.material.uniforms.col.value.set(D.line);
    }
  }
}
$('#mode').addEventListener('click', () => applyDir(dir === 'b' ? 'a' : 'b'));
document.documentElement.dataset.dir = dir;

/* ---------- one label at a time ---------- */
const labelBox = $('#labels');
let lbl, lead;
function buildLabels() {
  labelBox.innerHTML = '<svg class="ldr"><path class="hl"/><path class="dt"/></svg><div class="lbl"><b></b><span></span></div>';
  lbl = labelBox.querySelector('.lbl'); lead = labelBox.querySelectorAll('path');
}

/* ---------- scroll ---------- */
const sections = [...document.querySelectorAll('[data-scene]')];
const pointer = { x: 0, y: 0 };
addEventListener('pointermove', e => { pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
const video = $('#sketch');
const storyPs = [...document.querySelectorAll('.swap p')];
const stepEls = [...document.querySelectorAll('.step')];
const featEls = [...document.querySelectorAll('#feats .feat')], dotEls = [...document.querySelectorAll('#featdots i')];
const linkEls = [...document.querySelectorAll('#links .feat')], linkDots = [...document.querySelectorAll('#linkdots i')];
const listEls = [...document.querySelectorAll('#partlist li')];
const phone = $('#phone'), views = [...phone.querySelectorAll('.ph-view')];

function sceneNow() {
  const vh = innerHeight; let name = 'hero', p = 0;
  for (const s of sections) {
    const r = s.getBoundingClientRect();
    if (r.top <= vh * .5 && r.bottom > vh * .5) { name = s.dataset.scene; p = clamp(-r.top / Math.max(1, r.height - vh)); break; }
  }
  return { name, p };
}
const only = (els, i) => els.forEach((el, k) => el.classList.toggle('on', k === i));
function camAt(s) {
  let a = CAMK[0], b = CAMK[CAMK.length - 1];
  for (let i = 0; i < CAMK.length - 1; i++) if (s >= CAMK[i][0] && s <= CAMK[i + 1][0]) { a = CAMK[i]; b = CAMK[i + 1]; break; }
  const u = smooth(clamp((s - a[0]) / Math.max(.001, b[0] - a[0])));
  return [lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)];
}
function along(path, u) {                                  // position on a polyline, u 0..1
  if (path.length === 1) return path[0];
  const n = path.length - 1, x = clamp(u) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
  return path[i].map((v, j) => lerp(v, path[i + 1][j], f));
}

const S = { rx: .14, ry: -.6, zoom: 1, op: 1, fy: 0, fz: 0 };
let state, heroExpr = NORMAL, heroSince = 0;
$('#overview').addEventListener('pointerdown', e => {           // a click on the hero: next expression
  if (e.target.closest('a,button')) return;
  heroExpr = (heroExpr + 1) % 16; heroSince = clock.getElapsedTime();
});
function target(name, p, t) {
  const D = innerWidth > 860;
  const T = { rx: .14, ry: -.6, zoom: 1, op: 1, fy: 0, fz: 0 };
  const st = { kind: 'still', explode: 0, step: 5.3, usb: 0, oled: null, gaze: null, hi: -1, scene: name };
  if (name === 'hero') {
    T.ry = -.42 + pointer.x * .32 + (reduce ? 0 : Math.sin(t * .35) * .04); T.rx = .1 + pointer.y * .12;   // turns toward the cursor
    st.oled = faceClip(heroExpr, t - heroSince);
    st.gaze = [pointer.x * 7, pointer.y * 4];                                                            // the eyes follow it
  } else if (name === 'story') {
    T.op = 0;
    let i = 0; storyPs.forEach((el, k) => { if (p >= +el.dataset.at) i = k; }); only(storyPs, i);
    scrub(p);
  } else if (name === 'parts') {
    const e = ease(clamp(p / .3));
    st.kind = 'explode'; st.explode = e;
    T.ry = lerp(-.6, 1.9, ease(clamp(p / .32))); T.rx = lerp(.2, .42, e);
    T.zoom = lerp(1, 1.55, e);
    T.fy = 30 * e; T.fz = -20 * e;
    st.oled = faceClip(NORMAL, t);
    st.hi = p > .34 ? Math.min(LIST.length - 1, Math.floor((p - .34) / .64 * LIST.length)) : -1;
  } else if (name === 'assembly') {
    st.kind = 'assemble'; st.step = clamp(p * 1.06) * 5.3;
    const [ry, rx, z] = camAt(st.step);
    T.ry = ry; T.rx = rx; T.zoom = z;
    T.fy = st.step < 3 ? 8 : st.step < 4 ? 14 : 6;
    const i = Math.min(4, Math.floor(st.step)); only(stepEls, i);
    $('#stepbar').style.width = (st.step / 5.3 * 100) + '%';
  } else if (name === 'features') {
    const i = Math.min(FEATS.length - 1, Math.floor(p * FEATS.length)), lp = p * FEATS.length - i;
    only(featEls, i); only(dotEls, i);
    T.ry = -.42 + Math.sin(t * .3) * .08; T.rx = .1;
    if (FEATS[i].usb) { st.usb = ease(clamp(lp / .45)); T.ry = -.2; }
    st.oled = (FEATS[i].usb && st.usb < 1) ? null : playAt(FEATS[i].play, featT(i, t));
  } else if (name === 'link') {
    const i = Math.min(LINKS.length - 1, Math.floor(p * LINKS.length)), lp = p * LINKS.length - i;
    only(linkEls, i); only(linkDots, i);
    const L = LINKS[i];
    T.ry = -.18; T.rx = .06;
    st.oled = (L.oled2 && lp > .55) ? playAt([L.oled2], t) : playAt([L.oled], t);
    phoneShow(L.phone === 'menu' && lp > .55 ? 'game' : L.phone);
  } else T.op = 0;
  if (name !== 'link') phoneShow('none');
  state = st;
  return T;
}
const featStart = {}; let featLast = -1;
function featT(i, t) { if (i !== featLast) { featLast = i; featStart[i] = t; } return t - featStart[i]; }
let phoneNow = '';
const phVideo = phone.querySelector('video');
function phoneShow(v) {
  if (v === phoneNow) return; phoneNow = v;
  phone.classList.toggle('on', v !== 'none');
  phone.classList.toggle('land', v === 'menu' || v === 'game');
  views.forEach(el => el.classList.toggle('on', el.dataset.v === v));
  if (phVideo) { if (v === 'game') { phVideo.currentTime = 0; phVideo.play().catch(() => {}); } else phVideo.pause(); }
}
let lastSeek = 0;
function scrub(p) {
  if (!video.duration || video.seeking) return;
  const tt = p * (video.duration - .05);
  if (Math.abs(tt - lastSeek) > .03) { video.currentTime = tt; lastSeek = tt; }
}

/* ---------- frame: the model always fits the free space beside the text ---------- */
const clock = new THREE.Clock();
const v3 = new THREE.Vector3(), tmp = new THREE.Vector3();
let W = 0, H = 0;
function resize() { W = innerWidth; H = innerHeight; if (renderer) renderer.setSize(W, H, false); camera.aspect = W / H; }
addEventListener('resize', resize); resize();
const accent = new THREE.Color();
const FIT = { k: 1, x: W * .2, y: 0, ok: false };
function freeRect(name) {                                   // where the model may go, in screen pixels
  const D = W > 860, r = { x0: 16, x1: W - 16, y0: 76, y1: H - 76 };
  const sec = document.querySelector(`[data-scene="${name}"]`);
  const txt = sec && (sec.querySelector('.hero-copy') || sec.querySelector('.side'));
  if (D) {
    if (txt) { const b = txt.getBoundingClientRect(); const kids = [...txt.children].filter(c => c.offsetParent); const right = Math.max(...kids.map(c => c.getBoundingClientRect().right), b.left + 300); r.x0 = Math.min(W * .55, right + 40); }
    if (name === 'parts') { r.x0 += 150; r.x1 = W - 190; }
    if (name === 'link' && phoneNow !== 'none') r.x1 = phone.getBoundingClientRect().left - 40;
  } else {
    if (txt) { const kids = [...txt.children].filter(c => c.offsetParent); const top = Math.min(...kids.map(c => c.getBoundingClientRect().top)); r.y1 = Math.max(r.y0 + 160, top - 14); }
    if (name === 'parts') r.y0 = 104;
    if (name === 'link' && phoneNow !== 'none') r.x1 = phone.getBoundingClientRect().left - 8;
  }
  return r;
}
function modelBox() {                                       // the visible parts, projected
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  model.updateMatrixWorld();
  for (const pt of Object.values(parts)) {
    if (!pt.grp.visible || pt.vis < .3) continue;
    const bb = pt.bb;
    for (let i = 0; i < 8; i++) {
      v3.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
      pt.inner.localToWorld(v3); v3.project(camera);
      const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  return { x0, x1, y0, y1 };
}

function frame() {
  const dt = Math.min(.05, clock.getDelta()), t = clock.getElapsedTime();
  const { name, p } = sceneNow();
  const T = target(name, p, t);
  const k = 1 - Math.exp(-dt * 7);
  for (const key in S) S[key] = lerp(S[key], T[key], k);
  canvas.style.opacity = labelBox.style.opacity = S.op.toFixed(3);
  if (ready && S.op > .01) {
    accent.set(DIRS[dir].accent);
    const st = state, hiKey = st.hi >= 0 ? LIST[st.hi][0] : null;
    listEls.forEach((el, i) => el.classList.toggle('on', i === st.hi));
    for (const [key, pt] of Object.entries(parts)) {
      let vis = 1, spin = 0;
      tmp.set(0, 0, 0);
      if (key === 'USB cable') { vis = st.usb > 0 ? 1 : 0; tmp.copy(pt.ex).multiplyScalar(1 - st.usb); }
      else if (st.kind === 'explode') {
        if (pt.def.wire) vis = 1 - clamp(st.explode * 3);
        const order = LIST.findIndex(([n]) => n === key) / LIST.length;
        tmp.copy(pt.ex).multiplyScalar(clamp(st.explode * 1.4 - order * .4));
      } else if (st.kind === 'assemble') {
        const a = ASM[key] || { show: 0, path: [[0, 0, 0]], t: [0, 0] };
        vis = clamp((st.step - a.show) / .12);
        const u = ease(clamp((st.step - a.t[0]) / Math.max(.01, a.t[1] - a.t[0])));
        tmp.fromArray(along(a.path, u));
        if (a.spin) spin = (1 - u) * Math.PI * 6;
      }
      pt.cur.lerp(tmp, k); pt.vis = lerp(pt.vis, vis, k);
      pt.grp.position.copy(pt.cur);
      pt.pivot.rotation.y = spin;
      pt.grp.visible = pt.vis > .02;
      const isHi = key === hiKey || (hiKey === 'wires' && pt.def.wire) || (key === 'cover screw' && st.kind === 'assemble' && st.step > 4 && st.step < 5.2);
      for (const u of pt.subs) {
        u.surf.material.opacity = pt.vis; u.lines.material.opacity = pt.vis; u.hull.material.uniforms.op.value = pt.vis;
        u.lines.material.color.copy(isHi ? accent : pt.lineCol);
        u.hull.material.uniforms.col.value.copy(isHi ? accent : pt.lineCol);
      }
    }
    if (parts.oled) screen.material.opacity = parts.oled.vis;
    if (st.oled) blit(og, st.oled[0], st.oled[1], 4, 4, st.gaze ? st.gaze[0] : 0, st.gaze ? st.gaze[1] : 0);
    else { og.fillStyle = '#000'; og.fillRect(0, 0, 136, 72); }
    otex.needsUpdate = true;
    model.position.set(-center.x, -center.y - S.fy, -center.z - S.fz);
    root.rotation.set(S.rx, S.ry, 0);
    const fit = Math.max(1, 1.25 / camera.aspect);
    camera.position.set(0, 0, 250 * S.zoom * fit / FIT.k);
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(W, H, -FIT.x, -FIT.y, W, H);
    camera.updateProjectionMatrix();
    // measure and nudge: shrink until the model fits the free rectangle, and centre it there
    const r = freeRect(name), b = modelBox();
    if (isFinite(b.x0)) {
      const need = Math.min((r.x1 - r.x0) / Math.max(1, b.x1 - b.x0), (r.y1 - r.y0) / Math.max(1, b.y1 - b.y0)) * .94;
      const kk = FIT.ok ? .25 : 1;
      FIT.k = lerp(FIT.k, clamp(FIT.k * need, .2, 1), kk);
      FIT.x += (((r.x0 + r.x1) / 2) - ((b.x0 + b.x1) / 2)) * kk;
      FIT.y += (((r.y0 + r.y1) / 2) - ((b.y0 + b.y1) / 2)) * kk;
      FIT.ok = true;
      camera.position.set(0, 0, 250 * S.zoom * fit / FIT.k);
      camera.setViewOffset(W, H, -FIT.x, -FIT.y, W, H);
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
    placeLabel(hiKey, modelBox());
  }
  requestAnimationFrame(frame);
}
function placeLabel(hiKey, box) {                           // one label, always outside the model
  const pt = hiKey && parts[hiKey];
  const show = !!(pt && pt.grp.visible && state.explode > .9);
  lbl.classList.toggle('on', show);
  if (!show) { lead[0].setAttribute('d', ''); lead[1].setAttribute('d', ''); return; }
  v3.copy(pt.c); pt.grp.localToWorld(v3); v3.project(camera);
  const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H;
  lbl.querySelector('b').textContent = pt.def.bom === 10 ? '10–17' : pt.def.bom;
  lbl.querySelector('span').textContent = pt.def.name;
  const w = lbl.offsetWidth, h = lbl.offsetHeight;
  let lx, ly, ex, ey;
  if (W > 860) { const left = x < (box.x0 + box.x1) / 2; ex = left ? box.x0 - 22 : box.x1 + 22; ey = y; lx = left ? ex - w - 6 : ex + 6; ly = y - h / 2; }
  else { ey = Math.max(70, box.y0 - 16); ex = x; lx = clamp(x - w / 2, 8, W - w - 8); ly = ey - h - 2; }
  lbl.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px)`;
  lead[0].setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}`);
  lead[1].setAttribute('d', `M${(x - 2.2).toFixed(1)} ${y.toFixed(1)}a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0`);
}
requestAnimationFrame(frame);

/* ---------- games: each phone video plays with the OLED recording of the same session ---------- */
const clips = [...document.querySelectorAll('canvas[data-seq]')].map(c => ({ c, g: c.getContext('2d'), seq: c.dataset.seq, v: c.closest('.game')?.querySelector('video'), on: false }));
const io = new IntersectionObserver(es => es.forEach(e => {
  const cl = clips.find(x => x.c === e.target || x.v === e.target); if (!cl) return;
  cl.on = e.isIntersecting;
  if (cl.v) { if (cl.on) cl.v.play().catch(() => {}); else cl.v.pause(); }
}), { threshold: .2 });
clips.forEach(cl => io.observe(cl.v || cl.c));
const LEAD = .47;                                            // the phone film starts .47 s after the OLED recording
(function clipLoop() {
  const t = performance.now() / 1000;
  for (const cl of clips) if (cl.on) {
    const f = cl.v && cl.v.readyState > 1 ? Math.floor((cl.v.currentTime + LEAD) * 1000 / 66) : Math.floor(t * 15) % SEQ[cl.seq];
    blit(cl.g, cl.seq, Math.min(f, SEQ[cl.seq] - 1));
  }
  requestAnimationFrame(clipLoop);
})();
