// 서울역 아이소 모형 — 사진과 전시 모형을 보고 만든 개략 모형. 단위 m. x = 북(오른쪽), z = 동(한강대로 쪽), y = 위.
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';

const ACCENT = 0xe5484d;
const PAL = {
  white: {base: 0xe9e9e7, ground: 0xf1f1ef, road: 0xe3e3e1, mark: 0xffffff, wall: 0xf8f8f6, stone: 0xf8f8f6, brick: 0xf8f8f6,
          roof: 0xf2f2f0, copper: 0xf2f2f0, glass: 0xeef3f6, frame: 0xf8f8f6, tree: 0xf6f6f4, people: 0xffffff, bus: 0xfbfbfb,
          dark: 0xd9d9d7, sign: 0xffffff, proposal: ACCENT},
  real:  {base: 0xcfcdc8, ground: 0xdedbd5, road: 0x8f9194, mark: 0xf0f0f0, wall: 0xd7dade, stone: 0xe4dccd, brick: 0xb5634a,
          roof: 0x6c7379, copper: 0x6fa597, glass: 0x8db0c0, frame: 0x5f6b74, tree: 0x8ea77c, people: 0x55585c, bus: 0x3f7fc4,
          dark: 0x6d7073, sign: 0xffffff, proposal: ACCENT},
};
let mode = 'white';

// ── 렌더러 · 장면 · 카메라 ─────────────────────────────────────────────
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);
const world = new THREE.Group();
scene.add(world);

const HALF = 150;
const camera = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, -2000, 4000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.zoomToCursor = true;
controls.minZoom = 0.5;
controls.maxZoom = 8;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.target.set(-10, 6, -10);

scene.add(new THREE.HemisphereLight(0xffffff, 0xdedad2, 1.55));
const sun = new THREE.DirectionalLight(0xffffff, 1.9);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, {left: -260, right: 260, top: 260, bottom: -260, near: 1, far: 1400});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

// ── 요소 레지스트리 ───────────────────────────────────────────────────
const ELS = [];
const byId = {};
function element(id, name, info, anchor) {
  const g = new THREE.Group();
  world.add(g);
  const el = {id, name, info, anchor: new THREE.Vector3(...anchor), group: g, levels: {}, mats: {}, lines: [], meshes: [], visible: true, fade: 0};
  ELS.push(el); byId[id] = el;
  return el;
}
function lvl(el, level) {
  if (!el.levels[level]) { const g = new THREE.Group(); g.userData.level = level; el.group.add(g); el.levels[level] = g; }
  return el.levels[level];
}
function mat(el, role) {
  if (!el.mats[role]) {
    const glass = role === 'glass';
    el.mats[role] = new THREE.MeshStandardMaterial({color: PAL[mode][role], roughness: glass ? 0.25 : 0.88, metalness: 0,
      transparent: glass, opacity: glass ? 0.42 : 1, side: glass ? THREE.DoubleSide : THREE.FrontSide, depthWrite: !glass,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
    el.mats[role].userData = {role, baseOpacity: glass ? 0.42 : 1};
  }
  return el.mats[role];
}
const LINE_MAT = () => new THREE.LineBasicMaterial({color: 0x8c8c8c, transparent: true, opacity: 0.55});
function add(el, level, geo, role, {edges = true, shadow = true, thresh = 24} = {}) {
  const m = new THREE.Mesh(geo, mat(el, role));
  m.castShadow = shadow && role !== 'glass';
  m.receiveShadow = true;
  m.userData.el = el;
  lvl(el, level).add(m);
  el.meshes.push(m);
  if (edges) {
    if (!el.lineMat) el.lineMat = LINE_MAT();
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, thresh), el.lineMat);
    l.raycast = () => {};
    lvl(el, level).add(l);
  }
  return m;
}
// 상자: 바닥 y0, 중심 x,z
function box(w, h, d, x, y0, z) { return new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z); }
function boxXZ(x0, x1, z0, z1, y0, y1) { return box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, y0, (z0 + z1) / 2); }
// 평면 다각형 [[x,z]..]을 높이 h만큼 세운 각기둥
function prism(pts, y0, h, holes = []) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const hp of holes) sh.holes.push(new THREE.Path(hp.map(([x, z]) => new THREE.Vector2(x, -z))));
  return new THREE.ExtrudeGeometry(sh, {depth: h, bevelEnabled: false, curveSegments: 24}).rotateX(-Math.PI / 2).translate(0, y0, 0);
}
// 측면 단면 [[z,y]..]을 x0..x1 폭으로 밀어낸 형상 (계단 · 경사면)
function sweepX(profile, x0, x1) {
  const sh = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(sh, {depth: x1 - x0, bevelEnabled: false}).rotateY(Math.PI / 2).translate(x0, 0, 0);
}
function stairs(x0, x1, zTop, zBot, h, n) {
  const run = (zBot - zTop) / n, rise = h / n, p = [[zBot, 0]];
  for (let i = 0; i < n; i++) { p.push([zBot - i * run, (i + 1) * rise]); p.push([zBot - (i + 1) * run, (i + 1) * rise]); }
  p.push([zTop, 0]);
  return sweepX(p, x0, x1);
}
function arcPts(cx, cz, r, a0, a1, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); }
  return out;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function signTexture(big, small) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#111'; g.textAlign = 'center';
  g.font = '700 118px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'; g.fillText(big, 256, 140);
  g.font = '600 50px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'; g.fillText(small, 256, 214);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function sign(el, level, w, h, x, y, z, rotY = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({map: signTexture('서울역', 'Seoul Station'), transparent: true}));
  m.position.set(x, y, z); m.rotation.y = rotY; m.userData.el = el;
  m.material.userData = {role: 'sign', baseOpacity: 1, keep: true};
  lvl(el, level).add(m); el.meshes.push(m);
}

