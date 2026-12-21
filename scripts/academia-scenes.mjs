// Draws the Dark Academia background pictures as small sepia SVG engravings
// into src/assets/academia/. Run with `node scripts/academia-scenes.mjs`;
// the output is committed, so this only needs to run after a change here.
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve("src/assets/academia");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;

/** Small seeded random numbers, so each run draws the same picture. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const r1 = (n) => Math.round(n * 10) / 10;
const svg = (body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">` +
  `<rect width="${W}" height="${H}" fill="${bg}"/>${body}</svg>\n`;
const glow = (id, color, op = 1) =>
  `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${op}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;

const BOOKS = ["#5a3a22", "#6e4a2a", "#4a2e1c", "#7a5432", "#3e2a1c", "#664026", "#5e2e26", "#3a3424"];

/** One shelf of book spines between x0 and x1 standing on y. */
function shelf(rand, x0, x1, y, maxH) {
  let x = x0, out = "";
  while (x < x1 - 8) {
    const w = 10 + rand() * 18, h = maxH * (0.62 + rand() * 0.36);
    if (x + w > x1) break;
    const lean = rand() < 0.06 ? (rand() < 0.5 ? -6 : 6) : 0;
    const c = BOOKS[Math.floor(rand() * BOOKS.length)];
    out += `<rect x="${r1(x)}" y="${r1(y - h)}" width="${r1(w)}" height="${r1(h)}" fill="${c}"${lean ? ` transform="rotate(${lean} ${r1(x + w / 2)} ${y})"` : ""}/>`;
    if (rand() < 0.7) out += `<rect x="${r1(x + 1.5)}" y="${r1(y - h * 0.82)}" width="${r1(w - 3)}" height="2" fill="#c49a5c" opacity="0.45"/>`;
    if (rand() < 0.5) out += `<rect x="${r1(x + 1.5)}" y="${r1(y - h * 0.2)}" width="${r1(w - 3)}" height="1.5" fill="#c49a5c" opacity="0.35"/>`;
    x += w + (rand() < 0.08 ? 14 : 1.5);
  }
  return out;
}

function library() {
  const rand = rng(11);
  let b = `<defs>${glow("lamp", "#e0a85a", 0.35)}</defs>`;
  const bays = 5, bw = W / bays;
  for (let i = 0; i < bays; i++) {
    const x0 = i * bw + 18, x1 = (i + 1) * bw - 18;
    b += `<rect x="${x0 - 10}" y="60" width="${x1 - x0 + 20}" height="${H - 60}" fill="#2a1d14"/>`;
    b += `<path d="M${x0 - 10} 140 Q${(x0 + x1) / 2} 20 ${x1 + 10} 140" fill="none" stroke="#5a4030" stroke-width="6"/>`;
    for (let y = 250; y < H - 40; y += 150) {
      b += shelf(rand, x0, x1, y, 112);
      b += `<rect x="${x0 - 10}" y="${y}" width="${x1 - x0 + 20}" height="10" fill="#4a3424"/>`;
    }
  }
  b += `<line x1="1030" y1="${H}" x2="1250" y2="120" stroke="#3a281a" stroke-width="10"/><line x1="1110" y1="${H}" x2="1330" y2="120" stroke="#3a281a" stroke-width="10"/>`;
  for (let k = 0; k < 9; k++) { const t = 0.08 + k * 0.1; b += `<line x1="${r1(1030 + 220 * t)}" y1="${r1(H - (H - 120) * t)}" x2="${r1(1110 + 220 * t)}" y2="${r1(H - (H - 120) * t)}" stroke="#3a281a" stroke-width="6"/>`; }
  b += `<circle cx="300" cy="200" r="420" fill="url(#lamp)"/>`;
  return svg(b, "#1e150f");
}

