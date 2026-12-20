// screenshot-states.js — deterministic ?shot= states for the dossier.
// One job: put the real game into a real mid-flight moment — same
// physics state, same seeded world, same frame every load — so the
// four screenshots are honest renders of play, never mockups.

import { createMission, applyMissionStart, RING_COURSE } from './mission-director.js';
import { RUNWAY, PLACES, heightAt } from './terrain-world.js';

// Each shot: which mission, where the plane truly is, what the score
// and lamps say. The renderer and HUD draw them exactly as in play.
export function shotFromQuery(search) {
  const params = new URLSearchParams(search || '');
  const shot = params.get('shot');
  return ['cover', 'approach', 'mission', 'debrief'].includes(shot) ? shot : null;
}

export function applyShotState(shot, game) {
  const { state } = game;
  game.screen = 'fly';
  game.paused = false;
  game.cameraMode = 'chase';
  game.frozen = true;

  if (shot === 'cover') {
    // Threading the terrace rings at dawn: plane banked gently toward
    // ring 3, gold gate dead ahead, river and temple roofs below.
    game.mission = createMission(0);
    applyMissionStart(game.mission, state);
    const ring = RING_COURSE[2];
    game.mission.ringIndex = 2;
    game.mission.ringsClean = 1;
    game.mission.score = 340;
    // Sit 430 m short of the ring, lined up on it, slightly below.
    const heading = Math.atan2(ring.x - 180, -(ring.z - 430));
    state.x = ring.x - Math.sin(0.62) * 430;
    state.z = ring.z + Math.cos(0.62) * 430;
    state.y = ring.y - 14;
    state.heading = 0.62;
    void heading;
    state.pitch = 0.045;
    state.bank = 0.24;
    state.speedKt = 104;
    state.throttle = 0.72;
    state.vsFpm = 420;
    state.fuel = 86;
    state.hull = 100;
    state.gearDown = false;
    state.flaps = 0;
    state.time = 74;
    game.mission.message = 'Clean centre! +220';
    game.mission.messageUntil = state.time + 3;
    game.shotTime = 12.4;
  }

  if (shot === 'approach') {
    // Short final to the hilltop strip: gear down, full flap, PAPI
    // and glide gates ahead, runway filling the windscreen.
    game.mission = createMission(2);
    applyMissionStart(game.mission, state);
    state.x = RUNWAY.x + 70;
    state.z = RUNWAY.z + RUNWAY.length / 2 + 470;
    state.y = RUNWAY.elevation + 28;
    state.heading = -0.13;
    state.pitch = -0.028;
    state.bank = 0.05;
    state.speedKt = 68;
    state.throttle = 0.34;
    state.vsFpm = -430;
    state.fuel = 71;
    state.hull = 100;
    state.gearDown = true;
    state.flaps = 2;
    state.time = 138;
    game.mission.message = 'On glide — PAPI two white, two red';
    game.mission.messageUntil = state.time + 3;
    game.shotTime = 21.7;
  }

  if (shot === 'mission') {
    // The seed drop: crate under its orange parachute, target rings
    // on the village paddy below, temple roofs to port.
    game.mission = createMission(1);
    applyMissionStart(game.mission, state);
    const v = PLACES.dropVillage;
    state.x = v.x + 560;
    state.z = v.z + 640;
    state.y = heightAt(v.x, v.z) + 255;
    state.heading = Math.atan2(v.x - state.x, -(v.z - state.z));
    state.pitch = -0.01;
    state.bank = -0.3;
    state.speedKt = 88;
    state.throttle = 0.55;
    state.vsFpm = -120;
    state.fuel = 79;
    state.hull = 100;
    state.gearDown = false;
    state.flaps = 1;
    state.time = 96;
    game.mission.cratesLeft = 2;
    game.mission.cratesDropped = 1;
    game.mission.score = 0;
    game.mission.crate = {
      x: v.x + 430,
      z: v.z + 185,
      y: heightAt(v.x, v.z) + 168,
      vx: -6,
      vz: -8,
      vy: -11,
      landed: false,
      splash: 0,
    };
    game.mission.message = 'Crate away — watch the parachute drift.';
    game.mission.messageUntil = state.time + 3;
    game.shotTime = 9.3;
  }

  if (shot === 'debrief') {
    // Rolled out on the ridge strip at dawn, grade on the board.
    game.mission = createMission(2);
    applyMissionStart(game.mission, state);
    state.x = RUNWAY.x - 6;
    state.z = RUNWAY.z + 60;
    state.y = RUNWAY.elevation + 2.2;
    state.heading = 0.01;
    state.pitch = 0;
    state.bank = 0;
    state.speedKt = 0;
    state.throttle = 0;
    state.vsFpm = 0;
    state.fuel = 68;
    state.hull = 100;
    state.gearDown = true;
    state.flaps = 2;
    state.onGround = true;
    state.landed = true;
    state.touchdownSink = -148;
    state.touchdownSpeed = 61;
    state.landingGrade = 'S';
    state.landingNote = 'S landing on the ridge strip: 61 kt, -148 fpm, 96/100.';
    state.time = 214;
    state.distanceM = 12400;
    game.mission.score = 1168;
    game.mission.finished = true;
    game.mission.success = true;
    game.mission.log = [state.landingNote];
    game.screen = 'debrief';
    game.shotTime = 30.6;
  }
  return game;
}