// ═════════════════════════════════════════════════════════════════════
// 0  바닥 · 한강대로 · 버스환승센터
const base = element('road', '한강대로 · 버스환승센터', {
  lines: ['역 앞을 남북으로 지나는 한강대로.', '가운데 중앙버스차로에 환승 정류장이 늘어선다.'],
  dims: [['도로 폭(모형)', '약 40m'], ['정류장', '중앙 섬식 4곳']]}, [150, 4, 92]);
add(base, 0, boxXZ(-215, 215, -175, 135, -3, 0), 'base', {shadow: false});
add(base, 0, boxXZ(-215, 215, -175, 64, 0, 0.05), 'ground', {edges: false, shadow: false});
add(base, 0, boxXZ(-215, 215, 72, 112, 0, 0.08), 'road', {shadow: false});
add(base, 0, boxXZ(-215, 215, 64, 72, 0, 0.25), 'ground', {shadow: false});
add(base, 0, boxXZ(-215, 215, 112, 120, 0, 0.25), 'ground', {shadow: false});
for (const z of [80, 104]) for (let x = -210; x < 210; x += 12) add(base, 0, boxXZ(x, x + 6, z - 0.15, z + 0.15, 0.08, 0.12), 'mark', {edges: false, shadow: false});
for (let k = 0; k < 9; k++) add(base, 0, boxXZ(-28, -16, 74 + k * 4.2, 76 + k * 4.2, 0.08, 0.12), 'mark', {edges: false, shadow: false});
for (const sx of [-120, -60, 20, 90, 160]) {
  add(base, 0, boxXZ(sx - 14, sx + 14, 89, 95, 0.08, 0.35), 'ground');
  for (const px of [sx - 9, sx + 9]) add(base, 0, box(0.3, 3, 0.3, px, 0.35, 91), 'frame', {edges: false});
  add(base, 0, boxXZ(sx - 11, sx + 11, 89.6, 93.4, 3.35, 3.6), 'frame');
  add(base, 0, boxXZ(sx - 9, sx + 9, 92.6, 92.9, 0.6, 3.1), 'glass', {edges: true});
}
{ const r = rng(11);
  for (let i = 0; i < 26; i++) {
    const bus = i % 3 === 0, x = -200 + r() * 400, lane = [76, 84, 100, 108][Math.floor(r() * 4)];
    if (Math.abs(x + 22) < 10) continue;
    const L = bus ? 12 : 4.6;
    add(base, 0, box(L, bus ? 3.1 : 1.5, bus ? 2.5 : 1.9, x, 0.1, lane), bus ? 'bus' : 'wall');
  }
}

// 1  역 앞 광장 · 데크 · 대계단
const plaza = element('plaza', '역 앞 광장 · 대계단', {
  lines: ['거리 레벨 광장과 신역사 2층 데크를 잇는 대계단과 에스컬레이터.', '시계탑과 소나무가 계단 사이에 선다.'],
  dims: [['데크 높이(모형)', '약 7m'], ['대계단', '2곳 + 에스컬레이터']]}, [-70, 9, -2]);
