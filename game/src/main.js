// BLACKICE LEDGER — 8 ends, 128 stones, the sheet cracks under every stone.
// Original curling game, no libraries, no network, no assets.
// You (crimson) vs the Ledger AI skip (teal). 8 stones each per end, hammer
// throws last, closest stone to the button scores, blank end keeps hammer.
// The sheet is black ice under pressure: every stone carves a crack line into
// the surface as it slows, the crack web grows denser every end, and a stone
// crossing a crack is grabbed and shoved off line. Sweeping melts a fast lane
// that cuts friction and curl but drains brush stamina. The ledger HUD keeps
// the running account on screen at all times: end-by-end scores, stones left,
// live counting stones, shot-stone distance in centimetres, ice integrity.
// Physics is calibrated so a draw-weight throw stops on the button: hack to
// house is 880px, friction 62px/s^2, draw speed sqrt(2*62*880) = 330px/s.
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 480;
cv.width = W; cv.height = H;

const SHEET = { x: 44, y: 66, w: 1192, h: 330 };
const HOUSE = { x: 1024, y: 231, r12: 144, r8: 100, r4: 54, button: 19 };
const HACK = { x: 144, y: 231 };
const HOG_X = 742;
const STONE_R = 16;
const ENDS = 8, STONES_PER_END = 8;
const FRICTION = 62, SWEEP_FRICTION = 38;
const SPEED_MIN = 248, SPEED_MAX = 528; // draw 330 = power 0.29, takeout 470 = 0.79
const CM_PER_PX = 1.27; // 12-foot ring radius 144px = 1.83m
const YOU = '#e63946', AI = '#12b5a5';

let seed = 11;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function powerToSpeed(p) { return SPEED_MIN + clamp(p, 0, 1) * (SPEED_MAX - SPEED_MIN); }

const G = {
  mode: 'menu', prevMode: 'menu', // menu|aim|charge|slide|aiWait|endScore|over|paused|help
  end: 1, hammer: 'you', turn: 'you',
  thrown: { you: 0, ai: 0 }, score: { you: 0, ai: 0 },
  endScores: [], stones: [], moving: null,
  aimY: HOUSE.y, power: 0, spin: 1, chargeDir: 1,
  cracks: [], carved: [], brush: [], particles: [], trail: [],
  integrity: 100, stamina: 100, sweepHeld: false,
  message: 'Click to start', sub: '', shotCall: 'DRAW', lastShot: '',
  frame: 0, aiTimer: 0, muted: false, difficulty: 1, // 0 club, 1 pro, 2 skip
};

// ---------- the cracking sheet ----------
function seedCracks(end) {
  seed = 5000 + end * 211;
  const veins = [];
  const count = 2 + end; // pressure web denser every end: 3 veins in end 1, 10 in end 8
  for (let i = 0; i < count; i++) {
    const pts = [];
    let x = 360 + rnd() * 560, y = SHEET.y + 26 + rnd() * (SHEET.h - 52);
    let ang = (rnd() - 0.5) * 1.2;
    for (let s = 0; s < 8; s++) {
      pts.push({ x, y });
      ang += (rnd() - 0.5) * 1.5;
      x += Math.cos(ang) * (30 + rnd() * 36);
      y = clamp(y + Math.sin(ang) * (30 + rnd() * 36), SHEET.y + 14, SHEET.y + SHEET.h - 14);
    }
    veins.push(pts);
  }
  return veins;
}
function nearCrack(p) {
  for (const vein of G.cracks) for (const pt of vein)
    if (Math.hypot(p.x - pt.x, p.y - pt.y) < 24) return true;
  for (const c of G.carved)
    if (Math.hypot(p.x - c.x, p.y - c.y) < 18) return true;
  return false;
}

