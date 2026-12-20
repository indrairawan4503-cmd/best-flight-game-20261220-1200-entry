// scene-renderer.js — software-3D dawn over the terraces.
// One job: turn the world into a picture. Painter's-order projected
// terrain benches, river, mist, temple roofs, the ridge strip, gold
// rings and the drop target, all in one morning style.

import {
  heightAt, terraceColor, objectsNear, mistBanks, cloudsNear,
  RUNWAY, PLACES,
} from './terrain-world.js';
import { RING_COURSE, PHOTO_POINTS } from './mission-director.js';

const MIST = [226, 240, 232];
const colorCache = new Map();

function rgbOf(hex) {
  let c = colorCache.get(hex);
  if (!c) {
    c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)];
    colorCache.set(hex, c);
  }
  return c;
}

// Fade a colour toward dawn mist with distance.
export function hazed(hex, distM) {
  const t = Math.min(0.82, Math.max(0, (distM - 500) / 2600));
  const c = rgbOf(hex);
  const r = Math.round(c[0] + (MIST[0] - c[0]) * t);
  const g = Math.round(c[1] + (MIST[1] - c[1]) * t);
  const b = Math.round(c[2] + (MIST[2] - c[2]) * t);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

// Camera: position plus heading/pitch/bank. Returns a projector from
// world metres to screen pixels, with near-plane polygon clipping.
export function makeProjector(cam, w, h) {
  const focal = h * 1.02;
  const horizonY = h * 0.405 + cam.pitch * focal * 0.72;
  const fwdX = Math.sin(cam.heading);
  const fwdZ = -Math.cos(cam.heading);
  const rightX = Math.cos(cam.heading);
  const rightZ = Math.sin(cam.heading);
  const roll = -cam.bank * 0.55;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const cx = w / 2;

  function toCam(x, y, z) {
    const dx = x - cam.x;
    const dz = z - cam.z;
    return {
      cx: dx * rightX + dz * rightZ,
      cy: y - cam.y,
      cz: dx * fwdX + dz * fwdZ,
    };
  }
  function toScreen(p) {
    const sx = cx + (p.cx / p.cz) * focal;
    const sy = horizonY - (p.cy / p.cz) * focal;
    const ox = sx - cx;
    const oy = sy - horizonY;
    return {
      x: cx + ox * cosR - oy * sinR,
      y: horizonY + ox * sinR + oy * cosR,
      scale: focal / p.cz,
      depth: p.cz,
    };
  }
  function project(x, y, z) {
    const p = toCam(x, y, z);
    if (p.cz < 12) return null;
    return toScreen(p);
  }
  // Project a world polygon, clipping against the near plane so the
  // ground fills the bottom of the frame without holes.
  function projectPoly(points) {
    let poly = points.map((pt) => toCam(pt[0], pt[1], pt[2]));
    const clipped = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const aIn = a.cz >= 16;
      const bIn = b.cz >= 16;
      if (aIn) clipped.push(a);
      if (aIn !== bIn) {
        const t = (16 - a.cz) / (b.cz - a.cz);
        clipped.push({
          cx: a.cx + (b.cx - a.cx) * t,
          cy: a.cy + (b.cy - a.cy) * t,
          cz: 16,
        });
      }
    }
    if (clipped.length < 3) return null;
    const depth = clipped.reduce((sum, p) => sum + p.cz, 0) / clipped.length;
    return { points: clipped.map(toScreen), depth };
  }
  return { project, projectPoly, horizonY, focal };
}