const DECK = 7;
add(plaza, 1, boxXZ(-152, 26, -38, -12, DECK - 1, DECK), 'ground');
add(plaza, 1, boxXZ(-152, 26, -38, -12, 0, DECK - 1), 'wall');
add(plaza, 1, stairs(-104, -80, -12, 14, DECK, 24), 'stone', {thresh: 30});
add(plaza, 1, stairs(2, 24, -12, 14, DECK, 24), 'stone', {thresh: 30});
for (const [x0, x1] of [[-78, -73], [-71, -66]]) {
  add(plaza, 1, sweepX([[16, 0], [-12, DECK], [-12, DECK - 0.6], [16, 0.6]].map(([z, y]) => [z, y]), x0, x1), 'dark');
  add(plaza, 1, sweepX([[16, 0], [-12, DECK], [-12, DECK + 1.1], [16, 1.1]], x0 - 0.25, x0), 'glass');
  add(plaza, 1, sweepX([[16, 0], [-12, DECK], [-12, DECK + 1.1], [16, 1.1]], x1, x1 + 0.25), 'glass');
}
add(plaza, 1, sweepX([[14, 0], [-12, DECK], [-12, 0]], -64, 0), 'ground');           // 계단 사이 경사 화단
add(plaza, 1, sweepX([[14, 0], [-12, DECK], [-12, 0]], -152, -106), 'ground');
add(plaza, 1, box(1.2, 0.9, 26, -64, 0, 1), 'stone');
add(plaza, 1, new THREE.CylinderGeometry(1.1, 1.3, 15, 20).translate(-40, 7.5, 22), 'stone');   // 시계탑
add(plaza, 1, new THREE.CylinderGeometry(2.1, 2.1, 2.4, 20).translate(-40, 15.6, 22), 'stone');
add(plaza, 1, new THREE.CylinderGeometry(1.6, 2.6, 1.0, 20).translate(-40, 0.5, 22), 'stone');
// 사람(인스턴스)
{ const r = rng(5), pos = [];
  const okStreet = (x, z) => !(Math.hypot(x - 20, z - 34) < 15) && !(x > 56 && x < 114 && z > 1 && z < 31 && byId.proposal?.visible);
  while (pos.length < 260) {
    const deck = r() < 0.22;
    const x = deck ? -150 + r() * 172 : -150 + r() * 300, z = deck ? -36 + r() * 22 : 16 + r() * 46;
    if (!deck && !okStreet(x, z)) continue;
    pos.push([x, deck ? DECK : 0, z]);
  }
  const geo = new THREE.CapsuleGeometry(0.28, 1.1, 3, 6).translate(0, 0.83, 0);
  const im = new THREE.InstancedMesh(geo, mat(plaza, 'people'), pos.length);
  const m4 = new THREE.Matrix4();
  pos.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); im.setMatrixAt(i, m4); });
  im.castShadow = true; im.userData.el = plaza; lvl(plaza, 1).add(im); plaza.meshes.push(im);
}
// 나무(인스턴스)
const TREES = [];
for (let x = -205; x <= 205; x += 15) if (Math.abs(x + 22) > 9) TREES.push([x, 0.25, 68]);
for (const p of [[-56, DECK * 0.15, 8], [-44, DECK * 0.5, -2], [-20, DECK * 0.3, 4], [-8, DECK * 0.6, -6], [-130, DECK * 0.3, 4], [-118, DECK * 0.6, -4],
                 [-34, 0, 24], [40, 0, 50], [60, 0, 54], [120, 0, 54], [140, 0, 48], [140, 0, 20], [128, 0, 8]]) TREES.push(p);
{ const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.32, 4, 6).translate(0, 2, 0), mat(plaza, 'frame'), TREES.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.6, 1).translate(0, 5.6, 0), mat(plaza, 'tree'), TREES.length);
  const m4 = new THREE.Matrix4(), r = rng(9);
  TREES.forEach(([x, y, z], i) => { const s = 0.8 + r() * 0.5; m4.makeScale(s, s, s).setPosition(x, y, z); trunk.setMatrixAt(i, m4); crown.setMatrixAt(i, m4); });
  for (const im of [trunk, crown]) { im.castShadow = true; im.receiveShadow = true; im.userData.el = plaza; lvl(plaza, 1).add(im); plaza.meshes.push(im); }
}

// 2  지하철 출입구 유리돔
const dome = element('dome', '지하철 출입구 유리돔', {
  lines: ['광장에서 지하철역으로 내려가는 원형 출입구.', '얇은 기둥 위에 낮은 유리 돔을 얹었다.'],
  dims: [['지름(모형)', '약 26m'], ['높이(모형)', '약 10m']]}, [20, 11, 34]);
{ const cx = 20, cz = 34, R = 13;
  add(dome, 1, new THREE.CylinderGeometry(R - 2, R - 2, 0.06, 40).translate(cx, 0.06, cz), 'dark', {edges: false, shadow: false});
  add(dome, 1, new THREE.CylinderGeometry(R, R, 1.1, 40, 1, true).translate(cx, 0.55, cz), 'glass');
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; add(dome, 1, new THREE.CylinderGeometry(0.18, 0.18, 6, 6).translate(cx + R * Math.cos(a), 3, cz + R * Math.sin(a)), 'frame', {edges: false}); }
  const Rs = (R * R + 16) / 8, th = Math.asin(R / Rs);
  add(dome, 3, new THREE.SphereGeometry(Rs, 20, 5, 0, Math.PI * 2, 0, th).translate(cx, 10 - Rs, cz), 'glass', {thresh: 1});
  add(dome, 1, sweepX([[cz + 4, 0], [cz - 8, -4], [cz - 8, -3.4], [cz + 4, 0.6]], cx - 3, cx + 3), 'dark');
}

// 3  서울역 신역사
const station = element('station', '서울역 신역사', {
  lines: ['2004년 KTX 개통에 맞춰 문을 연 민자역사.', '유리 대합실 위로 얇은 평지붕이 크게 내민다.', '1호선 서울역 일평균 승하차 105,634명(2024).'],
  dims: [['대합실 높이(모형)', '약 23m (데크 위)'], ['지붕 내민 길이(모형)', '약 6m']]}, [-70, 34, -30]);
