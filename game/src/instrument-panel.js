// instrument-panel.js — lit gauges and the heads-up display.
// One job: instruments that look flown rather than drawn. Artificial
// horizon, airspeed, altimeter, vertical speed, compass strip,
// throttle and fuel, warning lamps — all live, all readable shrunk.

import { altitudeFt, headingDeg } from './flight-model.js';

const INK = '#e8f3e4';
const DIM = '#9db8a4';
const AMBER = '#ffb43c';
const RED = '#ff5040';
const GREEN = '#3ee08a';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function gaugeFace(ctx, x, y, r, label) {
  const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.15, x, y, r);
  g.addColorStop(0, '#33473c');
  g.addColorStop(0.75, '#16241d');
  g.addColorStop(1, '#0b1511');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#c8a24a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r - 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r - 9);
}

function needle(ctx, x, y, r, angle, color = '#ffd76a') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-r * 0.18, 3.4);
  ctx.lineTo(r * 0.8, 0);
  ctx.lineTo(-r * 0.18, -3.4);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#e8e2cf';
  ctx.fill();
  ctx.strokeStyle = '#5a4a26';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function ticks(ctx, x, y, r, from, to, count, labels) {
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= count; i++) {
    const a = from + ((to - from) * i) / count;
    const inner = i % 2 === 0 ? r * 0.78 : r * 0.85;
    ctx.lineWidth = i % 2 === 0 ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93);
    ctx.stroke();
    if (labels && labels[i] !== undefined) {
      ctx.fillText(labels[i], x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6);
    }
  }
  ctx.textBaseline = 'alphabetic';
}

const A0 = Math.PI * 0.75; // gauge sweep start (lower left)
const A1 = Math.PI * 2.25; // sweep end (lower right)

export function drawAirspeed(ctx, x, y, r, speedKt) {
  gaugeFace(ctx, x, y, r, 'AIRSPEED KT');
  // Coloured arcs: white flap range, green normal, yellow caution, red line.
  const arc = (fromKt, toKt, color) => {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.88, A0 + (A1 - A0) * (fromKt / 200), A0 + (A1 - A0) * (toKt / 200));
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.stroke();
  };
  arc(38, 92, '#e8e2cf');
  arc(52, 140, GREEN);
  arc(140, 168, AMBER);
  arc(168, 200, RED);
  ticks(ctx, x, y, r, A0, A1, 10, ['0', '', '40', '', '80', '', '120', '', '160', '', '200']);
  needle(ctx, x, y, r, A0 + (A1 - A0) * Math.min(1, speedKt / 200));
  digital(ctx, x, y + r * 0.42, Math.round(speedKt) + '');
}

export function drawAltimeter(ctx, x, y, r, altFt) {
  gaugeFace(ctx, x, y, r, 'ALTITUDE FT');
  ticks(ctx, x, y, r, -Math.PI / 2, Math.PI * 1.5, 10,
    ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '']);
  const hundreds = ((altFt % 1000) / 1000) * Math.PI * 2 - Math.PI / 2;
  const thousands = ((altFt % 10000) / 10000) * Math.PI * 2 - Math.PI / 2;
  needle(ctx, x, y, r * 0.72, thousands, '#9fd8ff');
  needle(ctx, x, y, r, hundreds);
  digital(ctx, x, y + r * 0.42, Math.round(altFt).toLocaleString('en-US'));
}

export function drawVerticalSpeed(ctx, x, y, r, vsFpm) {
  gaugeFace(ctx, x, y, r, 'VERT SPEED');
  ticks(ctx, x, y, r, A0, A1, 8, ['-20', '', '-10', '', '0', '', '+10', '', '+20']);
  const clamped = Math.max(-2000, Math.min(2000, vsFpm));
  needle(ctx, x, y, r, Math.PI * 1.5 + (clamped / 2000) * Math.PI * 0.75);
  digital(ctx, x, y + r * 0.42, (vsFpm >= 0 ? '+' : '') + Math.round(vsFpm / 10) * 10);
}

export function drawAttitude(ctx, x, y, r, pitch, bank) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-bank);
  const horizonY = pitch * r * 1.5;
  const sky = ctx.createLinearGradient(0, -r, 0, horizonY);
  sky.addColorStop(0, '#7ec8ee');
  sky.addColorStop(1, '#d9f0f7');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6 + horizonY);
  const ground = ctx.createLinearGradient(0, horizonY, 0, r);
  ground.addColorStop(0, '#3f9e57');
  ground.addColorStop(1, '#1c5c33');
  ctx.fillStyle = ground;
  ctx.fillRect(-r * 1.6, horizonY, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-r * 1.6, horizonY);
  ctx.lineTo(r * 1.6, horizonY);
  ctx.stroke();
  // Pitch ladder
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = horizonY - (deg * Math.PI / 180) * r * 1.5;
    const half = Math.abs(deg) === 10 ? r * 0.34 : r * 0.2;
    ctx.beginPath();
    ctx.moveTo(-half, ly);
    ctx.lineTo(half, ly);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y);
  ctx.lineTo(x - r * 0.2, y);
  ctx.lineTo(x - r * 0.2, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y);
  ctx.lineTo(x + r * 0.2, y);
  ctx.lineTo(x + r * 0.2, y + r * 0.14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd76a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#c8a24a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', x, y + r - 9);
}

