// main.js — Terraced Dawn: a dawn courier over emerald rice terraces.
// One job: wire the world, flight model, missions, instruments, input
// and audio into a playable game — title, four sorties, debriefs —
// and render each frame in painter's order.

import { createFlightState, updateFlight, groundClearanceM } from './flight-model.js';
import { heightAt } from './terrain-world.js';
import {
  MISSIONS, createMission, applyMissionStart, currentObjective,
  updateMission, dropCrate, debrief, loadBest, saveBest,
} from './mission-director.js';
import {
  makeProjector, drawSky, drawClouds, drawTerrain, drawRunway, drawRings,
  drawDropZone, drawPhotoBeacons, drawApproachGuides, drawObjects,
  drawMist, drawSpeedLines,
} from './scene-renderer.js';
import { drawAircraft, drawAircraftShadow, drawCockpitFrame } from './aircraft-renderer.js';
import { drawInstrumentPanel, drawHud } from './instrument-panel.js';
import { InputControls, CONTROL_LINES } from './input-controls.js';
import { AudioSynth } from './audio-synth.js';
import { shotFromQuery, applyShotState } from './screenshot-states.js';

const W = 1280;
const H = 800;
const TITLE = 'TERRACED DAWN';
const SUBTITLE = '4 missions · ring course · seed drop · hilltop landing · photo survey · full lit instruments';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new InputControls(canvas);
const audio = new AudioSynth();

const game = {
  screen: 'title', // title | fly | debrief
  mission: createMission(0),
  state: createFlightState(),
  selected: 0,
  paused: false,
  frozen: false,
  shotTime: 0,
  cameraMode: 'chase',
  camHeading: 0.62,
  camPitch: 0,
  camBank: 0,
  particles: [],
  finishTimer: -1,
  bestSaved: false,
  stallBeepAt: 0,
  wasAirborne: true,
  time: 0,
};

function resetTitleScene() {
  game.mission = createMission(game.selected);
  applyMissionStart(game.mission, game.state);
  const s = game.state;
  s.x = 390;
  s.z = -410;
  s.y = 712;
  s.heading = 0.62;
  s.bank = 0.2;
  s.pitch = 0.04;
  s.speedKt = 102;
  s.throttle = 0.7;
  s.fuel = 92;
  game.camHeading = s.heading;
  game.camBank = s.bank;
  game.camPitch = s.pitch;
}

function startMission(index) {
  game.selected = index;
  game.mission = createMission(index);
  applyMissionStart(game.mission, game.state);
  game.screen = 'fly';
  game.paused = false;
  game.finishTimer = -1;
  game.bestSaved = false;
  game.particles = [];
  game.wasAirborne = true;
  game.camHeading = game.state.heading;
  game.camBank = 0;
  game.camPitch = 0;
  audio.ensureStarted();
}