add(station, 2, boxXZ(-110, -30, -82, -38, 0, DECK), 'wall');
add(station, 2, boxXZ(-110, -30, -82, -38, DECK, 30), 'glass', {thresh: 1});
for (let x = -110; x <= -30; x += 4) add(station, 2, boxXZ(x - 0.12, x + 0.12, -38.2, -37.8, DECK, 30), 'frame', {edges: false, shadow: false});
for (let y = DECK; y <= 30; y += 4.6) add(station, 2, boxXZ(-110, -30, -38.25, -37.75, y - 0.12, y + 0.12), 'frame', {edges: false, shadow: false});
for (const z of [-82, -38]) for (const x of [-110, -30]) add(station, 2, box(0.6, 23, 0.6, x, DECK, z), 'frame', {edges: false});
add(station, 3, boxXZ(-117, -23, -88, -31, 30.5, 32), 'roof');
for (const x of [-112, -70, -28]) add(station, 2, new THREE.CylinderGeometry(0.35, 0.35, 32 - DECK, 8).translate(x, (32 + DECK) / 2, -33), 'frame', {edges: false});
add(station, 2, boxXZ(-110, -30, -46, -38, DECK, DECK + 6), 'glass');
add(station, 2, boxXZ(-96, -44, -40, -36, DECK + 6, DECK + 6.4), 'roof');
sign(station, 2, 14, 7, -70, 24, -37.6);
add(station, 2, boxXZ(-152, -110, -78, -40, 0, 15), 'wall');
add(station, 2, boxXZ(-150, -112, -76, -42, 15, 16), 'roof');

// 4  롯데아울렛
const lotte = element('lotte', '롯데아울렛 서울역점', {
  lines: ['신역사와 붙어 있는 상업시설.', '광장 쪽 모서리가 둥글게 돌아가고, 지붕 위에 역명 간판이 선다.'],
  dims: [['높이(모형)', '약 32m'], ['모서리 반지름(모형)', '약 26m']]}, [30, 42, -40]);
{ const R = 26, X1 = 64, Z1 = -38;
  const plan = [[-30, -95], [X1, -95], ...arcPts(X1 - R, Z1 - R, R, 0, Math.PI / 2), [-30, Z1]];
  add(lotte, 2, prism(plan, DECK, 32 - DECK), 'wall', {thresh: 30});
  for (const y of [13, 18.5, 24, 29.5]) {
    const band = [[-30.3, -95], [X1 + 0.3, -95], ...arcPts(X1 - R, Z1 - R, R + 0.3, 0, Math.PI / 2), [-30.3, Z1 + 0.3]];
    add(lotte, 2, prism(band, y, 0.4), 'frame', {thresh: 30});
  }
  add(lotte, 2, prism([[-30, -95], [X1 - 3, -95], ...arcPts(X1 - R, Z1 - R, R - 3, 0, Math.PI / 2), [-30, Z1 - 3]], 0, DECK), 'dark', {thresh: 30});
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2, x = X1 - R + R * Math.cos(a), z = Z1 - R + R * Math.sin(a); add(lotte, 2, new THREE.CylinderGeometry(0.55, 0.55, DECK, 10).translate(x, DECK / 2, z), 'wall', {edges: false}); }
  add(lotte, 3, boxXZ(-22, 50, -92, -58, 32, 40), 'wall');
  add(lotte, 3, boxXZ(-6, 14, -60, -56, 32, 44), 'wall');
  sign(lotte, 3, 16, 8, 4, 38, -55.9);
  add(lotte, 3, boxXZ(-30, 64, -95, -60, 32, 32.6), 'roof');
}