// ---------- match flow ----------
function resetMatch() {
  G.end = 1; G.score = { you: 0, ai: 0 }; G.endScores = []; G.hammer = 'you';
  startEnd();
}
function startEnd() {
  G.stones = []; G.thrown = { you: 0, ai: 0 };
  G.brush = []; G.trail = []; G.carved = [];
  G.cracks = seedCracks(G.end);
  G.integrity = Math.max(24, 100 - (G.end - 1) * 11);
  G.stamina = 100;
  G.turn = G.hammer === 'you' ? 'ai' : 'you'; // non-hammer first, hammer last
  G.message = 'END ' + G.end + ' OF 8 — ' + (G.hammer === 'you' ? 'YOU HOLD THE HAMMER' : 'AI HOLDS THE HAMMER');
  G.sub = 'Ice integrity ' + G.integrity + '% · ' + G.cracks.length + ' pressure veins · every stone carves the sheet';
  nextTurn();
}
function stonesLeft(team) { return STONES_PER_END - G.thrown[team]; }
function counting() {
  const inHouse = G.stones.filter(s => dist(s, HOUSE) <= HOUSE.r12 + STONE_R * 0.5)
    .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE));
  if (!inHouse.length) return { team: null, points: 0, shot: null, list: [] };
  const team = inHouse[0].team;
  let points = 0;
  for (const s of inHouse) { if (s.team === team) points++; else break; }
  return { team, points, shot: inHouse[0], list: inHouse.slice(0, points) };
}
function callShot(team) {
  const c = counting();
  if (c.team && c.team !== team) return stonesLeft(team) === 1 ? 'DRAW TO STEAL' : 'TAKEOUT';
  if (c.team === team && dist(c.shot, HOUSE) < HOUSE.r4) return 'GUARD';
  if (c.team === team) return 'DRAW BEHIND';
  return 'DRAW';
}
function nextTurn() {
  if (G.thrown.you >= STONES_PER_END && G.thrown.ai >= STONES_PER_END) return scoreEnd();
  if (stonesLeft(G.turn) <= 0) G.turn = G.turn === 'you' ? 'ai' : 'you';
  G.shotCall = callShot(G.turn);
  if (G.turn === 'ai') { G.mode = 'aiWait'; G.aiTimer = 50; }
  else { G.mode = 'aim'; G.power = 0; }
}
function throwStone(team, targetY, power, spin) {
  const dx = HOUSE.x - HACK.x, dy = targetY - HACK.y;
  const len = Math.hypot(dx, dy), speed = powerToSpeed(power);
  const stone = {
    team, x: HACK.x, y: HACK.y, n: G.thrown[team] + 1,
    vx: dx / len * speed, vy: dy / len * speed,
    spin, moving: true, swept: 0, carvedAt: 0,
  };
  G.stones.push(stone); G.moving = stone; G.thrown[team]++;
  G.mode = 'slide'; G.trail = [];
  blip(team === 'you' ? 330 : 245, 0.12, 'triangle');
}
function scoreEnd() {
  const c = counting();
  let text = 'BLANK END — hammer stays';
  const row = { you: 0, ai: 0 };
  if (c.team) {
    G.score[c.team] += c.points; row[c.team] = c.points;
    text = (c.team === 'you' ? 'YOU SCORE ' : 'AI SCORES ') + c.points +
      ' · shot stone ' + Math.round(dist(c.shot, HOUSE) * CM_PER_PX) + 'cm';
    G.hammer = c.team === 'you' ? 'ai' : 'you'; // scorer gives up hammer
  }
  G.endScores.push(row);
  G.message = text;
  G.sub = 'Ledger YOU ' + G.score.you + ' — ' + G.score.ai + ' AI after ' + G.end + ' of 8 ends';
  G.mode = 'endScore'; G.aiTimer = 210;
  statusEl.textContent = text + '. ' + G.sub;
}
function afterEnd() {
  if (G.end >= ENDS) {
    G.mode = 'over';
    G.message = G.score.you > G.score.ai ? 'YOU WIN THE BLACKICE LEDGER' :
      G.score.you < G.score.ai ? 'THE LEDGER AI WINS' : 'DEAD HEAT ON BLACK ICE';
    G.sub = 'Final YOU ' + G.score.you + ' — ' + G.score.ai + ' AI · 128 stones thrown · click to play again';
    statusEl.textContent = G.message + '. ' + G.sub;
  } else { G.end++; startEnd(); }
}

