// flight-model.js — how the little dawn courier flies.
// One job: the flight state and its physics. Throttle discipline, bank
// to turn, stall buffet, flap and gear drag, fuel burn, wind gusts off
// the ridge, graded touchdowns and honest crashes.

import { heightAt, onRunway, RUNWAY } from './terrain-world.js';

export const KT_TO_MS = 0.514444;
export const M_TO_FT = 3.28084;

export function createFlightState() {
  return {
    x: -420,
    z: 980,
    y: 640, // metres above sea level
    heading: 0.42, // radians, 0 = north, clockwise
    pitch: 0.02, // radians, positive = nose up
    bank: 0, // radians, positive = right wing down
    speedKt: 96,
    throttle: 0.62,
    vsFpm: 0,
    fuel: 100, // percent
    hull: 100, // percent
    gearDown: false,
    flaps: 0, // 0, 1, 2 stages
    onGround: false,
    crashed: false,
    crashReason: '',
    landed: false,
    landingGrade: '',
    landingNote: '',
    stall: false,
    overspeed: false,
    shake: 0,
    windKt: 6,
    windDir: 0.9,
    gustPhase: 0,
    time: 0,
    distanceM: 0,
    propAngle: 0,
    touchdownSink: 0,
    touchdownSpeed: 0,
    brakeOn: false,
    engineOn: true,
  };
}

export function headingDeg(state) {
  let d = (state.heading * 180) / Math.PI;
  d = ((d % 360) + 360) % 360;
  return d;
}

export function altitudeFt(state) {
  return state.y * M_TO_FT;
}

export function groundClearanceM(state) {
  return state.y - heightAt(state.x, state.z);
}