function scholar() {
  const rand = rng(23);
  let b = `<defs>${glow("sun", "#f1d9a6", 0.5)}<linearGradient id="ray" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1d9a6" stop-opacity="0.22"/><stop offset="1" stop-color="#f1d9a6" stop-opacity="0"/></linearGradient></defs>`;
  b += `<rect x="0" y="0" width="${W}" height="${H}" fill="#2a1e15"/>`;
  // Arched window with panes and rain-grey sky.
  b += `<path d="M880 760 V260 Q1080 40 1280 260 V760Z" fill="#8f8a7c"/>`;
  b += `<circle cx="1080" cy="300" r="260" fill="url(#sun)"/>`;
  for (let x = 880; x <= 1280; x += 100) b += `<line x1="${x}" y1="200" x2="${x}" y2="760" stroke="#3a2a1d" stroke-width="10"/>`;
  for (let y = 360; y < 760; y += 110) b += `<line x1="880" y1="${y}" x2="1280" y2="${y}" stroke="#3a2a1d" stroke-width="8"/>`;
  b += `<path d="M880 760 V260 Q1080 40 1280 260 V760Z" fill="none" stroke="#4a3424" stroke-width="26"/>`;
  b += `<path d="M880 760 L1280 760 L760 ${H} L360 ${H}Z" fill="url(#ray)"/>`;
  // Desk, books, lamp and globe.
  b += `<rect x="0" y="780" width="${W}" height="40" fill="#4a3020"/><rect x="0" y="820" width="${W}" height="${H - 820}" fill="#24180f"/>`;
  let y = 780;
  for (let i = 0; i < 5; i++) { const w = 220 - i * 18 + rand() * 20, h = 26 + rand() * 10; b += `<rect x="${r1(200 + rand() * 20)}" y="${r1(y - h)}" width="${r1(w)}" height="${r1(h)}" fill="${BOOKS[i % BOOKS.length]}"/><rect x="${r1(206)}" y="${r1(y - h / 2)}" width="${r1(w - 12)}" height="2" fill="#c49a5c" opacity="0.4"/>`; y -= h; }
  b += `<path d="M560 780 h120 l-20 -20 h-80Z" fill="#6b4c2c"/><line x1="620" y1="760" x2="620" y2="600" stroke="#7a5a34" stroke-width="8"/><path d="M560 600 h120 l-30 -70 h-60Z" fill="#3e5a3a"/>`;
  b += `<circle cx="1440" cy="660" r="80" fill="#5a4a32"/><path d="M1380 620 q60 30 120 0 M1365 680 q75 30 150 0" stroke="#3a2e1e" stroke-width="5" fill="none"/><path d="M1440 740 v40 M1400 780 h80" stroke="#6b4c2c" stroke-width="10"/>`;
  return svg(b, "#2a1e15");
}

function candlelight() {
  let b = `<defs>${glow("flame", "#ffcf7a", 0.75)}${glow("halo", "#d08a3a", 0.35)}</defs>`;
  b += `<circle cx="1180" cy="380" r="560" fill="url(#halo)"/>`;
  // Open book.
  b += `<path d="M260 860 Q520 760 800 820 Q1080 760 1340 860 L1340 900 Q1080 820 800 880 Q520 820 260 900Z" fill="#3a281a"/>`;
  b += `<path d="M300 820 Q540 700 800 780 V860 Q540 780 300 880Z" fill="#d9c7a3"/><path d="M1300 820 Q1060 700 800 780 V860 Q1060 780 1300 880Z" fill="#e3d3b1"/>`;
  for (let i = 0; i < 9; i++) {
    const t = 0.18 + i * 0.075;
    b += `<path d="M${340} ${r1(820 - 70 * (1 - t) + i * 6)} Q${560} ${r1(730 + i * 8)} ${760} ${r1(792 + i * 7)}" stroke="#7a6448" stroke-width="2" fill="none" opacity="0.55"/>`;
    b += `<path d="M${840} ${r1(792 + i * 7)} Q${1040} ${r1(730 + i * 8)} ${1260} ${r1(820 - 70 * (1 - t) + i * 6)}" stroke="#7a6448" stroke-width="2" fill="none" opacity="0.55"/>`;
  }
  // Candle in a brass holder.
  b += `<ellipse cx="1180" cy="760" rx="110" ry="22" fill="#8a6a3a"/><rect x="1140" y="470" width="80" height="290" rx="6" fill="#e8dcc2"/>`;
  b += `<path d="M1150 470 q10 30 0 60 M1205 470 q-6 40 4 80" stroke="#cbbd9e" stroke-width="7" fill="none"/>`;
  b += `<line x1="1180" y1="470" x2="1180" y2="446" stroke="#2a1d14" stroke-width="4"/>`;
  b += `<circle cx="1180" cy="400" r="150" fill="url(#flame)"/><path d="M1180 360 Q1208 410 1180 448 Q1152 410 1180 360Z" fill="#ffd58a"/><path d="M1180 392 Q1192 420 1180 444 Q1168 420 1180 392Z" fill="#fff3d0"/>`;
  return svg(b, "#140e0a");
}

