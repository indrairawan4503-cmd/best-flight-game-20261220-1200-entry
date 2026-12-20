// mission-director.js — four dawn sorties over the terraces.
// One job: what the pilot is trying to do, whether they did it, and
// what it was worth. Ring course, seed drop, hilltop landing, and a
// photo survey of the temples in first light.

import { PLACES, RUNWAY, heightAt } from './terrain-world.js';
import { headingDeg } from './flight-model.js';

// Ring gates threading the valley: each hangs over a terrace bench so
// the line rewards height discipline as much as steering.
export const RING_COURSE = [
  { x: -180, z: 260, y: 648, r: 62 },
  { x: 240, z: -260, y: 690, r: 60 },
  { x: 640, z: -760, y: 724, r: 58 },
  { x: 330, z: -1330, y: 762, r: 56 },
  { x: -260, z: -1620, y: 738, r: 58 },
  { x: -820, z: -1180, y: 694, r: 60 },
  { x: -1050, z: -520, y: 656, r: 62 },
  { x: -700, z: 120, y: 628, r: 64 },
];

export const PHOTO_POINTS = [
  { x: PLACES.templeHill.x, z: PLACES.templeHill.z, name: 'Pura Pagi Temple', maxAltM: 760 },
  { x: PLACES.riverBend.x, z: PLACES.riverBend.z, name: 'River Bend mirrors', maxAltM: 560 },
  { x: PLACES.northTemple.x, z: PLACES.northTemple.z, name: 'North Gate Temple', maxAltM: 900 },
  { x: PLACES.marketTown.x, z: PLACES.marketTown.z, name: 'Pasar Pagi rooftops', maxAltM: 640 },
];

export const MISSIONS = [
  {
    id: 'rings',
    title: 'Terrace Ring Course',
    brief: 'Thread 8 dawn rings over the paddy benches. Clean centre passes score double.',
    start: { x: -560, z: 860, y: 642, heading: 0.55, speedKt: 98, throttle: 0.66 },
  },
  {
    id: 'drop',
    title: 'Seed & Relief Drop',
    brief: 'Drop 3 seed crates into the marked paddy at Teras Village. Press X to release.',
    start: { x: -420, z: 240, y: 700, heading: -0.72, speedKt: 92, throttle: 0.6 },
  },
  {
    id: 'landing',
    title: 'Hilltop Strip Landing',
    brief: 'Land on Sawah Ridge Strip, gear down, flaps out, gentle sink. Grade S is the dream.',
    start: { x: 980, z: 340, y: 812, heading: 0, speedKt: 86, throttle: 0.42 },
  },
  {
    id: 'photo',
    title: 'Dawn Photo Survey',
    brief: 'Photograph 4 landmarks low in first light. Stay under the altitude cap at each.',
    start: { x: 60, z: 760, y: 620, heading: -0.5, speedKt: 95, throttle: 0.62 },
  },
];

export function createMission(index) {
  const def = MISSIONS[index];
  return {
    index,
    def,
    score: 0,
    startedAt: 0,
    finished: false,
    success: false,
    message: '',
    messageUntil: 0,
    ringIndex: 0,
    ringsClean: 0,
    cratesLeft: 3,
    cratesDropped: 0,
    cratesScored: 0,
    crate: null, // falling crate {x,z,y,vy,vx,vz,landed}
    photoIndex: 0,
    photosTaken: 0,
    flashUntil: 0,
    bestDropM: null,
    log: [],
  };
}

export function applyMissionStart(mission, state) {
  const s = mission.def.start;
  state.x = s.x;
  state.z = s.z;
  state.y = s.y;
  state.heading = s.heading;
  state.speedKt = s.speedKt;
  state.throttle = s.throttle;
  state.pitch = 0.02;
  state.bank = 0;
  state.fuel = 100;
  state.hull = 100;
  state.gearDown = mission.def.id === 'landing';
  state.flaps = mission.def.id === 'landing' ? 1 : 0;
  state.onGround = false;
  state.crashed = false;
  state.landed = false;
  state.engineOn = true;
  state.time = 0;
  state.distanceM = 0;
}