function angleLerp(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function spawnParticles(x, y, z, count, color, spread, rise, life) {
  for (let i = 0; i < count; i++) {
    game.particles.push({
      x: x + (Math.random() - 0.5) * 8,
      y: y + Math.random() * 3,
      z: z + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * spread,
      vy: Math.random() * rise,
      vz: (Math.random() - 0.5) * spread,
      life: life * (0.6 + Math.random() * 0.7),
      age: 0,
      color,
      size: 2.4 + Math.random() * 4.2,
    });
  }
}

function updateParticles(dt) {
  for (const p of game.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= dt * 2.2;
  }
  game.particles = game.particles.filter((p) => p.age < p.life);
}

function handleCommands() {
  const s = game.state;
  if (input.take('KeyM')) {
    audio.ensureStarted();
    audio.setMuted(!audio.muted);
  }
  if (game.screen === 'title') {
    for (let i = 0; i < 4; i++) {
      if (input.take('Digit' + (i + 1))) {
        game.selected = i;
        resetTitleScene();
      }
    }
    if (input.take('ArrowDown')) {
      game.selected = (game.selected + 1) % 4;
      resetTitleScene();
    }
    if (input.take('ArrowUp')) {
      game.selected = (game.selected + 3) % 4;
      resetTitleScene();
    }
    if (input.take('Enter') || input.take('NumpadEnter')) startMission(game.selected);
    if (input.take('MouseDown')) {
      const mx = ((input.mouseX + 1) / 2) * W;
      const my = ((input.mouseY + 1) / 2) * H;
      for (let i = 0; i < 4; i++) {
        const y = 252 + i * 74;
        if (mx > 70 && mx < 700 && my > y && my < y + 64) {
          if (game.selected === i) startMission(i);
          else {
            game.selected = i;
            resetTitleScene();
          }
        }
      }
      audio.ensureStarted();
    }
    return;
  }
  if (game.screen === 'debrief') {
    if (input.take('Enter') || input.take('NumpadEnter')) {
      startMission((game.mission.index + 1) % 4);
    }
    if (input.take('KeyR')) startMission(game.mission.index);
    if (input.take('Escape')) {
      game.screen = 'title';
      resetTitleScene();
    }
    return;
  }
  // Flying.
  if (input.take('Escape')) {
    game.screen = 'title';
    resetTitleScene();
    return;
  }
  if (input.take('KeyP')) game.paused = !game.paused;
  if (input.take('KeyR')) {
    startMission(game.mission.index);
    return;
  }
  if (input.take('KeyC')) {
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
  }
  if (!game.paused) {
    if (input.take('KeyF')) {
      s.flaps = (s.flaps + 1) % 3;
      audio.flap();
    }
    if (input.take('KeyG') && !s.onGround) {
      s.gearDown = !s.gearDown;
      audio.gear();
    }
    if (input.take('KeyX')) {
      if (dropCrate(game.mission, s)) audio.tone(660, 0.14, 'triangle', 0.1);
    }
    if (input.take('MouseDown')) audio.ensureStarted();
  }
}

function update(dt) {
  game.time += dt;
  handleCommands();
  const s = game.state;

  if (game.screen === 'title') {
    s.propAngle += dt * 42;
    s.bank = 0.2 + Math.sin(game.time * 0.5) * 0.05;
    audio.update(s, false);
    updateParticles(dt);
    return;
  }
  if (game.screen !== 'fly' || game.paused) {
    audio.update(s, false);
    return;
  }

  const wasCrashed = s.crashed;
  const axes = input.axes();
  updateFlight(s, axes, dt);
  const events = [];
  updateMission(game.mission, s, dt, events);
  for (const event of events) {
    if (event === 'ring') {
      audio.ring();
      spawnParticles(s.x, s.y, s.z, 26, '#ffd76a', 16, 7, 0.9);
    } else if (event === 'crate') {
      audio.crate();
    } else if (event === 'photo') {
      audio.photo();
    } else if (event === 'finish') {
      audio.fanfare(game.mission.success);
      if (game.finishTimer < 0) game.finishTimer = 2.1;
    }
  }
  if (s.crashed && !wasCrashed) {
    audio.crash();
    spawnParticles(s.x, s.y + 3, s.z, 60, '#ff8a3c', 26, 15, 1.6);
    spawnParticles(s.x, s.y + 5, s.z, 40, '#4a4a44', 14, 11, 2.4);
    if (game.finishTimer < 0) game.finishTimer = 2.4;
  }
  if (game.wasAirborne && s.onGround && !s.crashed) {
    audio.touchdown();
    spawnParticles(s.x, s.y, s.z, 30, '#d8cba6', 20, 6, 1.1);
  }
  game.wasAirborne = !s.onGround;
  if (s.stall && game.time > game.stallBeepAt) {
    audio.stallWarn();
    game.stallBeepAt = game.time + 0.85;
  }
  if (game.mission.finished && game.finishTimer > 0) {
    game.finishTimer -= dt;
    if (game.finishTimer <= 0) {
      if (!game.bestSaved) {
        saveBest(game.mission.index, game.mission.score);
        game.bestSaved = true;
      }
      game.screen = 'debrief';
    }
  }
  // Camera lag: heading and bank trail the plane, never fight her.
  const k = Math.min(1, dt * 4.2);
  game.camHeading = angleLerp(game.camHeading, s.heading, k);
  game.camBank += (s.bank - game.camBank) * Math.min(1, dt * 3.4);
  game.camPitch += (s.pitch - game.camPitch) * Math.min(1, dt * 3.8);
  updateParticles(dt);
  audio.update(s, true);
}

function cameraFor() {
  const s = game.state;
  if (game.frozen || game.screen === 'title') {
    game.camHeading = s.heading;
    game.camBank = s.bank;
    game.camPitch = s.pitch;
  }
  const back = game.cameraMode === 'cockpit' ? 2 : 46;
  const up = game.cameraMode === 'cockpit' ? 2.6 : 10.5;
  return {
    x: s.x - Math.sin(game.camHeading) * back,
    y: s.y + up,
    z: s.z + Math.cos(game.camHeading) * back,
    heading: game.camHeading,
    pitch: game.camPitch * 0.55 - 0.028,
    bank: game.camBank,
  };
}

function drawParticles(projector) {
  for (const p of game.particles) {
    const s = projector.project(p.x, p.y, p.z);
    if (!s) continue;
    const fade = 1 - p.age / p.life;
    ctx.save();
    ctx.globalAlpha = 0.75 * fade;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1.4, p.size * s.scale * 3), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(x, y, w, h, alpha = 0.88) {
  roundRect(x, y, w, h, 16);
  ctx.fillStyle = 'rgba(7,28,20,' + alpha + ')';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,162,74,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawTitle() {
  // Gradient scrim so text reads over the dawn valley.
  const scrim = ctx.createLinearGradient(0, 0, W, 0);
  scrim.addColorStop(0, 'rgba(5,24,17,0.78)');
  scrim.addColorStop(0.62, 'rgba(5,24,17,0.42)');
  scrim.addColorStop(1, 'rgba(5,24,17,0.05)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('✈  DAWN COURIER · TD-07', 72, 76);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 76px system-ui, sans-serif';
  ctx.fillText(TITLE, 68, 148);
  ctx.fillStyle = '#cdeeda';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText(SUBTITLE, 72, 184);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#a9cbb4';
  ctx.fillText('Fly the emerald terraces at first light: thread gold rings, drop seed to', 72, 214);
  ctx.fillText('the village, grease the hilltop strip, photograph the temples.', 72, 236);

  MISSIONS.forEach((mission, i) => {
    const y = 252 + i * 74;
    const selected = i === game.selected;
    roundRect(70, y, 630, 64, 12);
    ctx.fillStyle = selected ? 'rgba(14,90,58,0.94)' : 'rgba(7,28,20,0.78)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd76a' : 'rgba(157,184,164,0.45)';
    ctx.lineWidth = selected ? 2.6 : 1.2;
    ctx.stroke();
    ctx.fillStyle = selected ? '#ffd76a' : '#9db8a4';
    ctx.font = 'bold 26px ui-monospace, monospace';
    ctx.fillText(String(i + 1), 92, y + 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 23px system-ui, sans-serif';
    ctx.fillText(mission.title, 132, y + 30);
    ctx.fillStyle = '#cdeeda';
    ctx.font = '14.5px system-ui, sans-serif';
    ctx.fillText(mission.brief, 132, y + 52);
    const best = loadBest(i);
    if (best > 0) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd76a';
      ctx.font = 'bold 15px ui-monospace, monospace';
      ctx.fillText('BEST ' + best, 682, y + 30);
      ctx.textAlign = 'left';
    }
  });

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('Press 1–4 to choose · ENTER to fly · click a mission twice', 72, 590);

  // Controls card, lower right, clear of the panel.
  panel(742, 252, 468, 338, 0.82);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('CONTROLS', 770, 288);
  ctx.font = '15.5px system-ui, sans-serif';
  CONTROL_LINES.forEach(([key, what], i) => {
    const y = 318 + i * 19.5;
    ctx.fillStyle = '#7dffb0';
    ctx.font = 'bold 15px ui-monospace, monospace';
    ctx.fillText(key, 770, y);
    ctx.fillStyle = '#e8f3e4';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(what, 918, y);
  });
}

function drawDebrief() {
  const result = debrief(game.mission, game.state);
  const best = Math.max(loadBest(game.mission.index), result.score);
  panel(700, 118, 512, 468, 0.92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(game.mission.success ? 'SORTIE COMPLETE' : 'SORTIE OVER', 736, 162);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(game.mission.def.title, 736, 202);

  // Grade medallion.
  const gx = 1136;
  const gy = 196;
  const grad = ctx.createRadialGradient(gx - 14, gy - 16, 6, gx, gy, 52);
  grad.addColorStop(0, '#ffe9a8');
  grad.addColorStop(1, '#c8912a');
  ctx.beginPath();
  ctx.arc(gx, gy, 50, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#7a5a14';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#3a2a06';
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(result.grade, gx, gy + 21);
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('GRADE', gx, gy + 72);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#cdeeda';
  ctx.font = '17px system-ui, sans-serif';
  result.lines.forEach((line, i) => {
    ctx.fillText(line, 736, 262 + i * 30);
  });
  const scoreY = 262 + result.lines.length * 30 + 26;
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('SCORE', 736, scoreY);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px ui-monospace, monospace';
  ctx.fillText(String(result.score), 736, scoreY + 50);
  ctx.fillStyle = '#9db8a4';
  ctx.font = 'bold 16px ui-monospace, monospace';
  ctx.fillText('BEST ' + best, 980, scoreY + 50);
  ctx.fillStyle = '#e8f3e4';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('ENTER next mission · R fly again · ESC title', 736, 556);
}

function drawPaused() {
  ctx.fillStyle = 'rgba(5,20,14,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 230, H / 2 - 120, 460, 220, 0.94);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 48);
  ctx.fillStyle = '#cdeeda';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('P resume · R restart · ESC title · M mute', W / 2, H / 2 - 8);
  ctx.font = '15px system-ui, sans-serif';
  CONTROL_LINES.slice(0, 6).forEach(([key, what], i) => {
    ctx.fillText(key + ' — ' + what, W / 2, H / 2 + 26 + i * 21);
  });
}

function render() {
  const s = game.state;
  const time = game.frozen ? game.shotTime : game.time;
  const cam = cameraFor();
  const projector = makeProjector(cam, W, H);

  drawSky(ctx, cam, W, H, projector.horizonY, time);
  drawClouds(ctx, cam, projector.project, W, H, time);
  drawTerrain(ctx, cam, projector, W, H);
  drawRunway(ctx, projector, s, time);
  drawDropZone(ctx, projector, game.mission, time);
  drawApproachGuides(ctx, projector, game.mission, s);
  drawRings(ctx, projector, game.mission, time);
  drawPhotoBeacons(ctx, projector, game.mission, time);
  drawObjects(ctx, cam, projector, W, H);
  drawMist(ctx, cam, projector, W, time);

  if (game.cameraMode === 'chase') {
    drawAircraftShadow(ctx, s, projector.project, heightAt(s.x, s.z));
  }
  drawParticles(projector);

  // The plane herself, large in frame; shake rides on top.
  const shakeX = s.shake > 0 ? Math.sin(time * 61) * 7 * s.shake : 0;
  const shakeY = s.shake > 0 ? Math.cos(time * 53) * 6 * s.shake : 0;
  if (game.cameraMode === 'chase') {
    const planeY = 458 - s.pitch * 90 + shakeY;
    const planeSize = game.screen === 'title' ? 232 : 264;
    drawAircraft(ctx, s, W / 2 + shakeX, planeY, planeSize, time);
  } else {
    drawCockpitFrame(ctx, s, W, H, time);
  }
  drawSpeedLines(ctx, s, W, H, time);

  if (game.screen === 'title') {
    drawTitle();
  } else {
    const objective = currentObjective(game.mission, s);
    const targetScreen = objective.target
      ? projector.project(objective.target.x, objective.target.y, objective.target.z)
      : null;
    drawHud(ctx, s, game.mission, objective, targetScreen, W, H, time);
    // Ground clearance whisper when low over the terraces.
    const clearance = groundClearanceM(s);
    if (!s.onGround && clearance < 90 && game.screen === 'fly') {
      ctx.textAlign = 'center';
      ctx.fillStyle = clearance < 38 ? '#ff5040' : '#ffb43c';
      ctx.font = 'bold 19px ui-monospace, monospace';
      ctx.fillText('RADAR ALT ' + Math.max(0, Math.round(clearance * 3.28)) + ' FT',
        W / 2, H - 196);
    }
  }
  drawInstrumentPanel(ctx, s, W, H);

  // Photo flash.
  if (game.mission.flashUntil && s.time < game.mission.flashUntil) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(0, 0, W, H);
  }
  if (game.screen === 'debrief') drawDebrief();
  if (game.paused && game.screen === 'fly') drawPaused();
  input.clearPressed();
}

// Boot: a ?shot= state for screenshots, else the title over the valley.
const shot = shotFromQuery(window.location.search);
if (shot) {
  applyShotState(shot, game);
  game.time = game.shotTime;
} else {
  resetTitleScene();
}
render();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!game.frozen) update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