function archive() {
  const rand = rng(37);
  let b = "";
  const cols = 8, rows = 6, cw = 180, rh = 130, x0 = (W - cols * cw) / 2, y0 = 120;
  b += `<rect x="${x0 - 30}" y="${y0 - 40}" width="${cols * cw + 60}" height="${rows * rh + 80}" fill="#3a2819"/>`;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = x0 + c * cw + 6, y = y0 + r * rh + 6, w = cw - 12, h = rh - 12;
    const tone = ["#5a3e26", "#62442a", "#553a24"][Math.floor(rand() * 3)];
    b += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${tone}" stroke="#2a1c12" stroke-width="2"/>`;
    b += `<rect x="${x + w / 2 - 34}" y="${y + 22}" width="68" height="34" rx="2" fill="#d8c8a6" stroke="#b08a52" stroke-width="3"/>`;
    b += `<line x1="${x + w / 2 - 22}" y1="${y + 36}" x2="${x + w / 2 + 18 - rand() * 14}" y2="${y + 36}" stroke="#6b5434" stroke-width="2"/><line x1="${x + w / 2 - 22}" y1="${y + 44}" x2="${x + w / 2 + 8 - rand() * 14}" y2="${y + 44}" stroke="#6b5434" stroke-width="2"/>`;
    b += `<path d="M${x + w / 2 - 24} ${y + 84} q24 18 48 0" stroke="#c49a5c" stroke-width="5" fill="none"/>`;
  }
  // Scrolls on top.
  for (let i = 0; i < 6; i++) { const x = x0 + 60 + i * 210 + rand() * 40; b += `<rect x="${r1(x)}" y="${y0 - 88}" width="150" height="34" rx="17" fill="#d8c8a6"/><circle cx="${r1(x)}" cy="${y0 - 71}" r="17" fill="#c2b08a"/><rect x="${r1(x + 70)}" y="${y0 - 88}" width="10" height="34" fill="#8a2f2a"/>`; }
  return svg(b, "#1c140e");
}

/** A gothic hall: towers with pointed windows, some lit. */
function hall(rand, baseY, tone, lit) {
  let b = `<rect x="200" y="${baseY - 360}" width="1200" height="${H - baseY + 360}" fill="${tone}"/>`;
  for (const [x, w, h] of [[160, 140, 560], [740, 120, 680], [1300, 140, 560]]) {
    b += `<rect x="${x}" y="${baseY - h}" width="${w}" height="${h}" fill="${tone}"/><path d="M${x - 10} ${baseY - h} L${x + w / 2} ${baseY - h - 140} L${x + w + 10} ${baseY - h}Z" fill="${tone}"/>`;
  }
  for (let r = 0; r < 3; r++) for (let c = 0; c < 10; c++) {
    const x = 270 + c * 110, y = baseY - 320 + r * 110;
    if (x > 700 && x < 880) continue;
    const on = rand() < 0.45;
    b += `<path d="M${x} ${y + 70} V${y + 18} Q${x + 18} ${y - 6} ${x + 36} ${y + 18} V${y + 70}Z" fill="${on ? lit : "#1a1510"}" opacity="${on ? 0.9 : 1}"/>`;
  }
  b += `<path d="M770 ${baseY} V${baseY - 130} Q800 ${baseY - 180} 830 ${baseY - 130} V${baseY}Z" fill="#1a1510"/>`;
  b += `<circle cx="800" cy="${baseY - 470}" r="36" fill="#d8c8a6" stroke="#3a2e22" stroke-width="6"/><path d="M800 ${baseY - 470} v-22 M800 ${baseY - 470} l14 8" stroke="#3a2e22" stroke-width="4"/>`;
  return b;
}

function rainy() {
  const rand = rng(41);
  let b = `<rect width="${W}" height="${H}" fill="#2b2c2c"/>`;
  for (let i = 0; i < 5; i++) b += `<ellipse cx="${r1(rand() * W)}" cy="${r1(80 + rand() * 160)}" rx="${r1(260 + rand() * 200)}" ry="${r1(60 + rand() * 40)}" fill="#3a3a38" opacity="0.7"/>`;
  b += hall(rand, 900, "#1f1c18", "#d9a85a");
  b += `<rect x="0" y="900" width="${W}" height="100" fill="#171512"/>`;
  let rain = "";
  for (let i = 0; i < 260; i++) { const x = rand() * (W + 200), y = rand() * H, l = 30 + rand() * 40; rain += `M${r1(x)} ${r1(y)}l${r1(-l * 0.25)} ${r1(l)}`; }
  b += `<path d="${rain}" stroke="#b8b6ad" stroke-width="1.4" opacity="0.35"/>`;
  return svg(b, "#2b2c2c");
}