// The current objective as the HUD should show it, with a target point
// for the diamond marker.
export function currentObjective(mission, state) {
  const id = mission.def.id;
  if (mission.finished) {
    return { text: mission.success ? 'Sortie complete — well flown' : 'Sortie over', target: null };
  }
  if (id === 'rings') {
    const ring = RING_COURSE[mission.ringIndex];
    return {
      text: 'Ring ' + (mission.ringIndex + 1) + ' of ' + RING_COURSE.length + ' — thread the gold gate',
      target: ring ? { x: ring.x, z: ring.z, y: ring.y } : null,
    };
  }
  if (id === 'drop') {
    const v = PLACES.dropVillage;
    return {
      text:
        'Drop seed crates on Teras Village — ' + mission.cratesLeft +
        ' aboard, X to release',
      target: { x: v.x, z: v.z, y: heightAt(v.x, v.z) + 10 },
    };
  }
  if (id === 'landing') {
    return {
      text: 'Land northbound on ' + RUNWAY.name + ' — gear ' +
        (state.gearDown ? 'DOWN' : 'UP! press G') + ', flaps ' + state.flaps,
      target: { x: RUNWAY.x, z: RUNWAY.z + RUNWAY.length / 2 - 160, y: RUNWAY.elevation + 6 },
    };
  }
  const point = PHOTO_POINTS[mission.photoIndex];
  return {
    text:
      'Photograph ' + (point ? point.name : '') + ' below ' +
      Math.round((point ? point.maxAltM : 700) * 3.28) + ' ft',
    target: point ? { x: point.x, z: point.z, y: heightAt(point.x, point.z) + 40 } : null,
  };
}

function say(mission, state, text, seconds = 3.2) {
  mission.message = text;
  mission.messageUntil = state.time + seconds;
  mission.log.push(text);
}

// Release a crate: it inherits the plane's motion, then gravity and a
// little parachute drag decide where the seed lands.
export function dropCrate(mission, state) {
  if (mission.def.id !== 'drop' || mission.cratesLeft <= 0 || mission.crate) return false;
  const speedMs = state.speedKt * 0.514444;
  mission.crate = {
    x: state.x,
    z: state.z,
    y: state.y - 4,
    vx: Math.sin(state.heading) * speedMs * 0.92,
    vz: -Math.cos(state.heading) * speedMs * 0.92,
    vy: -2,
    landed: false,
    splash: 0,
  };
  mission.cratesLeft -= 1;
  mission.cratesDropped += 1;
  say(mission, state, 'Crate away — watch the parachute drift.');
  return true;
}

// Advance mission logic. events collects one-shot cues for audio:
// 'ring', 'crate', 'photo', 'finish'.
export function updateMission(mission, state, dt, events) {
  if (mission.finished) return;
  const id = mission.def.id;

  if (state.crashed) {
    mission.finished = true;
    mission.success = false;
    events.push('finish');
    return;
  }

  if (id === 'rings') {
    const ring = RING_COURSE[mission.ringIndex];
    if (ring) {
      const d = Math.hypot(state.x - ring.x, state.y - ring.y, state.z - ring.z);
      if (d < ring.r) {
        const clean = d < ring.r * 0.45;
        const gained = clean ? 220 : 120;
        mission.score += gained;
        if (clean) mission.ringsClean += 1;
        mission.ringIndex += 1;
        events.push('ring');
        if (mission.ringIndex >= RING_COURSE.length) {
          mission.score += Math.round(state.fuel) * 2 + Math.round(state.hull);
          mission.finished = true;
          mission.success = true;
          say(mission, state, 'Course complete — every ring threaded.', 6);
          events.push('finish');
        } else {
          say(mission, state, (clean ? 'Clean centre! +' : 'Through! +') + gained);
        }
      }
    }
  }

  if (id === 'drop') {
    const crate = mission.crate;
    if (crate && !crate.landed) {
      crate.vy = Math.max(crate.vy - 9.81 * dt, -13); // parachute terminal
      crate.vx *= Math.pow(0.55, dt);
      crate.vz *= Math.pow(0.55, dt);
      crate.x += crate.vx * dt;
      crate.z += crate.vz * dt;
      crate.y += crate.vy * dt;
      const ground = heightAt(crate.x, crate.z);
      if (crate.y <= ground + 1) {
        crate.y = ground + 1;
        crate.landed = true;
        crate.splash = 1;
        const v = PLACES.dropVillage;
        const dist = Math.round(Math.hypot(crate.x - v.x, crate.z - v.z));
        if (mission.bestDropM === null || dist < mission.bestDropM) mission.bestDropM = dist;
        let gained = 0;
        if (dist <= 90) gained = 320;
        else if (dist <= 190) gained = 210;
        else if (dist <= 340) gained = 110;
        else if (dist <= 560) gained = 40;
        mission.score += gained;
        if (gained > 0) mission.cratesScored += 1;
        events.push('crate');
        say(
          mission,
          state,
          gained > 0
            ? 'Crate down ' + dist + ' m from the village centre. +' + gained
            : 'Crate lost in the terraces, ' + dist + ' m out.',
          4,
        );
        mission.crate = null;
        if (mission.cratesDropped >= 3) {
          mission.score += Math.round(state.fuel);
          mission.finished = true;
          mission.success = mission.cratesScored > 0;
          events.push('finish');
        }
      }
    }
  }

  if (id === 'landing') {
    if (state.landed && state.onGround && state.speedKt < 26) {
      mission.score += state.landingGrade === 'S' ? 900 :
        state.landingGrade === 'A' ? 720 :
        state.landingGrade === 'B' ? 520 : 340;
      mission.score += Math.round(state.fuel) + Math.round(state.hull);
      mission.finished = true;
      mission.success = true;
      say(mission, state, state.landingNote, 6);
      events.push('finish');
    }
  }

  if (id === 'photo') {
    const point = PHOTO_POINTS[mission.photoIndex];
    if (point) {
      const dist = Math.hypot(state.x - point.x, state.z - point.z);
      if (dist < 300 && state.y <= point.maxAltM && !state.onGround) {
        mission.score += 260;
        mission.photosTaken += 1;
        mission.photoIndex += 1;
        mission.flashUntil = state.time + 0.35;
        events.push('photo');
        if (mission.photoIndex >= PHOTO_POINTS.length) {
          mission.score += Math.round(state.fuel) * 2;
          mission.finished = true;
          mission.success = true;
          say(mission, state, 'Survey complete — four frames in first light.', 6);
          events.push('finish');
        } else {
          say(mission, state, 'Frame captured: ' + point.name + '. +260');
        }
      } else if (dist < 300 && state.y > point.maxAltM) {
        if (state.time > mission.messageUntil) {
          say(mission, state, 'Too high for the frame — descend below ' +
            Math.round(point.maxAltM * 3.28) + ' ft.', 2.4);
        }
      }
    }
  }

  // Running out of fuel ends any sortie the hard way.
  if (state.fuel <= 0 && !state.engineOn && state.onGround) {
    mission.finished = true;
    mission.success = false;
    say(mission, state, 'Tanks dry. The terraces keep the plane tonight.', 6);
    events.push('finish');
  }
}