// 5  옛 서울역 (문화역서울 284)
const old = element('old', '옛 서울역 · 문화역서울 284', {
  lines: ['1925년 경성역으로 준공된 역사. 사적.', '2011년 복합문화공간 문화역서울 284로 문을 열었다.', '붉은 벽돌과 화강석, 가운데 동판 돔.'],
  dims: [['돔 꼭대기(설계 기준)', '28.5m'], ['정면 폭(모형)', '약 72m']]}, [85, 31, -12]);
{ const X0 = 49, X1 = 121, ZB = -28, ZF = -2;
  for (const [a, b] of [[X0, 73], [97, X1]]) {
    add(old, 2, boxXZ(a, b, ZB, ZF, 0, 3), 'stone');
    add(old, 2, boxXZ(a, b, ZB, ZF, 3, 14), 'brick');
    add(old, 2, boxXZ(a - 0.3, b + 0.3, ZB - 0.3, ZF + 0.3, 14, 15), 'stone');
    const roof = new THREE.ConeGeometry(Math.hypot(b - a, ZF - ZB) / 2, 4.2, 4, 1).rotateY(Math.PI / 4);
    roof.scale((b - a) / Math.hypot(b - a, ZF - ZB) * Math.SQRT2, 1, (ZF - ZB) / Math.hypot(b - a, ZF - ZB) * Math.SQRT2);
    add(old, 3, roof.translate((a + b) / 2, 17.1, (ZB + ZF) / 2), 'roof');
    for (let x = a + 3; x < b - 2; x += 3.6) for (const y of [4.2, 9.2]) add(old, 2, boxXZ(x - 0.8, x + 0.8, ZF, ZF + 0.18, y, y + 3.2), 'stone', {shadow: false});
  }
  add(old, 2, boxXZ(73, 97, ZB - 2, ZF + 4, 0, 3.5), 'stone');
  add(old, 2, boxXZ(73, 97, ZB - 2, ZF + 4, 3.5, 18), 'brick');
  add(old, 2, boxXZ(72.6, 97.4, ZB - 2.4, ZF + 4.4, 18, 19), 'stone');
  for (const x of [77, 85, 93]) {   // 정면 아치 창
    add(old, 2, boxXZ(x - 2.6, x + 2.6, ZF + 4, ZF + 4.25, 3.5, 12), 'glass');
    add(old, 2, new THREE.CylinderGeometry(2.6, 2.6, 0.25, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(x, 12, ZF + 4.12), 'glass');
  }
  for (const x of [74.5, 95.5]) {   // 모서리 탑
    add(old, 2, boxXZ(x - 2.5, x + 2.5, ZF, ZF + 5, 19, 23), 'stone');
    add(old, 3, new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 23, ZF + 2.5), 'copper', {thresh: 40});
  }
  add(old, 3, new THREE.CylinderGeometry(6.5, 6.5, 3, 32).translate(85, 20.5, -14), 'stone', {thresh: 40});
  add(old, 3, new THREE.SphereGeometry(6.5, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(85, 22, -14), 'copper', {thresh: 40});
  add(old, 3, new THREE.CylinderGeometry(0.9, 1.1, 2, 12).translate(85, 28.5, -14), 'copper', {thresh: 40});
  // 남쪽 별관과 아치 현관
  add(old, 2, boxXZ(37, X0, -20, ZF, 0, 10), 'brick');
  add(old, 2, boxXZ(36.7, X0, -20.3, ZF + 0.3, 10, 10.8), 'stone');
  { const W = 22, H = 9, x0 = 27.5, sh = new THREE.Shape([[0, 0], [W, 0], [W, H], [0, H]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const c of [4.5, 11, 17.5]) {
      const p = new THREE.Path(); p.moveTo(c - 2.4, 0); p.lineTo(c + 2.4, 0); p.lineTo(c + 2.4, 5); p.absarc(c, 5, 2.4, 0, Math.PI, false); p.lineTo(c - 2.4, 0);
      sh.holes.push(p);
    }
    add(old, 2, new THREE.ExtrudeGeometry(sh, {depth: 10, bevelEnabled: false, curveSegments: 16}).translate(x0, 0, -1.5), 'stone', {thresh: 30});
    add(old, 2, boxXZ(x0 - 0.4, x0 + W + 0.4, -1.9, 8.9, H, H + 1.2), 'stone');
  }
}

// 6  승강장 지붕
const platform = element('platform', '승강장 지붕', {
  lines: ['경부선 · KTX 승강장 위를 덮는 곡면 지붕.', '대합실 뒤편으로 선로를 따라 길게 이어진다.'],
  dims: [['높이(모형)', '약 13m']]}, [-160, 16, -110]);
for (let k = 0; k < 4; k++) {
  const zc = -96 - k * 15.4, r = 12;
  add(platform, 3, new THREE.CylinderGeometry(r, r, 92, 24, 1, true, Math.PI / 2 - 0.7, 1.4).rotateZ(Math.PI / 2).translate(-160, 1, zc), 'roof', {thresh: 1});
  for (let x = -202; x <= -118; x += 12) for (const dz of [-7.7, 7.7]) add(platform, 2, new THREE.CylinderGeometry(0.3, 0.3, 10.2, 6).translate(x, 5.1, zc + dz), 'frame', {edges: false});
}
add(platform, 0, boxXZ(-206, -114, -156, -88, 0, 1.0), 'stone');
for (let k = 0; k < 4; k++) add(platform, 0, boxXZ(-206, -114, -96 - k * 15.4 - 2.2, -96 - k * 15.4 + 2.2, 1.0, 1.05), 'dark', {edges: false, shadow: false});

// 7  주변 건물
const ctx = element('context', '주변 건물', {lines: ['역을 둘러싼 업무 · 숙박 건물. 형태만 단순화했다.'], dims: []}, [180, 64, -70]);
for (const [x0, x1, z0, z1, h] of [[-212, -168, -40, 20, 46], [-212, -160, 26, 58, 24], [150, 206, -110, -40, 62], [150, 200, -30, 22, 32],
                                   [150, 206, 28, 58, 20], [-60, 10, -165, -112, 38], [20, 90, -165, -118, 52], [100, 140, -165, -120, 28]]) {
  add(ctx, 2, boxXZ(x0, x1, z0, z1, 0, h), 'wall');
  for (let y = 4; y < h - 1; y += 3.6) add(ctx, 2, boxXZ(x0 - 0.05, x1 + 0.05, z0 - 0.05, z1 + 0.05, y, y + 0.05), 'wall', {shadow: false, edges: true});
}

// 8  설계안 A — 열주 광장
const prop = element('proposal', '설계안 A · 열주 광장', {
  lines: ['옛 서울역 앞을 ㅁ자 열주로 닫고, 역사 앞 양쪽에 큰 입구를 낸다.', '흐름은 열주 바깥으로, 머무름은 안으로.'],
  dims: [['광장', '57m × 28.5m (2H × H)'], ['열주 높이', '4.5m'], ['기둥 · 경간 · 깊이', '0.6m · 4m · 4m']]}, [85, 8, 18]);
{ const X0 = 56.5, X1 = 113.5, Z0 = 2.5, Z1 = 31, D = 4, H = 4.5, GAP = 9;
  const run = (ax, az, bx, bz) => {   // 열주 한 변: 기둥 두 줄 + 지붕
    const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 4), ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
    for (let i = 0; i <= n; i++) for (const o of [0, D]) {
      const x = ax + ux * L * i / n + nx * o, z = az + uz * L * i / n + nz * o;
      add(prop, 1, box(0.6, H, 0.6, x, 0, z), 'proposal', {edges: false});
    }
    const cx = (ax + bx) / 2 + nx * D / 2, cz = (az + bz) / 2 + nz * D / 2;
    const g = new THREE.BoxGeometry(L + 0.6, 0.5, D + 0.6).rotateY(-Math.atan2(uz, ux)).translate(cx, H + 0.25, cz);
    add(prop, 1, g, 'proposal');
  };
  run(X0, Z1, X1, Z1);                 // 앞(도로 쪽) — 바깥에서 안쪽으로 깊이
  run(X1, Z1 - D, X1, Z0 + GAP);       // 오른쪽
  run(X0, Z0 + GAP, X0, Z1 - D);       // 왼쪽
  run(X1 - 14, Z0, X0 + 14, Z0);       // 역사 쪽 가운데
}
prop.visible = false;

// ── 재질 모드 · 페이드 · 선택 ──────────────────────────────────────────
function applyMode() {
  for (const el of ELS) {
    for (const m of Object.values(el.mats)) m.color.setHex(PAL[mode][m.userData.role]);
    if (el.lineMat) { el.lineMat.color.setHex(el === selected ? ACCENT : (mode === 'white' ? 0x8c8c8c : 0x2a2a2a)); }
  }
  updateFade();
}
let selected = null, isolate = false, hover = null;
function updateFade() {
  for (const el of ELS) {
    const ghost = isolate && selected && el !== selected && el.id !== 'road';
    for (const m of Object.values(el.mats)) {
      const b = m.userData.baseOpacity;
      m.opacity = ghost ? Math.min(b, 0.12) : b;
      m.transparent = ghost || m.userData.role === 'glass';
      m.depthWrite = !m.transparent;
      m.needsUpdate = true;
    }
    if (el.lineMat) {
      const sel = el === selected, hov = el === hover && !sel;
      el.lineMat.color.setHex(sel ? ACCENT : hov ? 0x111111 : (mode === 'white' ? 0x8c8c8c : 0x2a2a2a));
      el.lineMat.opacity = ghost ? 0.08 : sel ? 0.95 : hov ? 0.8 : (mode === 'white' ? 0.55 : 0.28);
    }
    for (const mesh of el.meshes) mesh.castShadow = !ghost && mesh.material.userData?.role !== 'glass' && mesh.material.userData?.role !== 'sign';
  }
}

// ── 분해 · 태양 ───────────────────────────────────────────────────────
let explode = 0;
function applyExplode() {
  for (const el of ELS) for (const g of Object.values(el.levels)) g.position.y = g.userData.level * explode * 20;
}
let hour = 15;
function applySun() {
  const a = (hour - 6) / 12 * Math.PI, elev = Math.max(0.12, Math.sin(a)) * 0.95;
  const dir = new THREE.Vector3(-Math.sin(a) * 0.9, elev * 1.2 + 0.15, Math.cos(a)).normalize();
  sun.position.copy(controls.target).addScaledVector(dir, 600);
  sun.target.position.copy(controls.target);
  sun.intensity = 0.9 + 1.1 * Math.min(1, elev * 1.6);
}

// ── 시점 ─────────────────────────────────────────────────────────────
const ISO = Math.atan(Math.SQRT1_2);   // 35.26°
const VIEWS = {
  ne: {az: Math.PI / 4, pol: Math.PI / 2 - ISO, label: '북동'},
  se: {az: -Math.PI / 4 + Math.PI, pol: Math.PI / 2 - ISO, label: '남동'},
  sw: {az: -3 * Math.PI / 4 + Math.PI * 2, pol: Math.PI / 2 - ISO, label: '남서'},
  nw: {az: 3 * Math.PI / 4 - Math.PI, pol: Math.PI / 2 - ISO, label: '북서'},
  plan: {az: 0, pol: 0.0005, label: '평면'},
  front: {az: 0, pol: Math.PI / 2 - 0.03, label: '정면'},
};
// az는 +z(동쪽, 도로)에서 잰 각. 북동 = 도로 건너 북쪽에서 내려다봄.
VIEWS.ne.az = Math.PI / 4; VIEWS.se.az = -Math.PI / 4; VIEWS.sw.az = -3 * Math.PI / 4; VIEWS.nw.az = 3 * Math.PI / 4;
let tween = null;
function setView(key, dur = 0.9) {
  const v = VIEWS[key], off = camera.position.clone().sub(controls.target), sph = new THREE.Spherical().setFromVector3(off);
  let az0 = sph.theta, az1 = v.az;
  while (az1 - az0 > Math.PI) az1 -= Math.PI * 2;
  while (az1 - az0 < -Math.PI) az1 += Math.PI * 2;
  tween = {t0: performance.now(), dur: dur * 1000, az0, az1, p0: sph.phi, p1: v.pol, z0: camera.zoom, z1: key === 'front' ? 1.15 : 1.0};
  activeView = key; syncButtons();
}
function placeCam(az, pol) {
  const off = new THREE.Vector3().setFromSpherical(new THREE.Spherical(900, pol, az));
  camera.position.copy(controls.target).add(off);
  camera.lookAt(controls.target);
}
const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
let activeView = 'ne';
placeCam(VIEWS.ne.az, VIEWS.ne.pol);

// ── UI ───────────────────────────────────────────────────────────────
const ui = document.createElement('div'); ui.id = 'ui';
ui.innerHTML = `
<header><h1>서울역 <em>아이소 모형</em></h1><p>사진과 전시 모형을 보고 만든 개략 모형입니다. 치수는 근사값입니다.</p></header>
<aside id="layers"><h2>요소</h2><ul></ul><button id="iso" class="chip">선택한 요소만 보기</button></aside>
<section id="info"><h2 id="i-name">요소를 선택하세요</h2><p id="i-lines">왼쪽 목록이나 모형을 누르면 설명과 치수가 나옵니다.</p><dl id="i-dims"></dl></section>
<div id="labels"></div>
<footer>
  <div class="grp"><span>시점</span>${Object.entries(VIEWS).map(([k, v]) => `<button data-view="${k}">${v.label}</button>`).join('')}</div>
  <div class="grp"><span>표현</span><button data-mode="white">흰 모형</button><button data-mode="real">재료색</button></div>
  <div class="grp"><button id="b-label" class="on">라벨</button><button id="b-prop">설계안 A</button></div>
  <div class="grp slider"><span>분해</span><input id="s-exp" type="range" min="0" max="1" step="0.01" value="0"></div>
  <div class="grp slider"><span>시간</span><input id="s-sun" type="range" min="7" max="19" step="0.1" value="15"><b id="v-sun">15:00</b></div>
  <div class="grp"><button id="b-png">PNG 저장</button></div>
</footer>`;
document.body.appendChild(ui);
const $ = (q) => ui.querySelector(q);
const list = $('#layers ul');
for (const el of ELS) {
  const li = document.createElement('li');
  li.innerHTML = `<input type="checkbox" ${el.visible ? 'checked' : ''}><button>${el.name}</button>`;
  li.querySelector('input').onchange = (e) => { setVisible(el, e.target.checked); };
  li.querySelector('button').onclick = () => select(el === selected ? null : el);
  el.li = li; list.appendChild(li);
}
function setVisible(el, v) {
  el.visible = v; el.group.visible = v; el.li.querySelector('input').checked = v;
  if (el.id === 'proposal') $('#b-prop').classList.toggle('on', v);
  if (!v && selected === el) select(null);
  labelFor[el.id].style.display = v && showLabels ? '' : 'none';
}
function select(el) {
  selected = el;
  for (const e of ELS) e.li.classList.toggle('sel', e === el);
  $('#i-name').textContent = el ? el.name : '요소를 선택하세요';
  $('#i-lines').innerHTML = el ? el.info.lines.join('<br>') : '왼쪽 목록이나 모형을 누르면 설명과 치수가 나옵니다.';
  $('#i-dims').innerHTML = el ? el.info.dims.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('') : '';
  for (const e of ELS) labelFor[e.id].classList.toggle('sel', e === el);
  if (!el && isolate) { isolate = false; $('#iso').classList.remove('on'); focusOn(HOME, 1.0); }
  else if (el && isolate) focusOn(el.anchor.clone().setY(8), 2.0);
  updateFade();
}
const HOME = new THREE.Vector3(-10, 6, -10);
let focus = null;
function focusOn(p, zoom) { focus = {t0: performance.now(), from: controls.target.clone(), to: p.clone(), z0: camera.zoom, z1: zoom}; }
$('#iso').onclick = () => {
  if (!selected) return; isolate = !isolate; $('#iso').classList.toggle('on', isolate); updateFade();
  focusOn(isolate ? selected.anchor.clone().setY(8) : HOME, isolate ? 2.0 : 1.0);
};
ui.querySelectorAll('[data-view]').forEach((b) => b.onclick = () => setView(b.dataset.view));
ui.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { mode = b.dataset.mode; applyMode(); syncButtons(); });
let showLabels = true;
$('#b-label').onclick = () => { showLabels = !showLabels; $('#b-label').classList.toggle('on', showLabels); for (const el of ELS) labelFor[el.id].style.display = showLabels && el.visible ? '' : 'none'; };
$('#b-prop').onclick = () => { setVisible(prop, !prop.visible); if (prop.visible) select(prop); };
$('#s-exp').oninput = (e) => { explode = +e.target.value; applyExplode(); };
$('#s-sun').oninput = (e) => { hour = +e.target.value; const h = Math.floor(hour), m = Math.round((hour - h) * 60); $('#v-sun').textContent = `${h}:${String(m).padStart(2, '0')}`; applySun(); };
$('#b-png').onclick = () => {
  const lab = $('#labels').style.display; render();
  const a = document.createElement('a'); a.download = `서울역_아이소_${activeView}.png`; a.href = renderer.domElement.toDataURL('image/png'); a.click();
};
function syncButtons() {
  ui.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === activeView));
  ui.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
}
// 라벨
const labelFor = {};
for (const el of ELS) {
  const d = document.createElement('div'); d.className = 'lab'; d.innerHTML = `<i></i><span>${el.name}</span>`;
  d.onclick = () => select(el === selected ? null : el);
  $('#labels').appendChild(d); labelFor[el.id] = d;
  if (!el.visible) d.style.display = 'none';
}
setVisible(prop, false);
syncButtons();