function fillPoly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawSky(ctx, cam, w, h, horizonY, time) {
  const g = ctx.createLinearGradient(0, 0, 0, horizonY + 130);
  g.addColorStop(0, '#5fa8d8');
  g.addColorStop(0.45, '#9fd0e8');
  g.addColorStop(0.78, '#f7dcb2');
  g.addColorStop(1, '#ffe9c4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Distant valley floor under the horizon, so gaps beyond the drawn
  // terrain read as misty green distance, never bare sky.
  const floor = ctx.createLinearGradient(0, horizonY, 0, h);
  floor.addColorStop(0, '#a8c8ae');
  floor.addColorStop(0.35, '#6fae7e');
  floor.addColorStop(1, '#2e7d4c');
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizonY + 26, w, h - horizonY);

  // Morning sun in the east, with a warm halo.
  let rel = Math.PI / 2 - cam.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.25) {
    const sx = w / 2 + Math.tan(rel) * h * 1.02;
    const sy = horizonY - h * 0.17;
    const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, 300);
    halo.addColorStop(0, 'rgba(255,214,130,0.95)');
    halo.addColorStop(0.18, 'rgba(255,190,100,0.55)');
    halo.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 300, sy - 300, 600, 600);
    ctx.beginPath();
    ctx.arc(sx, sy, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3cf';
    ctx.fill();
  }

  // Far misty ridge silhouettes, parallax with heading.
  for (let layer = 0; layer < 2; layer++) {
    const base = horizonY + 6 + layer * 16;
    const amp = 64 - layer * 22;
    ctx.beginPath();
    ctx.moveTo(0, base + 90);
    for (let x = 0; x <= w; x += 32) {
      const a = cam.heading * (layer + 1) * 2.2 + x / (210 - layer * 60);
      const y = base - Math.abs(Math.sin(a * 1.7)) * amp -
        Math.abs(Math.sin(a * 4.3 + 2)) * amp * 0.4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, base + 90);
    ctx.closePath();
    ctx.fillStyle = layer === 0 ? 'rgba(122,166,160,0.55)' : 'rgba(84,140,112,0.6)';
    ctx.fill();
  }
  void time;
}