function digital(ctx, x, y, text) {
  ctx.font = 'bold 15px ui-monospace, monospace';
  const w = ctx.measureText(text).width + 14;
  roundRect(ctx, x - w / 2, y - 11, w, 20, 4);
  ctx.fillStyle = 'rgba(4,18,12,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(62,224,138,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#7dffb0';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y + 4);
}

export function drawCompassStrip(ctx, cx, y, w, heading) {
  roundRect(ctx, cx - w / 2, y, w, 34, 8);
  ctx.fillStyle = 'rgba(8,24,18,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,162,74,0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    let deg = Math.round((heading + d) / 5) * 5;
    const offset = (deg - heading) * (w / 130);
    deg = ((deg % 360) + 360) % 360;
    const x = cx + offset;
    if (x < cx - w / 2 + 8 || x > cx + w / 2 - 8) continue;
    ctx.strokeStyle = INK;
    ctx.lineWidth = deg % 45 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y + 22);
    ctx.lineTo(x, y + (deg % 45 === 0 ? 13 : 17));
    ctx.stroke();
    if (names[deg]) {
      ctx.fillStyle = deg === 0 ? RED : INK;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(names[deg], x, y + 12 + 1);
    } else if (deg % 30 === 0) {
      ctx.fillStyle = DIM;
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(String(deg / 10).padStart(2, '0'), x, y + 12);
    }
  }
  // Lubber line and digital heading
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx - 7, y);
  ctx.lineTo(cx + 7, y);
  ctx.lineTo(cx, y + 10);
  ctx.closePath();
  ctx.fill();
}

function lamp(ctx, x, y, w, label, on, color) {
  roundRect(ctx, x, y, w, 24, 5);
  ctx.fillStyle = on ? color : 'rgba(30,42,36,0.9)';
  ctx.fill();
  ctx.strokeStyle = on ? '#fff2cf' : 'rgba(157,184,164,0.4)';
  ctx.lineWidth = on ? 2 : 1;
  ctx.stroke();
  ctx.fillStyle = on ? '#1a1206' : DIM;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 16.5);
}

function barMeter(ctx, x, y, w, label, frac, color, text) {
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  roundRect(ctx, x, y, w, 13, 4);
  ctx.fillStyle = 'rgba(10,22,16,0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(157,184,164,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (frac > 0.005) {
    roundRect(ctx, x + 1.5, y + 1.5, (w - 3) * Math.min(1, frac), 10, 3);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.font = 'bold 12px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(text, x + w, y - 4);
}