function autumn() {
  const rand = rng(53);
  let b = `<rect width="${W}" height="${H}" fill="#cfb48a"/><rect y="560" width="${W}" height="440" fill="#8a6a3e"/>`;
  b += `<g opacity="0.85">${hall(rand, 760, "#6b4a32", "#f0d6a0")}</g>`;
  b += `<rect x="0" y="760" width="${W}" height="240" fill="#5a4a2a"/><path d="M600 ${H} L780 760 H820 L1000 ${H}Z" fill="#b89a6a"/>`;
  const leaves = ["#b5542a", "#c97a2e", "#9a3a22", "#d9a441", "#8a5a22"];
  for (const tx of [90, 1480, 420, 1200]) {
    const ty = tx === 420 || tx === 1200 ? 800 : 820;
    b += `<path d="M${tx} ${H} V${ty - 140}" stroke="#3a281a" stroke-width="26"/>`;
    for (let i = 0; i < 26; i++) b += `<circle cx="${r1(tx + (rand() - 0.5) * 300)}" cy="${r1(ty - 240 + (rand() - 0.5) * 220)}" r="${r1(40 + rand() * 50)}" fill="${leaves[Math.floor(rand() * leaves.length)]}" opacity="0.9"/>`;
  }
  for (let i = 0; i < 60; i++) { const x = rand() * W, y = 300 + rand() * 700; b += `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="7" ry="3.5" transform="rotate(${Math.round(rand() * 180)} ${r1(x)} ${r1(y)})" fill="${leaves[Math.floor(rand() * leaves.length)]}"/>`; }
  return svg(b, "#cfb48a");
}

function observatory() {
  const rand = rng(67);
  let b = `<defs>${glow("neb", "#5a4a7a", 0.35)}</defs><rect width="${W}" height="${H}" fill="#14121a"/><ellipse cx="400" cy="260" rx="520" ry="240" fill="url(#neb)"/>`;
  let stars = "";
  for (let i = 0; i < 220; i++) stars += `<circle cx="${r1(rand() * W)}" cy="${r1(rand() * 620)}" r="${r1(0.6 + rand() * 1.8)}" fill="#efe2c4" opacity="${r1(0.3 + rand() * 0.7)}"/>`;
  b += stars;
  // Constellations.
  for (const pts of [[[180, 140], [260, 210], [340, 190], [420, 260], [470, 200]], [[1100, 120], [1180, 180], [1260, 150], [1300, 240], [1220, 290]]]) {
    b += `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#c49a5c" stroke-width="1.5" opacity="0.7"/>`;
    for (const [x, y] of pts) b += `<circle cx="${x}" cy="${y}" r="4" fill="#f3e2b8"/>`;
  }
  // Dome with an open slit and a telescope.
  b += `<path d="M420 760 A380 380 0 0 1 1180 760Z" fill="#3a2e24"/><path d="M760 382 L840 382 L860 760 L740 760Z" fill="#14121a"/>`;
  for (let k = 1; k < 5; k++) b += `<path d="M${420 + k * 30} 760 A${380 - k * 30} ${380 - k * 30} 0 0 1 ${1180 - k * 30} 760" fill="none" stroke="#4a3c2e" stroke-width="3"/>`;
  b += `<rect x="760" y="460" width="34" height="230" rx="10" fill="#b08a52" transform="rotate(28 777 575)"/><circle cx="800" cy="700" r="26" fill="#6b5434"/>`;
  b += `<rect x="360" y="760" width="880" height="${H - 760}" fill="#2a2018"/>`;
  for (let i = 0; i < 9; i++) b += `<rect x="${380 + i * 96}" y="800" width="70" height="120" rx="35" fill="#1a1510"/>`;
  return svg(b, "#14121a");
}

const scenes = { library, scholar, candlelight, archive, rainy, autumn, observatory };
for (const [id, draw] of Object.entries(scenes)) {
  const text = draw();
  fs.writeFileSync(path.join(OUT, `${id}.svg`), text);
  console.log(id, (text.length / 1024).toFixed(1) + " KB");
}