// Debrief lines and an overall grade for the end-of-sortie screen.
export function debrief(mission, state) {
  const lines = [];
  const id = mission.def.id;
  if (state.crashed) {
    lines.push('Aircraft down: ' + state.crashReason);
  }
  if (id === 'rings') {
    lines.push('Rings threaded: ' + mission.ringIndex + ' / ' + RING_COURSE.length +
      ' (' + mission.ringsClean + ' clean centres)');
  }
  if (id === 'drop') {
    lines.push('Crates scored: ' + mission.cratesScored + ' / 3' +
      (mission.bestDropM !== null ? ', best drop ' + mission.bestDropM + ' m' : ''));
  }
  if (id === 'landing' && state.landingNote) lines.push(state.landingNote);
  if (id === 'photo') {
    lines.push('Frames captured: ' + mission.photosTaken + ' / ' + PHOTO_POINTS.length);
  }
  lines.push('Flight time ' + Math.floor(state.time / 60) + ':' +
    String(Math.floor(state.time % 60)).padStart(2, '0') +
    ' · distance ' + (state.distanceM / 1000).toFixed(1) + ' km');
  lines.push('Fuel remaining ' + Math.round(state.fuel) + '% · hull ' +
    Math.round(state.hull) + '% · final heading ' +
    String(Math.round(headingDeg(state))).padStart(3, '0') + '°');
  let grade = 'C';
  if (mission.success && mission.score >= 1080) grade = 'S';
  else if (mission.success && mission.score >= 860) grade = 'A';
  else if (mission.success && mission.score >= 600) grade = 'B';
  else if (!mission.success) grade = state.crashed ? 'F' : 'C';
  return { lines, grade, score: mission.score };
}

export function bestScoreKey(missionIndex) {
  return 'terraced-dawn-best-' + MISSIONS[missionIndex].id;
}

export function loadBest(missionIndex) {
  try {
    return Number(localStorage.getItem(bestScoreKey(missionIndex)) || 0);
  } catch (err) {
    return 0;
  }
}

export function saveBest(missionIndex, score) {
  try {
    const prev = loadBest(missionIndex);
    if (score > prev) localStorage.setItem(bestScoreKey(missionIndex), String(score));
    return Math.max(prev, score);
  } catch (err) {
    return score;
  }
}
