// terrain-world.js — the emerald rice-terrace highlands at dawn.
// One job: describe the world. Terraced hills, a winding river, temple
// roofs, villages, palm groves and the hilltop strip. Everything here is
// a pure function of position, seeded once, so every sortie and every
// screenshot sees exactly the same valley.

export const WORLD_SEED = 20261220;

// The hilltop strip: a short grass-and-gravel runway cut into a ridge
// east of the river, aligned north. Landing here is mission three.
export const RUNWAY = {
  x: 980,
  z: -1500,
  heading: 0, // radians, 0 = north (-z)
  length: 940,
  width: 96,
  elevation: 545,
  name: 'Sawah Ridge Strip',
};

// Named places the missions and the HUD talk about.
export const PLACES = {
  riverBend: { x: -260, z: 420, name: 'River Bend' },
  templeHill: { x: -1150, z: -620, name: 'Pura Pagi Temple' },
  dropVillage: { x: -1180, z: -560, name: 'Teras Village' },
  marketTown: { x: 420, z: 1150, name: 'Pasar Pagi' },
  northTemple: { x: 260, z: -2350, name: 'North Gate Temple' },
  lakePaddy: { x: -1750, z: 900, name: 'Mirror Paddies' },
};

// Deterministic hash noise: same cell, same value, forever.
export function hash2(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^
    Math.imul(WORLD_SEED, 974634);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// Value noise over a hashed lattice, bilinear with smoothstep easing.
export function valueNoise(x, z, cell) {
  const gx = x / cell;
  const gz = z / cell;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = smooth(gx - ix);
  const fz = smooth(gz - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

// The river snakes north through the valley floor.
export function riverCenterX(z) {
  return -320 + 520 * Math.sin(z / 1050) + 210 * Math.sin(z / 430 + 1.7);
}

export function riverDistance(x, z) {
  return Math.abs(x - riverCenterX(z));
}

// Raw rolling highland height before terracing, in metres.
function rawHeight(x, z) {
  let h = 330;
  h += 260 * (valueNoise(x, z, 1500) - 0.5) * 2;
  h += 150 * (valueNoise(x + 9000, z - 4000, 760) - 0.5) * 2;
  h += 62 * (valueNoise(x - 3000, z + 7000, 340) - 0.5) * 2;
  // The ridge rises toward the east where the strip sits.
  h += Math.max(0, (x - 300) / 1600) * 190;
  // And the far north climbs into misty peaks.
  h += Math.max(0, (-z - 1600) / 1800) * 260;
  return h;
}

const TERRACE_STEP = 21; // metres between paddy benches

// Terraced height: benches with a soft lip, so the hills read as steps
// carved by farmers rather than smooth noise.
export function terracedHeight(x, z) {
  const raw = rawHeight(x, z);
  const level = Math.floor(raw / TERRACE_STEP);
  const frac = raw / TERRACE_STEP - level;
  const lip = smooth(Math.min(1, Math.max(0, (frac - 0.72) / 0.28)));
  return (level + lip) * TERRACE_STEP;
}

// Distance from a point to the runway rectangle (0 when on it).
export function runwayDistance(x, z) {
  const dx = Math.abs(x - RUNWAY.x) - RUNWAY.width / 2;
  const dz = Math.abs(z - RUNWAY.z) - RUNWAY.length / 2;
  if (dx <= 0 && dz <= 0) return 0;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
}

export function onRunway(x, z, margin = 0) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + margin &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + margin
  );
}

// The one height function physics and rendering share.
export function heightAt(x, z) {
  let h = terracedHeight(x, z);
  // Carve the river valley down to water level.
  const rd = riverDistance(x, z);
  if (rd < 340) {
    const t = smooth(Math.min(1, rd / 340));
    h = 168 + (h - 168) * t;
  }
  // Flatten the ridge top for the strip, feathered at the edges.
  const stripD = runwayDistance(x, z);
  if (stripD < 420) {
    const t = smooth(Math.min(1, stripD / 420));
    h = RUNWAY.elevation + (h - RUNWAY.elevation) * t;
  }
  // A gentle bowl for the drop village so crates land on paddies.
  const vd = Math.hypot(x - PLACES.dropVillage.x, z - PLACES.dropVillage.z);
  if (vd < 520) {
    const t = smooth(Math.min(1, vd / 520));
    h = 392 + (h - 392) * (0.25 + 0.75 * t);
  }
  return Math.max(120, Math.min(980, h));
}

export function isWater(x, z) {
  return riverDistance(x, z) < 74 && heightAt(x, z) < 205;
}

// Paddy palette by bench level: close emerald shades so the contour
// bands read as carved terraces, with a flooded mirror bench or a ripe
// gold bench only now and then.
const PADDY = [
  '#2e9e5b', // emerald
  '#35a862', // mid green
  '#27854e', // deep green
  '#3db06a', // young shoots
  '#2b9455', // jade
  '#45b573', // pale new growth
];

export function terraceColor(x, z, h) {
  if (riverDistance(x, z) < 74 && h < 205) return '#2e8fb8';
  const level = Math.floor(h / TERRACE_STEP);
  // Steep risers between benches go darker, like wet earth banks.
  const frac = h / TERRACE_STEP - level;
  if (frac > 0.82 && frac < 0.99) return '#1e6b3e';
  if (h > 820) return '#5d8f6a'; // misty high forest
  if (level % 9 === 0) return '#8fd8c8'; // flooded bench reflecting sky
  if (level % 13 === 5) return '#c9a83e'; // one ripe gold terrace
  return PADDY[Math.abs(level) % PADDY.length];
}

// Scattered set dressing: palms, broadleaf trees, houses with tiled
// roofs, and the occasional tiered temple. Generated per grid cell from
// the hash, so the world is identical on every load.
const CELL = 210;

export function objectsNear(cx, cz, radius) {
  const out = [];
  const minIx = Math.floor((cx - radius) / CELL);
  const maxIx = Math.floor((cx + radius) / CELL);
  const minIz = Math.floor((cz - radius) / CELL);
  const maxIz = Math.floor((cz + radius) / CELL);
  for (let ix = minIx; ix <= maxIx; ix++) {
    for (let iz = minIz; iz <= maxIz; iz++) {
      const r0 = hash2(ix * 3 + 11, iz * 5 - 7);
      const x = ix * CELL + hash2(ix, iz) * CELL;
      const z = iz * CELL + hash2(iz, ix + 40) * CELL;
      if (Math.hypot(x - cx, z - cz) > radius) continue;
      if (onRunway(x, z, 90)) continue;
      if (isWater(x, z)) continue;
      const y = heightAt(x, z);
      if (r0 < 0.34) {
        out.push({ kind: 'palm', x, z, y, s: 0.8 + hash2(ix + 9, iz) * 0.7, lean: hash2(ix, iz + 3) - 0.5 });
      } else if (r0 < 0.58) {
        out.push({ kind: 'tree', x, z, y, s: 0.8 + hash2(ix + 4, iz + 8) * 0.9, lean: 0 });
      } else if (r0 < 0.72) {
        out.push({ kind: 'house', x, z, y, s: 0.85 + hash2(ix + 2, iz + 6) * 0.6, rot: hash2(ix + 7, iz + 1) * Math.PI });
      } else if (r0 < 0.755) {
        out.push({ kind: 'temple', x, z, y, s: 0.9 + hash2(ix + 13, iz + 2) * 0.8, rot: hash2(ix + 1, iz + 9) * Math.PI });
      } else if (r0 < 0.82) {
        out.push({ kind: 'hut', x, z, y, s: 0.7 + hash2(ix + 5, iz + 5) * 0.5, rot: hash2(ix + 8, iz + 4) * Math.PI });
      }
    }
  }
  // Landmark temples always stand at their named hills.
  for (const key of ['templeHill', 'northTemple']) {
    const p = PLACES[key];
    if (Math.hypot(p.x - cx, p.z - cz) < radius + 400) {
      out.push({ kind: 'temple', x: p.x, z: p.z, y: heightAt(p.x, p.z), s: 2.1, rot: 0.4, landmark: true });
    }
  }
  // A village cluster around the drop zone.
  const v = PLACES.dropVillage;
  if (Math.hypot(v.x - cx, v.z - cz) < radius + 300) {
    for (let i = 0; i < 14; i++) {
      const a = hash2(i * 17, 99) * Math.PI * 2;
      const d = 90 + hash2(i * 23, 7) * 260;
      const x = v.x + Math.cos(a) * d;
      const z = v.z + Math.sin(a) * d;
      out.push({ kind: i % 4 === 0 ? 'palm' : 'house', x, z, y: heightAt(x, z), s: 1 + hash2(i, 3) * 0.5, rot: a, lean: 0.1 });
    }
  }
  return out;
}

// Mist banks drift in the valley folds; positions are seeded, the drift
// is a slow function of time so screenshots stay deterministic.
export function mistBanks(cx, cz, radius, time) {
  const out = [];
  const cell = 900;
  const minIx = Math.floor((cx - radius) / cell);
  const maxIx = Math.floor((cx + radius) / cell);
  const minIz = Math.floor((cz - radius) / cell);
  const maxIz = Math.floor((cz + radius) / cell);
  for (let ix = minIx; ix <= maxIx; ix++) {
    for (let iz = minIz; iz <= maxIz; iz++) {
      if (hash2(ix * 7 + 3, iz * 11 + 5) < 0.45) continue;
      const drift = Math.sin(time * 0.02 + ix * 1.7 + iz) * 60;
      const x = ix * cell + hash2(ix, iz + 21) * cell + drift;
      const z = iz * cell + hash2(ix + 21, iz) * cell;
      out.push({ x, z, y: heightAt(x, z) + 26, r: 260 + hash2(ix + 2, iz + 2) * 320 });
    }
  }
  return out;
}

// Clouds: a fixed seeded layer the plane can climb through.
export function cloudsNear(cx, cz, radius, time) {
  const out = [];
  const cell = 1100;
  const minIx = Math.floor((cx - radius) / cell);
  const maxIx = Math.floor((cx + radius) / cell);
  const minIz = Math.floor((cz - radius) / cell);
  const maxIz = Math.floor((cz + radius) / cell);
  for (let ix = minIx; ix <= maxIx; ix++) {
    for (let iz = minIz; iz <= maxIz; iz++) {
      if (hash2(ix * 13 + 1, iz * 17 + 9) < 0.4) continue;
      const x = ix * cell + hash2(ix + 31, iz) * cell + time * 4;
      const z = iz * cell + hash2(ix, iz + 31) * cell;
      out.push({ x, z, y: 1280 + hash2(ix + 5, iz + 5) * 320, r: 240 + hash2(ix + 6, iz + 6) * 300 });
    }
  }
  return out;
}
