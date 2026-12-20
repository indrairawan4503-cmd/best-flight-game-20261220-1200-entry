// aircraft-renderer.js — the dawn courier herself, drawn large.
// One job: a built-looking little bush plane from the chase camera —
// cream and emerald paint, dihedral wings, spinning prop blur, lit nav
// lights, gear and flaps that show their state, and her shadow racing
// over the paddies below.

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, fill, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

// Soft shadow blob projected onto the terrain under the plane.
// project(x, y, z) -> {x, y, scale} | null comes from the scene renderer.
export function drawAircraftShadow(ctx, state, project, groundY) {
  const p = project(state.x, groundY + 1, state.z);
  if (!p) return;
  const height = Math.max(0, state.y - groundY);
  const spread = Math.max(26, 150 - height * 0.22);
  const alpha = Math.max(0.06, 0.34 - height * 0.0009);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-state.bank * 0.4);
  ellipse(ctx, 0, 0, spread, spread * 0.24, '#0d2b18', alpha);
  ellipse(ctx, 0, 0, spread * 0.42, spread * 0.13, '#0d2b18', alpha * 0.8);
  ctx.restore();
}

// The chase-view plane. cx, cy is where her centre sits on screen;
// size is the half wingspan in pixels; bank/pitch tilt the whole airframe.
export function drawAircraft(ctx, state, cx, cy, size, time) {
  const bank = state.bank;
  const pitch = state.pitch;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bank * 0.92);
  const s = size / 300; // design units: half-span 300
  ctx.scale(s, s);
  // Pitch foreshortens the fuselage and lifts the nose against the tail.
  const lift = -pitch * 120;
  const squash = 1 - Math.abs(pitch) * 0.35;

  // --- prop blur disc, peeking ahead of the nose ----------------------
  const propR = 78 * (0.55 + state.throttle * 0.45);
  ctx.save();
  ctx.translate(0, -118 * squash + lift);
  ellipse(ctx, 0, 0, propR, propR * 0.94, '#2b2b26', 0.07 + state.throttle * 0.07);
  ctx.strokeStyle = 'rgba(40,40,34,0.22)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, propR, propR * 0.94, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Two blurred blade ghosts sweeping with the prop angle.
  for (let i = 0; i < 2; i++) {
    const a = state.propAngle + i * Math.PI;
    ctx.strokeStyle = 'rgba(30,30,26,0.5)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -propR * 0.92, Math.sin(a) * -propR * 0.86);
    ctx.lineTo(Math.cos(a) * propR * 0.92, Math.sin(a) * propR * 0.86);
    ctx.stroke();
  }
  ctx.restore();

  // --- main wing with dihedral, emerald tips, aileron hints -----------
  const dihedral = 34;
  const wingY = -18 + lift * 0.4;
  // Left wing (port, red light)
  poly(ctx, [[-26, wingY - 14], [-300, wingY - dihedral], [-300, wingY - dihedral + 30],
    [-26, wingY + 34]], '#f3ead2');
  poly(ctx, [[-300, wingY - dihedral], [-238, wingY - dihedral + 7], [-238, wingY - dihedral + 34],
    [-300, wingY - dihedral + 30]], '#0e7a4a');
  poly(ctx, [[-232, wingY - dihedral + 24], [-120, wingY + 8], [-120, wingY + 26],
    [-232, wingY - dihedral + 36]], '#d8cba6'); // aileron
  // Right wing (starboard, green light)
  poly(ctx, [[26, wingY - 14], [300, wingY - dihedral], [300, wingY - dihedral + 30],
    [26, wingY + 34]], '#f3ead2');
  poly(ctx, [[300, wingY - dihedral], [238, wingY - dihedral + 7], [238, wingY - dihedral + 34],
    [300, wingY - dihedral + 30]], '#0e7a4a');
  poly(ctx, [[232, wingY - dihedral + 24], [120, wingY + 8], [120, wingY + 26],
    [232, wingY - dihedral + 36]], '#d8cba6');
  // Wing walk stripes and registration on the right wing.
  ctx.fillStyle = '#e8871e';
  ctx.fillRect(-196, wingY - dihedral + 16, 120, 7);
  ctx.fillRect(76, wingY - dihedral + 16, 120, 7);
  ctx.fillStyle = '#14532d';
  ctx.font = 'bold 25px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TD-07', 168, wingY - dihedral + 13);

  // Flaps droop visibly when selected.
  if (state.flaps > 0) {
    const droop = state.flaps * 13;
    poly(ctx, [[-118, wingY + 26], [-34, wingY + 34], [-34, wingY + 34 + droop],
      [-118, wingY + 26 + droop]], '#c9b98d');
    poly(ctx, [[118, wingY + 26], [34, wingY + 34], [34, wingY + 34 + droop],
      [118, wingY + 26 + droop]], '#c9b98d');
  }

  // --- fuselage: tapered body, emerald cheatline, orange tail band ----
  const noseY = -128 * squash + lift;
  const tailY = 128 * squash + lift * 0.25;
  const bodyGrad = ctx.createLinearGradient(-46, 0, 46, 0);
  bodyGrad.addColorStop(0, '#cbbd97');
  bodyGrad.addColorStop(0.32, '#f7efdb');
  bodyGrad.addColorStop(0.55, '#fffaf0');
  bodyGrad.addColorStop(1, '#b7a67f');
  ctx.beginPath();
  ctx.moveTo(0, noseY);
  ctx.bezierCurveTo(40, noseY + 26, 47, -40 + lift * 0.6, 42, 18);
  ctx.bezierCurveTo(36, 72, 20, tailY - 26, 9, tailY);
  ctx.lineTo(-9, tailY);
  ctx.bezierCurveTo(-20, tailY - 26, -36, 72, -42, 18);
  ctx.bezierCurveTo(-47, -40 + lift * 0.6, -40, noseY + 26, 0, noseY);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  // Cheatlines
  poly(ctx, [[-43, 6], [-16, 2], [-13, 74], [-34, 70]], '#0e7a4a');
  poly(ctx, [[43, 6], [16, 2], [13, 74], [34, 70]], '#0e7a4a');
  poly(ctx, [[-24, 78], [24, 78], [18, 96], [-18, 96]], '#e8871e');

  // --- canopy with dawn glint and a pilot silhouette ------------------
  const canopyY = -52 * squash + lift * 0.75;
  const canopyGrad = ctx.createLinearGradient(-30, canopyY - 40, 30, canopyY + 42);
  canopyGrad.addColorStop(0, '#bfe6f2');
  canopyGrad.addColorStop(0.45, '#3d7ea6');
  canopyGrad.addColorStop(1, '#173d57');
  ctx.beginPath();
  ctx.ellipse(0, canopyY, 31, 46 * squash, 0, 0, Math.PI * 2);
  ctx.fillStyle = canopyGrad;
  ctx.fill();
  ctx.strokeStyle = '#8a7a55';
  ctx.lineWidth = 3;
  ctx.stroke();
  ellipse(ctx, 0, canopyY + 12, 13, 17, '#12222e', 0.85); // pilot head/shoulders
  ellipse(ctx, -13, canopyY - 20, 12, 22, '#ffffff', 0.5); // sun glint
  ctx.strokeStyle = 'rgba(20,40,55,0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, canopyY - 44 * squash);
  ctx.lineTo(0, canopyY + 44 * squash);
  ctx.stroke();

  // --- tail: fin with sunrise emblem, stabiliser, elevator ------------
  poly(ctx, [[-7, tailY - 58], [0, tailY - 118], [9, tailY - 58], [7, tailY - 6],
    [-7, tailY - 6]], '#0e7a4a');
  ellipse(ctx, 0, tailY - 84, 7.5, 7.5, '#f6b73c');
  poly(ctx, [[-104, tailY - 26], [-10, tailY - 38], [-10, tailY - 4], [-104, tailY + 2]],
    '#f3ead2');
  poly(ctx, [[104, tailY - 26], [10, tailY - 38], [10, tailY - 4], [104, tailY + 2]],
    '#f3ead2');
  poly(ctx, [[-104, tailY - 26], [-76, tailY - 30], [-76, tailY - 2], [-104, tailY + 2]],
    '#e8871e');
  poly(ctx, [[104, tailY - 26], [76, tailY - 30], [76, tailY - 2], [104, tailY + 2]],
    '#e8871e');

  // --- landing gear: legs, spats and wheels when down -----------------
  if (state.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#4a4234';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(side * 30, 34);
      ctx.lineTo(side * 74, 96);
      ctx.stroke();
      poly(ctx, [[side * 58, 74], [side * 92, 74], [side * 96, 118], [side * 54, 118]],
        '#0e7a4a');
      ellipse(ctx, side * 75, 122, 17, 12, '#1c1c1c');
      ellipse(ctx, side * 75, 122, 7, 5, '#9a9a92');
    }
    ctx.strokeStyle = '#4a4234';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, tailY - 4);
    ctx.lineTo(0, tailY + 24);
    ctx.stroke();
    ellipse(ctx, 0, tailY + 30, 9, 7, '#1c1c1c');
  }

  // --- nav lights, strobe, landing light ------------------------------
  const blink = Math.sin(time * 6.2) > 0.86;
  glowDot(ctx, -300, wingY - dihedral + 15, '#ff3b30', 9);
  glowDot(ctx, 300, wingY - dihedral + 15, '#2ee66b', 9);
  if (blink) glowDot(ctx, 0, tailY - 4, '#ffffff', 13);
  if (state.gearDown) glowDot(ctx, -58, wingY + 4, '#fff3b0', 12);

  // Damage smoke trail hint when the hull is hurt.
  if (state.hull < 55) {
    for (let i = 0; i < 5; i++) {
      const t = (time * 0.9 + i * 0.2) % 1;
      ellipse(ctx, Math.sin(i * 2.4) * 14 * t, tailY + t * 120,
        10 + t * 30, 8 + t * 20, '#3a3a36', 0.32 * (1 - t));
    }
  }
  ctx.restore();
}