export function drawClouds(ctx, cam, project, w, h, time) {
  const clouds = cloudsNear(cam.x, cam.z, 3200, time);
  const drawn = [];
  for (const c of clouds) {
    const p = project(c.x, c.y, c.z);
    if (p && p.x > -500 && p.x < w + 500) drawn.push({ p, c });
  }
  drawn.sort((a, b) => b.p.depth - a.p.depth);
  for (const { p, c } of drawn) {
    const r = Math.min(215, c.r * p.scale);
    if (r < 8) continue;
    ctx.save();
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * r * 0.42;
      const oy = Math.sin(i * 2.1 + c.x) * r * 0.08;
      const puff = ctx.createRadialGradient(p.x + ox, p.y + oy - r * 0.1, 0,
        p.x + ox, p.y + oy, r * 0.52);
      puff.addColorStop(0, 'rgba(255,252,246,0.95)');
      puff.addColorStop(0.7, 'rgba(248,238,226,0.75)');
      puff.addColorStop(1, 'rgba(248,238,226,0)');
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, r * 0.55, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  void h;
}

// The terraced ground: a world-aligned grid of benches around the plane.
export function drawTerrain(ctx, cam, projector, w, h) {
  const step = 86;
  const radius = 2580;
  const minIx = Math.floor((cam.x - radius) / step);
  const maxIx = Math.ceil((cam.x + radius) / step);
  const minIz = Math.floor((cam.z - radius) / step);
  const maxIz = Math.ceil((cam.z + radius) / step);
  const heights = new Map();
  const heightOf = (ix, iz) => {
    const key = ix + ':' + iz;
    let v = heights.get(key);
    if (v === undefined) {
      v = heightAt(ix * step, iz * step);
      heights.set(key, v);
    }
    return v;
  };
  const quads = [];
  for (let ix = minIx; ix < maxIx; ix++) {
    for (let iz = minIz; iz < maxIz; iz++) {
      const x0 = ix * step;
      const z0 = iz * step;
      const cx = x0 + step / 2;
      const cz = z0 + step / 2;
      if (Math.hypot(cx - cam.x, cz - cam.z) > radius) continue;
      const corners = [
        [x0, heightOf(ix, iz), z0],
        [x0 + step, heightOf(ix + 1, iz), z0],
        [x0 + step, heightOf(ix + 1, iz + 1), z0 + step],
        [x0, heightOf(ix, iz + 1), z0 + step],
      ];
      const projected = projector.projectPoly(corners);
      if (!projected) continue;
      const avgH = (corners[0][1] + corners[1][1] + corners[2][1] + corners[3][1]) / 4;
      // Slope shading: benches facing the eastern sun glow, risers darken.
      const slope = (corners[1][1] + corners[2][1] - corners[0][1] - corners[3][1]) / step;
      quads.push({ projected, cx, cz, avgH, slope });
    }
  }
  quads.sort((a, b) => b.projected.depth - a.projected.depth);
  for (const q of quads) {
    const pts = q.projected.points;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    if (maxX < -40 || minX > w + 40 || maxY < -40 || minY > h + 40) continue;
    let fill = hazed(terraceColor(q.cx, q.cz, q.avgH), q.projected.depth);
    fillPoly(ctx, pts, fill);
    // Paddy plot boundaries, so benches read as farmed terraces.
    if (q.projected.depth < 1750) {
      ctx.strokeStyle = 'rgba(18,74,42,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.stroke();
    }
    // Sunlit bench edge: a pale line along the downhill lip.
    if (q.slope < -0.12 && q.projected.depth < 1500) {
      ctx.strokeStyle = 'rgba(255,246,200,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();
    }
    void fill;
  }
}

// The hilltop strip with markings, edge lights, PAPI and windsock.
export function drawRunway(ctx, projector, state, time) {
  const hw = RUNWAY.width / 2;
  const hl = RUNWAY.length / 2;
  const e = RUNWAY.elevation + 1.5;
  const corners = [
    [RUNWAY.x - hw, e, RUNWAY.z - hl],
    [RUNWAY.x + hw, e, RUNWAY.z - hl],
    [RUNWAY.x + hw, e, RUNWAY.z + hl],
    [RUNWAY.x - hw, e, RUNWAY.z + hl],
  ];
  const strip = projector.projectPoly(corners);
  if (!strip) return;
  fillPoly(ctx, strip.points, hazed('#5f5648', strip.depth));
  // Grass shoulders
  const shoulder = projector.projectPoly([
    [RUNWAY.x - hw - 26, e - 0.6, RUNWAY.z - hl - 30],
    [RUNWAY.x + hw + 26, e - 0.6, RUNWAY.z - hl - 30],
    [RUNWAY.x + hw + 26, e - 0.6, RUNWAY.z + hl + 30],
    [RUNWAY.x - hw - 26, e - 0.6, RUNWAY.z + hl + 30],
  ]);
  // (shoulder drawn first would be better; the strip covers its centre)
  void shoulder;

  const line = (x0, z0, x1, z1, color, widthM) => {
    const a = projector.project(x0, e + 0.4, z0);
    const b = projector.project(x1, e + 0.4, z1);
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, widthM * ((a.scale + b.scale) / 2));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  // Edge lines and centreline dashes.
  line(RUNWAY.x - hw + 3, RUNWAY.z - hl, RUNWAY.x - hw + 3, RUNWAY.z + hl, '#f5efdc', 1.6);
  line(RUNWAY.x + hw - 3, RUNWAY.z - hl, RUNWAY.x + hw - 3, RUNWAY.z + hl, '#f5efdc', 1.6);
  for (let z = -hl + 60; z < hl - 40; z += 90) {
    line(RUNWAY.x, RUNWAY.z + z, RUNWAY.x, RUNWAY.z + z + 46, '#ffffff', 2.2);
  }
  // Threshold piano keys at the south end (the landing end, heading north).
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    line(RUNWAY.x + i * 11, RUNWAY.z + hl - 14, RUNWAY.x + i * 11,
      RUNWAY.z + hl - 92, '#ffffff', 4.6);
  }
  // Runway number, big enough to read on approach.
  const numP = projector.project(RUNWAY.x, e + 0.5, RUNWAY.z + hl - 150);
  if (numP && numP.depth < 2200) {
    ctx.save();
    ctx.translate(numP.x, numP.y);
    ctx.scale(1, 0.62);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold ' + Math.max(10, 46 * numP.scale) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // Edge lights and threshold greens.
  for (let z = -hl; z <= hl; z += 118) {
    for (const side of [-1, 1]) {
      const p = projector.project(RUNWAY.x + side * (hw + 7), e + 2, RUNWAY.z + z);
      if (!p || p.depth > 2600) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.6, Math.min(4.2, 2.2 * p.scale)), 0, Math.PI * 2);
      ctx.fillStyle = z === hl ? '#3ee08a' : '#ffe9a8';
      ctx.fill();
    }
  }
  // PAPI: four lamps left of the threshold, red/white by glide angle.
  const glide = state ? (state.y - RUNWAY.elevation) /
    Math.max(60, state.z - (RUNWAY.z + hl)) : 0.05;
  for (let i = 0; i < 4; i++) {
    const p = projector.project(RUNWAY.x - hw - 34 - i * 13, e + 3, RUNWAY.z + hl - 190);
    if (!p || p.depth > 2600) continue;
    const white = glide > 0.035 + i * 0.014;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2.6, Math.min(7, 3.4 * p.scale)), 0, Math.PI * 2);
    ctx.fillStyle = white ? '#ffffff' : '#ff4030';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Windsock by the strip.
  const sockBase = projector.project(RUNWAY.x + hw + 70, e, RUNWAY.z + 120);
  const sockTop = projector.project(RUNWAY.x + hw + 70, e + 26, RUNWAY.z + 120);
  if (sockBase && sockTop && sockBase.depth < 2000) {
    ctx.strokeStyle = '#e8e2cf';
    ctx.lineWidth = Math.max(1.4, Math.min(4, 1.6 * sockBase.scale));
    ctx.beginPath();
    ctx.moveTo(sockBase.x, sockBase.y);
    ctx.lineTo(sockTop.x, sockTop.y);
    ctx.stroke();
    const sockLen = Math.min(64, 15 * sockTop.scale);
    const flap = Math.sin(time * 3.1) * sockLen * 0.12;
    ctx.fillStyle = '#e8871e';
    ctx.beginPath();
    ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + sockLen, sockTop.y + sockLen * 0.14 + flap);
    ctx.lineTo(sockTop.x, sockTop.y + sockLen * 0.34);
    ctx.closePath();
    ctx.fill();
  }
}