// ---------- AI skip: searches candidate shots on a physics clone ----------
function simulate(stones, team, targetY, power, spin) {
  const clone = stones.map(s => ({ ...s }));
  const dx = HOUSE.x - HACK.x, dy = targetY - HACK.y, len = Math.hypot(dx, dy);
  const speed = powerToSpeed(power);
  const shot = { team, x: HACK.x, y: HACK.y, vx: dx / len * speed, vy: dy / len * speed, spin, moving: true };
  clone.push(shot);
  for (let t = 0; t < 60 * 16; t++) {
    if (!stepStones(clone, 1 / 60, false)) break;
  }
  clone.splice(clone.indexOf(shot), 0);
  return { clone, shot };
}
function scorePosition(clone, team) {
  const inHouse = clone.filter(s => dist(s, HOUSE) <= HOUSE.r12 + STONE_R * 0.5)
    .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE));
  if (!inHouse.length) return -40;
  const winner = inHouse[0].team;
  let pts = 0;
  for (const s of inHouse) { if (s.team === winner) pts++; else break; }
  const shotCm = dist(inHouse[0], HOUSE) * CM_PER_PX;
  return (winner === team ? 1 : -1) * (pts * 100 - shotCm);
}
function aiThrow() {
  const err = [0.055, 0.032, 0.016][G.difficulty];
  let best = null;
  for (const targetY of [HOUSE.y - 70, HOUSE.y - 35, HOUSE.y, HOUSE.y + 35, HOUSE.y + 70])
    for (const power of [0.16, 0.23, 0.29, 0.35, 0.55, 0.79])
      for (const spin of [-1, 1]) {
        const { clone } = simulate(G.stones, 'ai', targetY, power, spin);
        const value = scorePosition(clone, 'ai') + rnd() * 6;
        if (!best || value > best.value) best = { value, targetY, power, spin };
      }
  G.message = 'AI SKIP THROWS — ' + G.shotCall;
  throwStone('ai', best.targetY + (rnd() - 0.5) * 2 * err * 300,
    clamp(best.power + (rnd() - 0.5) * 2 * err, 0.05, 1), best.spin);
}