function glowDot(ctx, x, y, color, r) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
  g.addColorStop(0, color);
  g.addColorStop(0.35, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ellipse(ctx, x, y, r * 0.55, r * 0.55, '#ffffff');
}

// Cockpit view dressing: nose, prop arc and window pillars, so camera C
// still feels like sitting in the same aeroplane.
export function drawCockpitFrame(ctx, state, w, h, time) {
  ctx.save();
  // Nose cowling
  const noseGrad = ctx.createLinearGradient(0, h - 330, 0, h - 150);
  noseGrad.addColorStop(0, '#f7efdb');
  noseGrad.addColorStop(1, '#0e7a4a');
  ctx.beginPath();
  ctx.moveTo(w / 2 - 190, h - 150);
  ctx.quadraticCurveTo(w / 2, h - 360, w / 2 + 190, h - 150);
  ctx.closePath();
  ctx.fillStyle = noseGrad;
  ctx.fill();
  // Prop arc
  ctx.strokeStyle = 'rgba(35,35,30,0.4)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(w / 2, h - 300, 250, 215, 0, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  // Pillars and glareshield
  ctx.fillStyle = '#20312a';
  poly(ctx, [[0, 0], [86, 0], [210, h - 150], [0, h - 150]], '#20312a');
  poly(ctx, [[w, 0], [w - 86, 0], [w - 210, h - 150], [w, h - 150]], '#20312a');
  ctx.fillRect(0, h - 168, w, 22);
  ctx.restore();
}