// Gold ring gates; the next one burns bright, the rest wait their turn.
export function drawRings(ctx, projector, mission, time) {
  if (mission.def.id !== 'rings') return;
  const rings = RING_COURSE.map((ring, i) => ({ ring, i }))
    .filter(({ i }) => i >= mission.ringIndex);
  const withDepth = rings.map(({ ring, i }) => {
    const p = projector.project(ring.x, ring.y, ring.z);
    return { ring, i, depth: p ? p.depth : -1 };
  }).filter((r) => r.depth > 0).sort((a, b) => b.depth - a.depth);

  for (const { ring, i, depth } of withDepth) {
    const next = i === mission.ringIndex;
    const pts = [];
    for (let k = 0; k <= 44; k++) {
      const a = (k / 44) * Math.PI * 2;
      // Ring plane faces the course direction roughly north-east.
      const px = ring.x + Math.cos(a) * ring.r * 0.94;
      const py = ring.y + Math.sin(a) * ring.r;
      const pz = ring.z + Math.cos(a) * ring.r * 0.34;
      const p = projector.project(px, py, pz);
      if (p) pts.push(p);
    }
    if (pts.length < 8) continue;
    const pulse = next ? 1 + Math.sin(time * 4.5) * 0.16 : 1;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.strokeStyle = next ? 'rgba(255,180,40,0.4)' : 'rgba(255,200,90,0.18)';
    ctx.lineWidth = Math.max(5, 1700 / depth) * pulse;
    ctx.stroke();
    ctx.strokeStyle = next ? '#ff9d1c' : 'rgba(255,196,90,0.8)';
    ctx.lineWidth = Math.max(3.4, 820 / depth) * pulse;
    ctx.stroke();
    ctx.strokeStyle = next ? '#fff3cf' : 'rgba(255,243,207,0.65)';
    ctx.lineWidth = Math.max(1.4, 280 / depth);
    ctx.stroke();
    // Gold orbs around the rim so the gate reads at thumbnail size.
    if (next) {
      for (let k = 0; k < pts.length; k += 4) {
        ctx.beginPath();
        ctx.arc(pts[k].x, pts[k].y, Math.max(2.6, 2600 / depth), 0, Math.PI * 2);
        ctx.fillStyle = '#ffd76a';
        ctx.fill();
        ctx.strokeStyle = '#b96a00';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    if (next) {
      const c = projector.project(ring.x, ring.y + ring.r + 26, ring.z);
      if (c) {
        ctx.fillStyle = '#ffb43c';
        ctx.font = 'bold ' + Math.max(13, 2600 / depth) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▼ RING ' + (i + 1), c.x, c.y);
      }
    }
  }
}

// Drop target rings on the village paddy plus the falling crate.
export function drawDropZone(ctx, projector, mission, time) {
  if (mission.def.id !== 'drop') return;
  const v = PLACES.dropVillage;
  const gy = heightAt(v.x, v.z);
  for (const [radius, color] of [[340, 'rgba(255,255,255,0.5)'],
    [190, 'rgba(255,180,60,0.75)'], [90, 'rgba(255,80,60,0.9)']]) {
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      const x = v.x + Math.cos(a) * radius;
      const z = v.z + Math.sin(a) * radius;
      const p = projector.project(x, heightAt(x, z) + 3, z);
      if (p) pts.push(p);
    }
    if (pts.length < 8) continue;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  const centre = projector.project(v.x, gy + 8, v.z);
  if (centre && centre.depth < 3000) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold ' + Math.max(13, 3000 / centre.depth) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✚ TERAS VILLAGE DROP', centre.x, centre.y - 14);
  }
  const crate = mission.crate;
  if (crate) {
    const p = projector.project(crate.x, crate.y, crate.z);
    if (p) {
      const s = Math.max(7, 900 / p.depth);
      // Parachute canopy and lines.
      ctx.fillStyle = '#e8871e';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - s * 1.7, s * 1.5, s * 0.62, 0, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.4;
      for (const off of [-1.35, -0.45, 0.45, 1.35]) {
        ctx.beginPath();
        ctx.moveTo(p.x + off * s, p.y - s * 1.7);
        ctx.lineTo(p.x, p.y - s * 0.4);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a5a2b';
      ctx.fillRect(p.x - s * 0.55, p.y - s * 0.45, s * 1.1, s * 0.95);
      ctx.strokeStyle = '#5d3c17';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(p.x - s * 0.55, p.y - s * 0.45, s * 1.1, s * 0.95);
    }
  }
  void time;
}

// Photo survey beacons: a pillar of dawn light over each landmark.
export function drawPhotoBeacons(ctx, projector, mission, time) {
  if (mission.def.id !== 'photo') return;
  PHOTO_POINTS.forEach((point, i) => {
    if (i < mission.photoIndex) return;
    const gy = heightAt(point.x, point.z);
    const base = projector.project(point.x, gy, point.z);
    const top = projector.project(point.x, gy + 330, point.z);
    if (!base || !top) return;
    const next = i === mission.photoIndex;
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, 'rgba(255,214,120,0)');
    grad.addColorStop(1, next ? 'rgba(255,190,80,0.5)' : 'rgba(255,214,120,0.22)');
    ctx.fillStyle = grad;
    const halfW = Math.max(3, 2600 / base.depth);
    ctx.fillRect(base.x - halfW, top.y, halfW * 2, base.y - top.y);
    ctx.fillStyle = next ? '#ffb43c' : 'rgba(255,220,150,0.8)';
    ctx.font = 'bold ' + Math.max(12, 2400 / base.depth) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('◎ ' + point.name, top.x, top.y - 8 + Math.sin(time * 2 + i) * 3);
  });
}