// ── 피킹 ─────────────────────────────────────────────────────────────
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downAt = null;
function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const objs = ELS.filter((e) => e.visible && e.id !== 'road').flatMap((e) => e.meshes);
  const hit = ray.intersectObjects(objs, false).find((h) => h.object.userData.el && !(isolate && selected && h.object.userData.el !== selected));
  return hit ? hit.object.userData.el : null;
}
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; poke(); });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 5) select(pick(e));
  downAt = null;
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons) return;
  const h = pick(e);
  if (h !== hover) { hover = h; renderer.domElement.style.cursor = h ? 'pointer' : ''; updateFade(); }
});
controls.addEventListener('start', () => { tween = null; activeView = null; syncButtons(); poke(); });

// ── 대기 투어: 25초 동안 입력이 없으면 천천히 돌며 요소를 하나씩 보여준다 ─────────
let lastInput = performance.now(), tourIdx = -1, tourAt = 0;
function poke() { lastInput = performance.now(); controls.autoRotate = false; }
for (const ev of ['pointerdown', 'wheel', 'keydown']) addEventListener(ev, poke, {passive: true});
const TOUR = ['old', 'station', 'lotte', 'dome', 'plaza', 'road'];

// ── 크기 · 루프 ──────────────────────────────────────────────────────
function resize() {
  const w = innerWidth, h = innerHeight, a = w / h;
  renderer.setSize(w, h);
  const half = HALF * (a < 1.2 ? 1.25 : 1);
  camera.left = -half * a; camera.right = half * a; camera.top = half; camera.bottom = -half;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const v3 = new THREE.Vector3();
function render() {
  renderer.render(scene, camera);
}
function frame(now) {
  if (tween) {
    const k = Math.min(1, (now - tween.t0) / tween.dur), e = ease(k);
    placeCam(tween.az0 + (tween.az1 - tween.az0) * e, tween.p0 + (tween.p1 - tween.p0) * e);
    camera.zoom = tween.z0 + (tween.z1 - tween.z0) * e; camera.updateProjectionMatrix();
    if (k >= 1) tween = null;
  }
  if (focus) {
    const k = Math.min(1, (now - focus.t0) / 800), e = ease(k), off = camera.position.clone().sub(controls.target);
    controls.target.lerpVectors(focus.from, focus.to, e); camera.position.copy(controls.target).add(off);
    camera.zoom = focus.z0 + (focus.z1 - focus.z0) * e; camera.updateProjectionMatrix();
    if (k >= 1) focus = null;
  }
  if (now - lastInput > 25000) {
    controls.autoRotate = true; controls.autoRotateSpeed = 0.5;
    if (now - tourAt > 5000) { tourIdx = (tourIdx + 1) % TOUR.length; tourAt = now; select(byId[TOUR[tourIdx]]); }
  }
  controls.update();
  applySun();
  const W = innerWidth, H = innerHeight;
  for (const el of ELS) {
    const d = labelFor[el.id];
    if (d.style.display === 'none') continue;
    v3.copy(el.anchor); v3.y += (el.id === 'road' ? 0 : (el.id === 'plaza' || el.id === 'dome' || el.id === 'proposal' ? 1 : 2.5)) * explode * 20;
    v3.project(camera);
    d.style.transform = `translate(${(v3.x * 0.5 + 0.5) * W}px, ${(-v3.y * 0.5 + 0.5) * H}px)`;
    d.style.opacity = (isolate && selected && el !== selected) ? 0.25 : 1;
  }
  render();
  requestAnimationFrame(frame);
}
applyMode(); applyExplode(); applySun();
requestAnimationFrame(frame);