// ---------- physics ----------
function stepStones(stones, dt, sweeping) {
  let anyMoving = false;
  for (const s of stones) {
    const sp = Math.hypot(s.vx, s.vy);
    if (sp < 4) { s.vx = 0; s.vy = 0; s.moving = false; continue; }
    anyMoving = true; s.moving = true;
    const swept = sweeping && s === G.moving && s.team === 'you' && G.stamina > 0;
    let friction = swept ? SWEEP_FRICTION : FRICTION;
    if (nearCrack(s)) {
      friction += 46; // cracked ice grabs
      s.vy += (s.y < HOUSE.y ? -1 : 1) * 22 * dt; // and shoves off line
    }
    const curl = s.spin * (swept ? 4 : 15) * clamp(1 - sp / 560, 0, 1);
    s.vy += curl * dt;
    const nsp = Math.max(0, Math.hypot(s.vx, s.vy) - friction * dt);
    const cur = Math.hypot(s.vx, s.vy) || 1;
    s.vx = s.vx / cur * nsp; s.vy = s.vy / cur * nsp;
    s.x += s.vx * dt; s.y += s.vy * dt;
  }
  for (let i = 0; i < stones.length; i++) for (let j = i + 1; j < stones.length; j++) {
    const a = stones[i], b = stones[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < STONE_R * 2) {
      const nx = dx / d, ny = dy / d, overlap = (STONE_R * 2 - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (p > 0) {
        const rest = 0.92;
        a.vx -= p * rest * nx; a.vy -= p * rest * ny;
        b.vx += p * rest * nx; b.vy += p * rest * ny;
        a.moving = b.moving = true;
        if (stones === G.stones) {
          spawnParticles((a.x + b.x) / 2, (a.y + b.y) / 2, '#ffffff', 9);
          blip(135, 0.08, 'square');
        }
      }
    }
  }
  return anyMoving;
}
function stepLive(dt) {
  const sweeping = G.sweepHeld && G.moving && G.moving.team === 'you';
  if (sweeping && G.stamina > 0) {
    G.stamina = Math.max(0, G.stamina - dt * 16);
    G.moving.swept += dt;
    G.brush.push({ x: G.moving.x + 24, y: G.moving.y, life: 1 });
    if (G.brush.length > 240) G.brush.shift();
  } else if (G.mode !== 'slide') {
    G.stamina = Math.min(100, G.stamina + dt * 22);
  }
  const m = G.moving;
  if (m && G.frame % 2 === 0) G.trail.push({ x: m.x, y: m.y });
  // the stone carves the sheet as it slows: its own crack line stays behind
  if (m && Math.hypot(m.vx, m.vy) < 190 && G.frame - m.carvedAt > 7) {
    m.carvedAt = G.frame;
    G.carved.push({ x: m.x, y: m.y });
    if (G.carved.length > 420) G.carved.shift();
  }
  const anyMoving = stepStones(G.stones, dt, sweeping);
  G.stones = G.stones.filter(s => {
    const out = s.x > HOUSE.x + HOUSE.r12 + 52 || s.y < SHEET.y - 4 ||
      s.y > SHEET.y + SHEET.h + 4 || s.x < SHEET.x - 26;
    if (out) spawnParticles(clamp(s.x, SHEET.x, SHEET.x + SHEET.w), clamp(s.y, SHEET.y, SHEET.y + SHEET.h), '#9fd8ff', 7);
    return !out;
  });
  // hog-line rule: a stone that never reaches the hog line is removed
  if (!anyMoving && G.mode === 'slide') {
    if (m && G.stones.includes(m) && m.x < HOG_X) {
      G.stones = G.stones.filter(s => s !== m);
      G.lastShot = 'HOGGED — stone removed';
    } else if (m && G.stones.includes(m)) {
      G.lastShot = (m.team === 'you' ? 'YOU' : 'AI') + ' stone ' + m.n + ' rests ' +
        Math.round(dist(m, HOUSE) * CM_PER_PX) + 'cm from the button';
    } else G.lastShot = 'Stone through the house and out';
    G.moving = null;
    G.turn = G.turn === 'you' ? 'ai' : 'you';
    nextTurn();
  }
}
function spawnParticles(x, y, color, n) {
  for (let i = 0; i < n; i++) G.particles.push({
    x, y, vx: (rnd() - 0.5) * 120, vy: (rnd() - 0.5) * 120, life: 1, color,
  });
}

// ---------- rendering ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, font, color, align) {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left';
  ctx.fillText(str, x, y);
}
function drawSheet() {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a1c2c'); bg.addColorStop(1, '#050d16');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#10344e'; ctx.fillRect(0, 56, W, 8); ctx.fillRect(0, 400, W, 8);
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = i % 3 ? 'rgba(140,210,255,.45)' : 'rgba(255,210,120,.65)';
    ctx.fillRect(10 + (i * 131) % 1260, 58 + (i % 2) * 3, 3, 3);
    ctx.fillRect(10 + (i * 149) % 1260, 402 + (i % 2) * 3, 3, 3);
  }
  const ice = ctx.createLinearGradient(SHEET.x, SHEET.y, SHEET.x + SHEET.w, SHEET.y);
  ice.addColorStop(0, '#e3f2ff'); ice.addColorStop(0.55, '#c9e6fb'); ice.addColorStop(1, '#eef8ff');
  rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 16); ctx.fillStyle = ice; ctx.fill();
  ctx.save(); rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 16); ctx.clip();
  seed = 42; ctx.fillStyle = 'rgba(255,255,255,.5)';
  for (let i = 0; i < 520; i++) ctx.fillRect(SHEET.x + rnd() * SHEET.w, SHEET.y + rnd() * SHEET.h, 2, 2);
  ctx.strokeStyle = 'rgba(30,90,150,.4)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(SHEET.x, HOUSE.y); ctx.lineTo(SHEET.x + SHEET.w, HOUSE.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(230,57,70,.6)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(HOG_X, SHEET.y); ctx.lineTo(HOG_X, SHEET.y + SHEET.h); ctx.stroke();
  ctx.strokeStyle = 'rgba(30,90,150,.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(HOUSE.x, SHEET.y); ctx.lineTo(HOUSE.x, SHEET.y + SHEET.h); ctx.stroke();
  // pressure veins + carved crack lines
  for (const vein of G.cracks) {
    ctx.strokeStyle = 'rgba(16,96,175,.8)'; ctx.lineWidth = 3.6; ctx.lineJoin = 'round';
    ctx.beginPath(); vein.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); vein.forEach((p, i) => i ? ctx.lineTo(p.x, p.y - 2) : ctx.moveTo(p.x, p.y - 2)); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(16,96,175,.55)';
  for (const c of G.carved) { ctx.beginPath(); ctx.arc(c.x, c.y, 2.4, 0, 7); ctx.fill(); }
  for (const b of G.brush) {
    ctx.fillStyle = 'rgba(64,190,255,' + (0.22 * b.life) + ')';
    ctx.beginPath(); ctx.ellipse(b.x, b.y, 20, 7.5, 0, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,170,60,.85)'; ctx.lineWidth = 3; ctx.setLineDash([2, 7]);
  ctx.beginPath(); G.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  rr(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 16);
  ctx.strokeStyle = '#7fc4f2'; ctx.lineWidth = 3; ctx.stroke();
  const ring = (r, c) => { ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, 7); ctx.fillStyle = c; ctx.fill(); };
  ring(HOUSE.r12, '#1d6fd1'); ring(HOUSE.r8, '#f4faff'); ring(HOUSE.r4, '#e63946'); ring(HOUSE.button, '#f4faff');
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 5, 0, 7); ctx.fillStyle = '#10344e'; ctx.fill();
  ctx.fillStyle = '#10344e'; rr(HACK.x - 24, HACK.y - 28, 13, 56, 5); ctx.fill();
  text('HACK', HACK.x - 18, HACK.y + 50, '700 12px system-ui', '#ffffff', 'center');
  text('HOG LINE', HOG_X, SHEET.y + 18, '700 12px system-ui', '#ffffff', 'center');
  text('THE HOUSE', HOUSE.x, HOUSE.y - HOUSE.r12 - 8, '800 13px system-ui', '#ffffff', 'center');
  text('10m', 430, SHEET.y + SHEET.h - 10, '700 12px system-ui', 'rgba(16,52,78,.75)', 'center');
  text('20m', 700, SHEET.y + SHEET.h - 10, '700 12px system-ui', 'rgba(16,52,78,.75)', 'center');
  text('FREE GUARD ZONE', 850, SHEET.y + 18, '700 11px system-ui', 'rgba(16,52,78,.7)', 'center');
}
function drawStone(s, countingStone) {
  ctx.beginPath(); ctx.ellipse(s.x + 4, s.y + 6, STONE_R, STONE_R * 0.8, 0, 0, 7);
  ctx.fillStyle = 'rgba(10,40,70,.35)'; ctx.fill();
  const g = ctx.createRadialGradient(s.x - 6, s.y - 7, 3, s.x, s.y, STONE_R + 2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#ccd9e6'); g.addColorStop(1, '#7e93a8');
  ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R, 0, 7); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = countingStone ? '#ffb703' : '#42586e';
  ctx.lineWidth = countingStone ? 3.4 : 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(s.x, s.y, 10, 0, 7);
  ctx.fillStyle = s.team === 'you' ? YOU : AI; ctx.fill();
  text(String(s.n || ''), s.x, s.y + 3.5, '900 9px system-ui', '#ffffff', 'center');
}
function drawSweepers() {
  const m = G.moving;
  if (!m || m.team !== 'you' || G.mode !== 'slide') return;
  for (const side of [-1, 1]) {
    const x = m.x + 30, y = m.y + side * 34;
    const bob = Math.sin(G.frame * 0.55 + side) * 3;
    ctx.fillStyle = '#e63946'; rr(x - 9, y - 15 + bob, 18, 26, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - 22 + bob, 8, 0, 7); ctx.fillStyle = '#ffd9b3'; ctx.fill();
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(x - 4, y + 2); ctx.lineTo(m.x + 12, m.y + side * 9); ctx.stroke();
    ctx.fillStyle = '#ffb703'; rr(m.x + 6, m.y + side * 9 - 4, 13, 8, 3); ctx.fill();
  }
  if (G.sweepHeld && G.stamina > 0)
    text('SWEEP!', m.x + 34, m.y - 52, '900 21px system-ui', '#e63946', 'center');
}
function drawAim() {
  if (G.mode !== 'aim' && G.mode !== 'charge') return;
  drawStone({ x: HACK.x, y: HACK.y, team: 'you', n: G.thrown.you + 1 }, false);
  const { shot } = simulate(G.stones, 'you', G.aimY, G.mode === 'charge' ? G.power : 0.29, G.spin);
  ctx.strokeStyle = 'rgba(255,183,3,.95)'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
  ctx.beginPath(); ctx.moveTo(HACK.x, HACK.y);
  ctx.quadraticCurveTo(600, (HACK.y + G.aimY) / 2 + G.spin * 42, shot.x, shot.y);
  ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(shot.x, shot.y, 14, 0, 7);
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 3; ctx.stroke();
  text('stops ' + Math.round(dist(shot, HOUSE) * CM_PER_PX) + 'cm', shot.x, shot.y - 22,
    '800 13px system-ui', '#10344e', 'center');
  text('Aim mouse/↑↓ · hold SPACE or mouse = power · A/D curl · release throws', 92, 92,
    '800 14px system-ui', '#10344e');
  text('Sliding: hold mouse or S to SWEEP — melted lane runs farther + straighter', 92, 112,
    '800 14px system-ui', '#10344e');
}
function pips(team, x, y) {
  for (let i = 0; i < STONES_PER_END; i++) {
    ctx.beginPath(); ctx.arc(x + i * 20, y, 7.5, 0, 7);
    ctx.fillStyle = i < stonesLeft(team) ? (team === 'you' ? YOU : AI) : 'rgba(255,255,255,.16)';
    ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1.3; ctx.stroke();
  }
}
function drawHUD() {
  ctx.fillStyle = 'rgba(4,18,32,.95)'; ctx.fillRect(0, 0, W, 54);
  text('BLACKICE LEDGER', 16, 35, '900 25px system-ui', '#ffffff');
  text('8 ENDS · 128 STONES', 252, 35, '700 13px system-ui', '#9fd8ff');
  text('END ' + G.end + '/8', 452, 36, '900 23px system-ui', '#ffd166', 'center');
  text('YOU ' + G.score.you + ' — ' + G.score.ai + ' AI', 620, 36, '900 23px system-ui', '#ffffff', 'center');
  text('HAMMER ' + (G.hammer === 'you' ? 'YOU' : 'AI'), 792, 36, '900 18px system-ui',
    G.hammer === 'you' ? '#ff8fa3' : '#5eead4', 'center');
  text('ICE ' + G.integrity + '%', 918, 36, '800 16px system-ui',
    G.integrity < 55 ? '#ff6b6b' : '#7bf1a8', 'center');
  const c = counting();
  text(c.team ? 'COUNTING ' + (c.team === 'you' ? 'YOU' : 'AI') + ' ' + c.points : 'NO COUNT',
    1052, 36, '900 16px system-ui', '#ffd166', 'center');
  text(G.shotCall, 1206, 36, '900 15px system-ui', '#ffd166', 'center');
  // bottom ledger bar
  ctx.fillStyle = 'rgba(4,18,32,.95)'; ctx.fillRect(0, 410, W, 70);
  text('YOU', 16, 432, '800 13px system-ui', '#ff8fa3'); pips('you', 58, 428);
  text('AI', 16, 456, '800 13px system-ui', '#5eead4'); pips('ai', 58, 452);
  // weight meter with labelled zones: guard / draw / takeout
  const mx = 252, mw = 300;
  ctx.fillStyle = 'rgba(255,255,255,.16)'; rr(mx, 434, mw, 14, 7); ctx.fill();
  const pg = ctx.createLinearGradient(mx, 0, mx + mw, 0);
  pg.addColorStop(0, '#7bf1a8'); pg.addColorStop(0.45, '#ffd166'); pg.addColorStop(1, '#e63946');
  ctx.fillStyle = pg; rr(mx, 434, mw * clamp(G.power, 0, 1), 14, 7); ctx.fill();
  for (const [p, label] of [[0.16, 'GUARD'], [0.29, 'DRAW'], [0.79, 'TAKEOUT']]) {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(mx + mw * p, 430, 2, 22);
    text(label, mx + mw * p, 466, '700 10px system-ui', '#9fd8ff', 'center');
  }
  text('WEIGHT', mx, 428, '800 11px system-ui', '#ffffff');
  text('CURL ' + (G.spin > 0 ? 'IN' : 'OUT'), mx + mw + 18, 446, '800 13px system-ui', '#ffffff');
  // brush stamina
  text('BRUSH', 700, 428, '800 11px system-ui', '#ffffff');
  ctx.fillStyle = 'rgba(255,255,255,.16)'; rr(700, 434, 120, 12, 6); ctx.fill();
  ctx.fillStyle = G.stamina > 30 ? '#7bf1a8' : '#ff6b6b';
  rr(700, 434, 120 * G.stamina / 100, 12, 6); ctx.fill();
  text(Math.round(G.stamina) + '%', 762, 466, '700 11px system-ui', '#9fd8ff', 'center');
  // end-by-end ledger
  text('LEDGER', 856, 428, '800 11px system-ui', '#ffffff');
  for (let e = 0; e < ENDS; e++) {
    const x = 856 + e * 38, row = G.endScores[e];
    ctx.fillStyle = e + 1 === G.end ? 'rgba(255,209,102,.28)' : 'rgba(255,255,255,.1)';
    rr(x, 434, 33, 26, 5); ctx.fill();
    text(String(e + 1), x + 16, 446, '700 10px system-ui', '#9fd8ff', 'center');
    text(row ? row.you + '-' + row.ai : '·', x + 16, 458, '800 11px system-ui', '#ffffff', 'center');
  }
  text(G.lastShot || G.message, 1264, 428, '800 13px system-ui', '#ffd166', 'right');
  text('P pause · R restart · M mute · H help', 1264, 466, '600 11px system-ui', '#9fd8ff', 'right');
}
function drawOverlay() {
  if (!['menu', 'over', 'paused', 'endScore', 'help'].includes(G.mode)) return;
  ctx.fillStyle = 'rgba(3,14,26,.6)'; ctx.fillRect(0, 54, W, 356);
  text(G.mode === 'menu' ? 'BLACKICE LEDGER' : G.mode === 'paused' ? 'PAUSED' :
    G.mode === 'help' ? 'HOW TO PLAY' : G.message, W / 2, 176, '900 52px system-ui', '#ffffff', 'center');
  text(G.mode === 'menu' ? '8 ENDS · 128 STONES · THE SHEET CRACKS UNDER EVERY STONE' : G.sub,
    W / 2, 216, '800 20px system-ui', '#ffd166', 'center');
  const lines = G.mode === 'menu' ? [
    'Aim with the mouse, hold to charge weight, release to throw. A/D sets curl.',
    'Sweep (hold mouse / S) to melt a fast lane — brush stamina drains.',
    'Every stone carves a crack line; cracks grab and shove later stones.',
    'Closest to the button scores. Hammer throws last. Click to start.',
    'Difficulty: 1 Club · 2 Pro · 3 Skip   (now: ' + ['Club', 'Pro', 'Skip'][G.difficulty] + ')',
  ] : G.mode === 'help' ? [
    'Mouse / ArrowUp / ArrowDown aim · hold SPACE or mouse for weight, release throws.',
    'Weight zones: GUARD stops short, DRAW reaches the button, TAKEOUT removes stones.',
    'A/D curl in/out · sweep while sliding · hogged stones are removed.',
    'P pause · R restart · M mute · H close help',
  ] : ['Click / Space to continue · R restart · P pause · M mute'];
  lines.forEach((l, i) => text(l, W / 2, 258 + i * 28, '600 17px system-ui', '#dff3ff', 'center'));
}
function draw() {
  drawSheet();
  const c = counting();
  for (const s of G.stones) drawStone(s, c.list.includes(s));
  drawAim(); drawSweepers();
  for (const p of G.particles) {
    ctx.globalAlpha = p.life; ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
  drawHUD(); drawOverlay();
}

// ---------- audio (WebAudio, no assets) ----------
let audio = null;
function blip(freq, dur, type) {
  if (G.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.07, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* audio optional */ }
}

// ---------- input ----------
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
cv.addEventListener('pointermove', e => {
  const p = canvasPos(e);
  if (G.mode === 'aim' || G.mode === 'charge')
    G.aimY = clamp(p.y, SHEET.y + 22, SHEET.y + SHEET.h - 22);
});
cv.addEventListener('pointerdown', () => {
  if (G.mode === 'menu' || G.mode === 'over') return resetMatch();
  if (G.mode === 'endScore') return afterEnd();
  if (G.mode === 'aim') { G.mode = 'charge'; G.power = 0; G.chargeDir = 1; }
  else if (G.mode === 'slide') G.sweepHeld = true;
});
window.addEventListener('pointerup', () => {
  G.sweepHeld = false;
  if (G.mode === 'charge') {
    G.message = 'YOU THROW — ' + G.shotCall;
    throwStone('you', G.aimY, clamp(G.power, 0.05, 1), G.spin);
  }
});
const keys = {};
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (e.key === ' ') {
    e.preventDefault();
    if (G.mode === 'menu' || G.mode === 'over') resetMatch();
    else if (G.mode === 'endScore') afterEnd();
    else if (G.mode === 'aim') { G.mode = 'charge'; G.power = 0; G.chargeDir = 1; }
    else if (G.mode === 'slide') G.sweepHeld = true;
  }
  if (k === 's' && G.mode === 'slide') G.sweepHeld = true;
  if (k === 'a') G.spin = -1;
  if (k === 'd') G.spin = 1;
  if (k === 'm') G.muted = !G.muted;
  if (k === 'r') resetMatch();
  if (k === '1' || k === '2' || k === '3') G.difficulty = Number(k) - 1;
  if (k === 'p') {
    if (G.mode === 'paused') G.mode = G.prevMode;
    else if (!['menu', 'over'].includes(G.mode)) { G.prevMode = G.mode; G.mode = 'paused'; }
  }
  if (k === 'h') {
    if (G.mode === 'help') G.mode = G.prevMode;
    else { G.prevMode = G.mode; G.mode = 'help'; }
  }
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (k === 's' || e.key === ' ') G.sweepHeld = false;
  if (e.key === ' ' && G.mode === 'charge') {
    G.message = 'YOU THROW — ' + G.shotCall;
    throwStone('you', G.aimY, clamp(G.power, 0.05, 1), G.spin);
  }
});