export function stallSpeedKt(state) {
  const base = 52 - state.flaps * 6;
  const bankLoad = 1 / Math.max(0.45, Math.cos(state.bank));
  return base * Math.sqrt(bankLoad);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// input: { pitchAxis, bankAxis, rudderAxis, throttleDelta, brake }
// axes are -1..1, pitchAxis positive pulls the nose up.
export function updateFlight(state, input, dt) {
  if (state.crashed) {
    state.shake = Math.max(0, state.shake - dt * 2);
    return;
  }
  state.time += dt;
  state.gustPhase += dt;

  // --- controls answer at every speed, softer when slow ---------------
  const authority = clamp(state.speedKt / 85, 0.35, 1.15);
  const targetBank = clamp(input.bankAxis, -1, 1) * 1.05;
  state.bank += (targetBank - state.bank) * Math.min(1, dt * 3.2 * authority);
  if (Math.abs(input.bankAxis) < 0.02) {
    state.bank *= Math.pow(0.35, dt); // wings level themselves gently
  }
  const pitchRate = input.pitchAxis * 0.55 * authority;
  state.pitch = clamp(state.pitch + pitchRate * dt, -0.62, 0.58);
  if (Math.abs(input.pitchAxis) < 0.02 && !state.onGround) {
    state.pitch += (0.015 - state.pitch) * Math.min(1, dt * 0.7);
  }
  state.throttle = clamp(state.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (state.fuel <= 0) state.engineOn = false;
  state.brakeOn = !!input.brake;

  // --- energy: thrust, drag, gravity along the flight path ------------
  // Drag tuned so cruise throttle settles near 120 kt, full throttle
  // near 155 kt, and flaps plus gear make 65 kt approaches holdable.
  const dragK = 0.00105 + state.flaps * 0.00038 +
    (state.gearDown ? 0.00032 : 0) +
    (state.brakeOn && !state.onGround ? 0.00055 : 0);
  const thrust = state.engineOn ? state.throttle * 26 : 0; // kt per second
  const drag = dragK * state.speedKt * state.speedKt;
  const gravityAlong = -Math.sin(state.pitch) * 34;
  let accel = thrust - drag + gravityAlong;
  if (state.onGround) {
    accel -= state.brakeOn ? 22 : 3.5; // rolling resistance / brakes
    if (state.speedKt < 1 && state.throttle < 0.25) accel = 0;
  }
  state.speedKt = clamp(state.speedKt + accel * dt, 0, 210);

  // --- stall and overspeed --------------------------------------------
  const vStall = stallSpeedKt(state);
  state.stall = !state.onGround && state.speedKt < vStall;
  if (state.stall) {
    state.pitch -= dt * 0.5; // the nose drops, as it should
    state.bank += Math.sin(state.time * 7) * dt * 0.25; // buffet wing-rock
    state.shake = Math.min(1, state.shake + dt * 3);
  }
  state.overspeed = state.speedKt > 168;
  if (state.overspeed) {
    state.shake = Math.min(1, state.shake + dt * 2.5);
    state.hull = Math.max(0, state.hull - dt * 1.6); // airframe complains
  }
  if (!state.stall && !state.overspeed) {
    state.shake = Math.max(0, state.shake - dt * 2.2);
  }

  // --- turn: bank does the turning, rudder only trims -----------------
  if (!state.onGround) {
    const turnRate = (9.81 * Math.tan(clamp(state.bank, -1.1, 1.1))) /
      Math.max(18, state.speedKt * KT_TO_MS);
    state.heading += turnRate * dt;
    state.heading += input.rudderAxis * 0.05 * dt;
  } else {
    // Ground steering with rudder at taxi speed.
    state.heading += input.rudderAxis * dt * clamp(state.speedKt / 30, 0, 1) * 0.5;
    state.bank *= Math.pow(0.001, dt);
    state.pitch = Math.max(0, state.pitch * Math.pow(0.3, dt));
  }

  // --- wind: a steady dawn breeze plus ridge gusts --------------------
  const gust = Math.sin(state.gustPhase * 0.9) * 2.4 + Math.sin(state.gustPhase * 2.7) * 1.3;
  state.windKt = 6 + gust;
  const windMs = state.windKt * KT_TO_MS;
  const windX = Math.sin(state.windDir) * windMs;
  const windZ = -Math.cos(state.windDir) * windMs;

  // --- move through the world -----------------------------------------
  const speedMs = state.speedKt * KT_TO_MS;
  const fwdX = Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  let climbMs = 0;
  if (state.onGround) {
    state.y = heightAt(state.x, state.z) + 2.2;
    // Rotate: enough speed and a pull lifts her off the strip.
    if (state.speedKt > 58 && state.pitch > 0.07) {
      state.onGround = false;
      state.landed = false;
      climbMs = speedMs * Math.sin(state.pitch);
    }
  } else {
    const liftFactor = state.stall ? 0.45 : 1;
    climbMs = speedMs * Math.sin(state.pitch) * liftFactor;
    if (state.stall) climbMs -= 4.5;
    // Gentle sink when slow and clean, float when flaps are out.
    climbMs -= Math.max(0, (70 - state.speedKt)) * 0.03 * (1 - state.flaps * 0.3);
  }
  state.vsFpm = climbMs * 196.85;
  state.x += (fwdX * speedMs + windX * (state.onGround ? 0 : 0.55)) * dt;
  state.z += (fwdZ * speedMs + windZ * (state.onGround ? 0 : 0.55)) * dt;
  state.y += climbMs * dt;
  state.distanceM += speedMs * dt;
  state.propAngle += dt * (6 + state.throttle * 55);

  // --- fuel burn turns a sortie into decisions ------------------------
  if (state.engineOn) {
    state.fuel = Math.max(0, state.fuel - dt * (0.055 + state.throttle * 0.21));
  }

  // --- ground contact: landing, scrape or crash -----------------------
  const groundY = heightAt(state.x, state.z);
  if (!state.onGround && state.y <= groundY + 2.2) {
    state.y = groundY + 2.2;
    touchDown(state);
  }
  if (state.y > 1500) state.y = 1500; // soft ceiling in the dawn haze
}

function touchDown(state) {
  const sinkFpm = state.vsFpm;
  const speed = state.speedKt;
  const bankDeg = Math.abs((state.bank * 180) / Math.PI);
  const strip = onRunway(state.x, state.z, 6);
  state.touchdownSink = sinkFpm;
  state.touchdownSpeed = speed;

  if (!state.gearDown) {
    crash(state, 'Belly landing — the gear was still up.');
    return;
  }
  if (sinkFpm < -950) {
    crash(state, 'Flown into the ground at ' + Math.round(-sinkFpm) + ' fpm.');
    return;
  }
  if (bankDeg > 24) {
    crash(state, 'Wingtip strike — ' + Math.round(bankDeg) + ' degrees of bank at touchdown.');
    return;
  }
  if (speed > 118) {
    crash(state, 'Too hot: ' + Math.round(speed) + ' kt at touchdown, gear collapsed.');
    return;
  }
  if (!strip && speed > 74) {
    crash(state, 'Rough paddy at ' + Math.round(speed) + ' kt — nose dug into a terrace bank.');
    return;
  }

  state.onGround = true;
  state.landed = true;
  // Damage from a firm arrival.
  if (sinkFpm < -520) state.hull = Math.max(0, state.hull - 22);
  else if (sinkFpm < -340) state.hull = Math.max(0, state.hull - 9);
  if (!strip) state.hull = Math.max(0, state.hull - 12);

  const graded = gradeLanding(state, strip);
  state.landingGrade = graded.grade;
  state.landingNote = graded.note;
}

export function gradeLanding(state, onStrip) {
  const sink = Math.abs(state.touchdownSink);
  const speed = state.touchdownSpeed;
  const bankDeg = Math.abs((state.bank * 180) / Math.PI);
  const centre = Math.abs(state.x - RUNWAY.x);
  let points = 100;
  points -= Math.max(0, sink - 120) / 9;
  points -= Math.max(0, speed - 62) * 0.9;
  points -= bankDeg * 1.6;
  if (onStrip) points -= Math.max(0, centre - 14) * 0.35;
  else points -= 26;
  if (!state.flaps) points -= 6;
  points = Math.round(clamp(points, 0, 100));
  let grade = 'C';
  if (points >= 92) grade = 'S';
  else if (points >= 80) grade = 'A';
  else if (points >= 62) grade = 'B';
  const where = onStrip ? 'on the ridge strip' : 'in the paddies';
  const note =
    grade + ' landing ' + where + ': ' + Math.round(speed) + ' kt, ' +
    Math.round(state.touchdownSink) + ' fpm, ' + points + '/100.';
  return { grade, points, note };
}

function crash(state, reason) {
  state.crashed = true;
  state.crashReason = reason;
  state.hull = Math.max(0, state.hull - 65);
  state.shake = 1;
  state.speedKt = 0;
  state.throttle = 0;
  state.engineOn = false;
}

// A compact one-line summary for the debrief and the HUD.
export function flightSummary(state) {
  return {
    altFt: Math.round(altitudeFt(state)),
    speedKt: Math.round(state.speedKt),
    heading: Math.round(headingDeg(state)),
    fuel: Math.round(state.fuel),
    hull: Math.round(state.hull),
    minutes: Math.floor(state.time / 60),
    seconds: Math.floor(state.time % 60),
  };
}