// Approach guidance gates floating down the glidepath to the strip.
export function drawApproachGuides(ctx, projector, mission, state) {
  if (mission.def.id !== 'landing') return;
  for (let i = 0; i < 5; i++) {
    const z = RUNWAY.z + RUNWAY.length / 2 + 240 + i * 300;
    if (state && z > state.z - 260) continue; // only gates well ahead
    const y = RUNWAY.elevation + 13 + i * 16;
    const half = 46 + i * 6;
    const corners = [
      projector.project(RUNWAY.x - half, y - half * 0.62, z),
      projector.project(RUNWAY.x + half, y - half * 0.62, z),
      projector.project(RUNWAY.x + half, y + half * 0.62, z),
      projector.project(RUNWAY.x - half, y + half * 0.62, z),
    ];
    if (corners.some((p) => !p)) continue;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (const p of corners) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.strokeStyle = i === 0 ? 'rgba(62,224,138,0.95)' : 'rgba(62,224,138,0.5)';
    ctx.lineWidth = i === 0 ? 4 : 2.6;
    ctx.stroke();
  }
}

// Palms, trees, houses, huts and tiered temple roofs.
export function drawObjects(ctx, cam, projector, w, h) {
  const objects = objectsNear(cam.x, cam.z, 2450);
  const placed = [];
  for (const o of objects) {
    const p = projector.project(o.x, o.y, o.z);
    if (!p || p.x < -160 || p.x > w + 160 || p.y < -80 || p.y > h + 60) continue;
    placed.push({ o, p });
  }
  placed.sort((a, b) => b.p.depth - a.p.depth);
  for (const { o, p } of placed) {
    const s = p.scale; // pixels per metre
    if (s < 0.05) continue;
    const depth = p.depth;
    if (o.kind === 'palm') drawPalm(ctx, o, p, s, depth);
    else if (o.kind === 'tree') drawTree(ctx, o, p, s, depth);
    else if (o.kind === 'house') drawHouse(ctx, o, p, s, depth);
    else if (o.kind === 'hut') drawHut(ctx, o, p, s, depth);
    else if (o.kind === 'temple') drawTemple(ctx, o, p, s, depth);
  }
}