// ---------- deterministic screenshot scenes (real game state, ?shot=...) ----------
function shotScene(name) {
  G.end = 5; G.score = { you: 6, ai: 4 }; G.hammer = 'you';
  G.endScores = [{ you: 2, ai: 0 }, { you: 0, ai: 2 }, { you: 3, ai: 0 }, { you: 1, ai: 2 }];
  G.cracks = seedCracks(5); G.integrity = 56; G.stamina = 63;
  const put = (team, n, x, y) => G.stones.push({ team, n, x, y, vx: 0, vy: 0, spin: 1, moving: false });
  put('you', 5, HOUSE.x - 16, HOUSE.y - 10); put('ai', 5, HOUSE.x + 42, HOUSE.y + 28);
  put('you', 4, HOUSE.x - 70, HOUSE.y + 54); put('ai', 4, HOUSE.x - 112, HOUSE.y - 64);
  put('you', 3, 838, 168); put('ai', 3, 786, 322); put('you', 2, 692, 142); put('ai', 2, 640, 150);
  G.thrown = { you: 5, ai: 5 }; G.turn = 'you'; G.shotCall = 'GUARD';
  for (let i = 0; i < 44; i++) G.brush.push({ x: 300 + i * 13, y: 292 - i * 1.1, life: 1 });
  for (let i = 0; i < 38; i++) G.trail.push({ x: 240 + i * 16, y: 308 - i * 1.4 });
  for (let i = 0; i < 60; i++) G.carved.push({ x: 320 + i * 11, y: 300 - i * 0.9 + Math.sin(i) * 3 });
  G.lastShot = 'YOU stone 5 rests 24cm from the button';
  if (name === 'cover') {
    G.mode = 'slide'; G.sweepHeld = true;
    G.message = 'SWEEP! MELTED LANE = FARTHER + STRAIGHTER';
    const s = { team: 'you', n: 6, x: 812, y: 238, vx: 120, vy: 0, spin: 1, moving: true, swept: 1, carvedAt: 0 };
    G.stones.push(s); G.moving = s; G.thrown.you = 6;
  } else if (name === 'aim') {
    G.mode = 'charge'; G.power = 0.29; G.aimY = HOUSE.y - 24; G.spin = 1;
    G.message = 'YOUR SHOT — DRAW TO THE BUTTON';
  } else if (name === 'house') {
    G.end = 7; G.score = { you: 8, ai: 7 }; G.integrity = 34;
    G.endScores.push({ you: 2, ai: 1 }, { you: 0, ai: 2 });
    G.mode = 'endScore'; G.message = 'YOU SCORE 2 · shot stone 24cm';
    G.sub = 'Ledger YOU 8 — 7 AI after 7 of 8 ends · hammer passes to AI';
  } else if (name === 'final') {
    G.end = 8; G.score = { you: 9, ai: 8 }; G.integrity = 24;
    G.endScores.push({ you: 2, ai: 1 }, { you: 0, ai: 2 }, { you: 1, ai: 1 });
    G.mode = 'over'; G.message = 'YOU WIN THE BLACKICE LEDGER';
    G.sub = 'Final YOU 9 — 8 AI · 128 stones thrown · click to play again';
  } else { G.mode = 'menu'; }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) shotScene(shot); else G.cracks = seedCracks(1);

