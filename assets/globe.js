// The night globe of the first screen. Nothing typed here leaves the page.
const D = Math.PI / 180;
const canvas = document.getElementById('globe'), lines = document.getElementById('lines');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true });
const g = lines.getContext('2d');

const known = new Map(Object.entries({
  VVTS: [10.82, 106.65], VVNB: [21.22, 105.81], WSSS: [1.35, 103.99], YSSY: [-33.95, 151.18],
  VIDP: [28.57, 77.1], RJTT: [35.55, 139.78], RKSI: [37.46, 126.44], OMDB: [25.25, 55.36],
  YMML: [-37.67, 144.84], VHHH: [22.31, 113.91],
}));
const routes = [];
const view = { lat: 13, lon: 114, tx: 13, tlon: 114 };
let W = 0, H = 0, R = 1, cx = 0, cy = 0, ratio = 1, drag = null, texture = null, dirty = true;

const vec = ([lat, lon]) => [Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D), Math.cos(lat * D) * Math.cos(lon * D)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
function between(a, b, t) {
  const w = angle(a, b), s = Math.sin(w) || 1, p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s;
  return a.map((v, i) => p * v + q * b[i]);
}
/** Unit vector → screen, [x, y, depth]; depth below 0 is the far side. */
function project(v, lift = 1) {
  const a = view.lon * D, b = view.lat * D;
  const x = v[0] * Math.cos(a) - v[2] * Math.sin(a), z = v[0] * Math.sin(a) + v[2] * Math.cos(a);
  const y = v[1] * Math.cos(b) - z * Math.sin(b), d = v[1] * Math.sin(b) + z * Math.cos(b);
  return [cx + x * R * lift, cy - y * R * lift, d];
}

function add(from, to, delay = 0, own = false) {
  const a = vec(known.get(from)), b = vec(known.get(to));
  routes.push({ from, to, a, b, w: angle(a, b), at: still ? -1e9 : performance.now() + delay, own });
  dirty = true;
  return Math.round(angle(a, b) / D * 60);
}

const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
let place, look, ready = false;
if (gl) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, `precision highp float;
uniform sampler2D earth;uniform vec3 place;uniform vec2 look;
void main(){
  vec2 q=(gl_FragCoord.xy-place.xy)/place.z;float r=length(q);float px=1./place.z;
  vec3 gold=vec3(.898,.710,.404);
  float ring=smoothstep(.030,.012,abs(r-1.016));
  vec3 halo=gold*(exp(-max(r-1.,0.)*13.)*.34+ring*.24);
  float inside=smoothstep(1.+px,1.-px,r);
  float z=sqrt(max(0.,1.-r*r));
  float cb=cos(look.x),sb=sin(look.x);
  float y=q.y*cb+z*sb;float zz=z*cb-q.y*sb;
  float lon=look.y+atan(q.x,zz);float lat=asin(clamp(y,-1.,1.));
  vec2 uv=vec2(fract(lon/6.2831853+.5),.5-lat/3.1415927);
  vec3 c=texture2D(earth,uv).rgb;
  float l=max(c.r,c.g);
  c=c*1.15+vec3(1.,.72,.38)*pow(l,2.2)*.75;
  float shade=.35+.65*pow(z,.55);
  c=c*shade+gold*pow(1.-z,4.)*.55;
  gl_FragColor=vec4(mix(halo,c,inside),inside);
}`));
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); gl.useProgram(p);
  ready = gl.getProgramParameter(p, gl.LINK_STATUS);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  place = gl.getUniformLocation(p, 'place'); look = gl.getUniformLocation(p, 'look');
  const img = new Image();
  img.onload = () => {
    texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    let src = img;
    if (img.width > max) { src = document.createElement('canvas'); src.width = max; src.height = max / 2; src.getContext('2d').drawImage(img, 0, 0, max, max / 2); }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    document.documentElement.classList.add('live');
    dirty = true;
  };
  if (ready) img.src = canvas.dataset.earth;
}
// Without WebGL the still picture stays and the form, which needs the globe, does not show.
if (ready) document.documentElement.classList.add('js');

function fit() {
  const box = canvas.getBoundingClientRect(), css = getComputedStyle(canvas);
  ratio = Math.min(devicePixelRatio || 1, 2);
  W = box.width; H = box.height;
  for (const c of [canvas, lines]) { c.width = Math.round(W * ratio); c.height = Math.round(H * ratio); }
  R = parseFloat(css.getPropertyValue('--r')) / 100 * Math.min(W, H * 1.6);
  cx = parseFloat(css.getPropertyValue('--x')) / 100 * W;
  cy = parseFloat(css.getPropertyValue('--y')) / 100 * H;
  dirty = true;
}