function drawPalm(ctx, o, p, s, depth) {
  const height = 17 * o.s;
  const lean = (o.lean || 0) * 7;
  const topX = p.x + lean * s;
  const topY = p.y - height * s;
  ctx.strokeStyle = hazed('#6b4f30', depth);
  ctx.lineWidth = Math.max(1, 0.85 * s);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.quadraticCurveTo(p.x + lean * s * 0.4, p.y - height * s * 0.6, topX, topY);
  ctx.stroke();
  ctx.strokeStyle = hazed('#1e7d46', depth);
  ctx.lineWidth = Math.max(1, 0.55 * s);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + o.x * 0.01;
    const fx = topX + Math.cos(a) * 8.5 * o.s * s;
    const fy = topY + Math.sin(a) * 2.4 * s + 3.4 * s;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(topX + Math.cos(a) * 5 * s, topY - 3.2 * s, fx, fy);
    ctx.stroke();
  }
}

function drawTree(ctx, o, p, s, depth) {
  const height = 13 * o.s;
  ctx.strokeStyle = hazed('#5d4630', depth);
  ctx.lineWidth = Math.max(1, 1.1 * s);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x, p.y - height * s * 0.55);
  ctx.stroke();
  const r = 7.6 * o.s * s;
  const cy = p.y - height * s * 0.82;
  for (const [ox, oy, rr, col] of [[0, 0, 1, '#2c8a4e'], [-0.55, 0.22, 0.68, '#37a35c'],
    [0.55, 0.2, 0.66, '#247a42'], [0, -0.42, 0.62, '#43b06a']]) {
    ctx.beginPath();
    ctx.arc(p.x + ox * r, cy + oy * r, r * rr, 0, Math.PI * 2);
    ctx.fillStyle = hazed(col, depth);
    ctx.fill();
  }
}

function drawHouse(ctx, o, p, s, depth) {
  const wM = 15 * o.s;
  const wallH = 6.5 * o.s;
  const roofH = 6 * o.s;
  ctx.fillStyle = hazed('#e8dcc0', depth);
  ctx.fillRect(p.x - (wM / 2) * s, p.y - wallH * s, wM * s, wallH * s);
  ctx.fillStyle = hazed('#a84e2e', depth);
  ctx.beginPath();
  ctx.moveTo(p.x - (wM / 2 + 2.2) * s, p.y - wallH * s);
  ctx.lineTo(p.x, p.y - (wallH + roofH) * s);
  ctx.lineTo(p.x + (wM / 2 + 2.2) * s, p.y - wallH * s);
  ctx.closePath();
  ctx.fill();
  if (s > 0.35) {
    ctx.fillStyle = 'rgba(255,214,120,0.95)';
    ctx.fillRect(p.x - 3.4 * s, p.y - 4.6 * s, 2.4 * s, 2.8 * s);
    ctx.fillRect(p.x + 1.4 * s, p.y - 4.6 * s, 2.4 * s, 2.8 * s);
  }
}