// ---------- main loop ----------
let last = performance.now();
function loop(now) {
  const dt = clamp((now - last) / 1000, 0, 0.033); last = now; G.frame++;
  if (!shot && !['paused', 'help'].includes(G.mode)) {
    if (keys['arrowup']) G.aimY = clamp(G.aimY - 260 * dt, SHEET.y + 22, SHEET.y + SHEET.h - 22);
    if (keys['arrowdown']) G.aimY = clamp(G.aimY + 260 * dt, SHEET.y + 22, SHEET.y + SHEET.h - 22);
    if (G.mode === 'charge') {
      G.power += G.chargeDir * dt * 0.55; // slow enough to hit the draw zone
      if (G.power > 1) { G.power = 1; G.chargeDir = -1; }
      if (G.power < 0) { G.power = 0; G.chargeDir = 1; }
    }
    if (G.mode === 'aiWait' && --G.aiTimer <= 0) aiThrow();
    if (G.mode === 'endScore' && --G.aiTimer <= 0) afterEnd();
    if (G.mode === 'slide') stepLive(dt);
    for (const b of G.brush) b.life -= dt * 0.07;
    G.brush = G.brush.filter(b => b.life > 0.15);
    for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 1.6; }
    G.particles = G.particles.filter(p => p.life > 0);
  }
  draw();
  requestAnimationFrame(loop);
}
draw();
requestAnimationFrame(loop);