// The full lit panel across the bottom of the screen.
export function drawInstrumentPanel(ctx, state, w, h) {
  const panelH = 168;
  const top = h - panelH;
  const g = ctx.createLinearGradient(0, top, 0, h);
  g.addColorStop(0, '#2c4438');
  g.addColorStop(0.12, '#1d3128');
  g.addColorStop(1, '#0e1d16');
  ctx.fillStyle = g;
  ctx.fillRect(0, top, w, panelH);
  ctx.fillStyle = '#c8a24a';
  ctx.fillRect(0, top, w, 3);
  // Rivets
  ctx.fillStyle = 'rgba(232,243,228,0.35)';
  for (let x = 18; x < w; x += 64) {
    ctx.beginPath();
    ctx.arc(x, top + 13, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const cy = top + panelH / 2 + 8;
  const r = 62;
  drawAirspeed(ctx, 118, cy, r, state.speedKt);
  drawAttitude(ctx, 268, cy, r, state.pitch, state.bank);
  drawAltimeter(ctx, 418, cy, r, altitudeFt(state));
  drawVerticalSpeed(ctx, 548, cy, 52, state.vsFpm);

  // Engine and systems cluster on the right.
  const ex = 640;
  ctx.fillStyle = INK;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TD-07 · DAWN COURIER', ex, top + 34);
  barMeter(ctx, ex, top + 56, 250, 'THROTTLE', state.throttle,
    state.throttle > 0.92 ? AMBER : GREEN, Math.round(state.throttle * 100) + '%');
  barMeter(ctx, ex, top + 96, 250, 'FUEL', state.fuel / 100,
    state.fuel < 18 ? RED : '#57c7e8', Math.round(state.fuel) + '%');
  barMeter(ctx, ex, top + 136, 250, 'HULL', state.hull / 100,
    state.hull < 40 ? RED : '#a8e063', Math.round(state.hull) + '%');

  const lx = 930;
  lamp(ctx, lx, top + 26, 92, 'STALL', state.stall, RED);
  lamp(ctx, lx + 102, top + 26, 92, 'GEAR', state.gearDown, GREEN);
  lamp(ctx, lx, top + 58, 92, 'FLAPS ' + state.flaps, state.flaps > 0, AMBER);
  lamp(ctx, lx + 102, top + 58, 92, 'FUEL LO', state.fuel < 18, RED);
  lamp(ctx, lx, top + 90, 92, 'OVERSPEED', state.overspeed, RED);
  lamp(ctx, lx + 102, top + 90, 92, 'BRAKE', state.brakeOn, AMBER);
  ctx.fillStyle = DIM;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Wind ' + Math.round(state.windKt) + ' kt · ' +
    (state.onGround ? 'ON GROUND' : 'AIRBORNE'), lx, top + 140);
  ctx.fillText(state.engineOn ? 'Engine on' : 'ENGINE OUT', lx + 196, top + 140);
}

// Big readable HUD numbers, objective banner, score, target marker.
export function drawHud(ctx, state, mission, objective, targetScreen, w, h, time) {
  // ALT / SPD / HDG boxes, top left, huge.
  const boxes = [
    ['ALT', Math.round(altitudeFt(state)).toLocaleString('en-US') + ' FT'],
    ['SPD', Math.round(state.speedKt) + ' KT'],
    ['HDG', String(Math.round(headingDeg(state))).padStart(3, '0') + '°'],
  ];
  boxes.forEach(([label, value], i) => {
    const x = 16;
    const y = 14 + i * 56;
    roundRect(ctx, x, y, 196, 48, 9);
    ctx.fillStyle = 'rgba(6,26,18,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(62,224,138,0.65)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#7dffb0';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 12, y + 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 27px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(value, x + 184, y + 34);
  });

  drawCompassStrip(ctx, w / 2, 14, 430, headingDeg(state));

  // Objective banner under the compass.
  ctx.font = 'bold 19px system-ui, sans-serif';
  const tw = ctx.measureText(objective.text).width + 36;
  roundRect(ctx, w / 2 - tw / 2, 58, tw, 36, 9);
  ctx.fillStyle = 'rgba(6,26,18,0.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,180,60,0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#ffe9bd';
  ctx.textAlign = 'center';
  ctx.fillText(objective.text, w / 2, 82);

  // Score and mission clock, top right.
  roundRect(ctx, w - 212, 14, 196, 84, 9);
  ctx.fillStyle = 'rgba(6,26,18,0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,180,60,0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('SCORE', w - 28, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px ui-monospace, monospace';
  ctx.fillText(String(mission.score), w - 28, 70);
  ctx.fillStyle = DIM;
  ctx.font = 'bold 14px ui-monospace, monospace';
  const mm = String(Math.floor(state.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(state.time % 60)).padStart(2, '0');
  ctx.fillText(mm + ':' + ss, w - 28, 92);

  // Target diamond with distance.
  if (targetScreen && objective.target) {
    const dist = Math.round(Math.hypot(
      state.x - objective.target.x, state.z - objective.target.z));
    const x = Math.max(40, Math.min(w - 40, targetScreen.x));
    const y = Math.max(120, Math.min(h - 210, targetScreen.y));
    const pulse = 1 + Math.sin(time * 4) * 0.12;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3.4;
    const d = 17 * pulse;
    ctx.strokeRect(-d / 1.4, -d / 1.4, d * 1.42, d * 1.42);
    ctx.restore();
    ctx.font = 'bold 16px ui-monospace, monospace';
    const label = dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : dist + ' m';
    const lw = ctx.measureText(label).width + 16;
    roundRect(ctx, x - lw / 2, y + 20, lw, 24, 6);
    ctx.fillStyle = 'rgba(6,26,18,0.82)';
    ctx.fill();
    ctx.fillStyle = '#ffe9bd';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 37);
  }

  // Transient mission message, under the objective banner where it
  // never hides the aircraft or the target.
  if (mission.message && state.time < mission.messageUntil) {
    ctx.font = 'bold 21px system-ui, sans-serif';
    const mw = ctx.measureText(mission.message).width + 44;
    roundRect(ctx, w / 2 - mw / 2, 104, mw, 40, 10);
    ctx.fillStyle = 'rgba(6,26,18,0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(62,224,138,0.7)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#eaffef';
    ctx.textAlign = 'center';
    ctx.fillText(mission.message, w / 2, 131);
  }

  // Stall warning flashes where the pilot cannot miss it.
  if (state.stall && Math.sin(time * 9) > -0.2) {
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = RED;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 5;
    ctx.strokeText('STALL — NOSE DOWN, POWER UP', w / 2, 150);
    ctx.fillText('STALL — NOSE DOWN, POWER UP', w / 2, 150);
  }
}