function drawHut(ctx, o, p, s, depth) {
  const wM = 8 * o.s;
  ctx.fillStyle = hazed('#c9a86a', depth);
  ctx.fillRect(p.x - (wM / 2) * s, p.y - 4.4 * s, wM * s, 4.4 * s);
  ctx.fillStyle = hazed('#7a5c33', depth);
  ctx.beginPath();
  ctx.moveTo(p.x - (wM / 2 + 1.8) * s, p.y - 4.4 * s);
  ctx.lineTo(p.x, p.y - 8.6 * s);
  ctx.lineTo(p.x + (wM / 2 + 1.8) * s, p.y - 4.4 * s);
  ctx.closePath();
  ctx.fill();
}

// Tiered thatch roofs stacked to a gold finial — the temple silhouette.
function drawTemple(ctx, o, p, s, depth) {
  const tiers = o.landmark ? 5 : 3;
  let y = p.y;
  let width = (o.landmark ? 30 : 17) * o.s;
  // Stone base
  ctx.fillStyle = hazed('#8d8574', depth);
  ctx.fillRect(p.x - (width / 2) * s, y - 4 * s, width * s, 4 * s);
  y -= 4 * s;
  for (let i = 0; i < tiers; i++) {
    const roofH = (o.landmark ? 8.5 : 6) * o.s;
    const wallH = 3.4 * o.s;
    ctx.fillStyle = hazed('#d8c9a3', depth);
    ctx.fillRect(p.x - (width * 0.32) * s, y - wallH * s, width * 0.64 * s, wallH * s);
    y -= wallH * s;
    ctx.fillStyle = hazed(i % 2 ? '#3d2c1e' : '#2e2118', depth);
    ctx.beginPath();
    ctx.moveTo(p.x - (width / 2) * s, y);
    ctx.lineTo(p.x - (width * 0.16) * s, y - roofH * s);
    ctx.lineTo(p.x + (width * 0.16) * s, y - roofH * s);
    ctx.lineTo(p.x + (width / 2) * s, y);
    ctx.closePath();
    ctx.fill();
    // Upturned eave tips
    ctx.strokeStyle = hazed('#2e2118', depth);
    ctx.lineWidth = Math.max(1, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(p.x - (width / 2) * s, y);
    ctx.lineTo(p.x - (width / 2 + 2.4) * s, y - 2.6 * s);
    ctx.moveTo(p.x + (width / 2) * s, y);
    ctx.lineTo(p.x + (width / 2 + 2.4) * s, y - 2.6 * s);
    ctx.stroke();
    y -= roofH * s;
    width *= 0.74;
  }
  ctx.beginPath();
  ctx.arc(p.x, y - 2.4 * s, Math.max(1.4, 1.7 * s), 0, Math.PI * 2);
  ctx.fillStyle = '#f6b73c';
  ctx.fill();
}

// Valley mist: soft white ellipses hugging the low benches.
export function drawMist(ctx, cam, projector, w, time) {
  const banks = mistBanks(cam.x, cam.z, 2600, time);
  const placed = [];
  for (const b of banks) {
    const p = projector.project(b.x, b.y, b.z);
    if (p && p.x > -600 && p.x < w + 600) placed.push({ b, p });
  }
  placed.sort((a, b) => b.p.depth - a.p.depth);
  for (const { b, p } of placed) {
    if (p.depth < 460) continue; // never let a bank swallow the camera
    const rx = Math.min(380, b.r * p.scale);
    if (rx < 20) continue;
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rx);
    grad.addColorStop(0, 'rgba(250,253,248,0.17)');
    grad.addColorStop(0.65, 'rgba(250,253,248,0.08)');
    grad.addColorStop(1, 'rgba(250,253,248,0)');
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.22);
    ctx.translate(-p.x, -p.y);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Speed lines at the frame edges when she is really moving.
export function drawSpeedLines(ctx, state, w, h, time) {
  const amount = Math.max(0, (state.speedKt - 118) / 70);
  if (amount <= 0.02) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,' + (0.34 * amount) + ')';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 26; i++) {
    const seed = i * 137.5 + Math.floor(time * 9) * 61;
    const side = i % 2 ? 1 : -1;
    const x = side > 0 ? w - (seed % 190) : seed % 190;
    const y = (seed * 7) % (h - 190);
    const len = 34 + (seed % 70) * amount;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + side * len * 0.25, y + len * 0.16);
    ctx.stroke();
  }
  ctx.restore();
}