function drawRoute(r, now) {
  const t = Math.min(1, Math.max(0, (now - r.at) / (r.own ? 1500 : 1100))), ease = 1 - (1 - t) ** 3;
  if (!t) return true;
  const n = 64, high = .02 + r.w * .09, end = Math.ceil(n * ease);
  // A route comes down to the ground near the edge, so nothing sticks out past the globe.
  const at = (k) => {
    const s = k / n, v = between(r.a, r.b, s), near = Math.min(1, Math.max(0, project(v)[2] / .45));
    return project(v, 1 + Math.sin(Math.PI * s) * high * near * near);
  };
  const p0 = project(r.a), p1 = project(r.b);
  const ink = g.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
  ink.addColorStop(0, '#4DA3FF'); ink.addColorStop(1, r.own ? '#FFD88F' : '#E5B567');
  g.strokeStyle = ink; g.lineWidth = r.own ? 3 : 1.75; g.lineCap = 'round'; g.globalAlpha = r.own ? 1 : .85;
  g.beginPath();
  let pen = false, tip = null;
  for (let k = 0; k <= end; k++) {
    const p = at(Math.min(k, n * ease));
    if (p[2] < 0) { pen = false; continue; }
    pen ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]);
    pen = true; tip = p;
  }
  g.stroke(); g.globalAlpha = 1;
  for (const p of ease > .98 ? [p0, p1] : [p0]) if (p[2] > 0) {
    g.fillStyle = '#0B0C0F'; g.strokeStyle = '#F5F1E8'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(p[0], p[1], r.own ? 4.5 : 3, 0, 7); g.fill(); g.stroke();
  }
  if (t < 1 && tip) { g.fillStyle = '#FFE9BF'; g.beginPath(); g.arc(tip[0], tip[1], 3, 0, 7); g.fill(); }
  if (r.own) {
    g.font = '600 14px ui-sans-serif, -apple-system, system-ui, sans-serif'; g.textBaseline = 'middle';
    g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = 'rgba(6,7,12,.9)';
    for (const [p, name] of [[p0, r.from], [p1, r.to]]) if (p[2] > 0) { g.strokeText(name, p[0], p[1] - 17); g.fillStyle = '#fff'; g.fillText(name, p[0], p[1] - 17); }
  }
  return t < 1;
}

function frame(now) {
  const dl = view.tx - view.lat, dn = ((view.tlon - view.lon + 540) % 360) - 180;
  if (Math.abs(dl) + Math.abs(dn) > .02) { const k = still || drag ? 1 : .07; view.lat += dl * k; view.lon += dn * k; dirty = true; }
  if (dirty) {
    dirty = false;
    if (texture) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform3f(place, cx * ratio, (H - cy) * ratio, R * ratio);
      gl.uniform2f(look, view.lat * D, view.lon * D);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, W, H);
    for (const r of routes) if (texture && drawRoute(r, now)) dirty = true;
  }
  requestAnimationFrame(frame);
}

[['VVTS', 'VVNB'], ['VVTS', 'WSSS'], ['VVNB', 'RJTT'], ['VVTS', 'VIDP'], ['VVTS', 'RKSI'], ['VVTS', 'OMDB'], ['VVTS', 'YSSY'], ['VVTS', 'YMML'], ['VVNB', 'VHHH']]
  .forEach(([a, b], i) => add(a, b, 500 + i * 260));

lines.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, lat: view.lat, lon: view.lon }; lines.setPointerCapture(e.pointerId); });
lines.addEventListener('pointermove', (e) => {
  if (!drag) return;
  view.tlon = drag.lon - (e.clientX - drag.x) / R / D;
  view.tx = Math.max(-80, Math.min(80, drag.lat + (e.clientY - drag.y) / R / D));
});
for (const k of ['pointerup', 'pointercancel']) lines.addEventListener(k, () => { drag = null; });
addEventListener('resize', fit); fit(); requestAnimationFrame(frame);

// The pilot's own leg.
const form = document.getElementById('leg'), out = document.getElementById('said'), say = form.dataset;
let list = null;
const airports = () => list ??= fetch(say.airports).then((r) => { if (!r.ok) throw 0; return r.text(); }).then((t) => {
  const m = new Map();
  for (const l of t.trim().split('\n')) { const [icao, iata, lat, lon] = l.split('|'); const a = { icao, at: [+lat, +lon] }; m.set(icao, a); if (!m.has(iata)) m.set(iata, a); }
  return m;
}).catch((e) => { list = null; throw e; });
form.addEventListener('focusin', () => airports().catch(() => {}), { once: true });
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fields = [form.elements.from, form.elements.to];
  const codes = fields.map((f) => f.value.trim().toUpperCase());
  fields.forEach((f) => f.removeAttribute('aria-invalid'));
  let all;
  try { all = await airports(); } catch { out.textContent = say.offline; return; }
  const bad = codes.findIndex((c) => !all.has(c));
  if (bad >= 0) {
    fields[bad].setAttribute('aria-invalid', 'true'); fields[bad].focus();
    out.textContent = codes[bad] ? say.unknown.replace('{code}', codes[bad]) : say.empty; return;
  }
  const [a, b] = codes.map((c) => all.get(c));
  if (a === b) { fields[1].focus(); out.textContent = say.same; return; }
  for (const p of [a, b]) known.set(p.icao, p.at);
  routes.filter((r) => r.own).forEach((r) => { r.own = false; r.at = -1e9; });
  document.documentElement.classList.add('flown');
  const nm = add(a.icao, b.icao, still ? 0 : 500, true);
  const m = between(vec(a.at), vec(b.at), .5), lat = Math.asin(m[1]) / D;
  view.tx = Math.max(-60, Math.min(60, lat + (parseFloat(getComputedStyle(canvas).getPropertyValue('--tilt')) || 0)));
  view.tlon = Math.atan2(m[0], m[2]) / D;
  if (innerWidth <= 860) form.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  out.textContent = say.done.replace('{a}', a.icao).replace('{b}', b.icao).replace('{nm}', nm.toLocaleString(document.documentElement.lang));
});
