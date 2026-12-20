// input-controls.js — keyboard and mouse, the pilot's hands.
// One job: turn keys and mouse position into flight axes and one-shot
// commands. W/S throttle, arrows or mouse pitch, A/D bank, Q/E rudder,
// F flaps, G gear, B brake, X drop, C camera, P pause, R restart,
// M mute, 1-4 pick a mission, Enter start, Esc menu.

export class InputControls {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseX = 0; // -1..1 from centre
    this.mouseY = 0;
    this.mouseActive = false;
    this.mouseDown = false;
    canvas.addEventListener('keydown', () => {});
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(code);
      this.keys.add(code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouseActive = true;
    });
    canvas.addEventListener('mousedown', () => {
      this.mouseDown = true;
      this.pressed.add('MouseDown');
    });
    window.addEventListener('mouseup', () => {
      this.mouseDown = false;
    });
    canvas.addEventListener('mouseleave', () => {
      this.mouseActive = false;
    });
  }

  down(code) {
    return this.keys.has(code);
  }

  // One-shot command check; consumes the press.
  take(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  clearPressed() {
    this.pressed.clear();
  }

  // Flight axes for this frame. Keyboard wins; the mouse steers when
  // it is away from the centre dead zone.
  axes() {
    let pitchAxis = 0;
    let bankAxis = 0;
    let rudderAxis = 0;
    let throttleDelta = 0;
    if (this.down('ArrowUp')) pitchAxis -= 1; // stick forward, nose down
    if (this.down('ArrowDown')) pitchAxis += 1; // pull back, nose up
    if (this.down('KeyA') || this.down('ArrowLeft')) bankAxis -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) bankAxis += 1;
    if (this.down('KeyQ')) rudderAxis -= 1;
    if (this.down('KeyE')) rudderAxis += 1;
    if (this.down('KeyW') || this.down('ShiftLeft') || this.down('ShiftRight')) {
      throttleDelta += 1;
    }
    if (this.down('KeyS') || this.down('ControlLeft')) throttleDelta -= 1;

    if (this.mouseActive && pitchAxis === 0 && Math.abs(this.mouseY) > 0.16) {
      pitchAxis = -this.mouseY * 0.85; // mouse up = climb
    }
    if (this.mouseActive && bankAxis === 0 && Math.abs(this.mouseX) > 0.14) {
      bankAxis = this.mouseX * 0.9;
    }
    return {
      pitchAxis: clamp(pitchAxis),
      bankAxis: clamp(bankAxis),
      rudderAxis: clamp(rudderAxis),
      throttleDelta: clamp(throttleDelta),
      brake: this.down('KeyB') || this.down('Space'),
    };
  }
}

function clamp(v) {
  return Math.max(-1, Math.min(1, v));
}

export const CONTROL_LINES = [
  ['W / S', 'Throttle up / down'],
  ['↑ ↓ or Mouse', 'Pitch (stick: pull to climb)'],
  ['A / D or Mouse', 'Bank to turn'],
  ['Q / E', 'Rudder trim'],
  ['F', 'Flaps (3 stages)'],
  ['G', 'Landing gear'],
  ['B / Space', 'Brake / airbrake'],
  ['X', 'Drop seed crate'],
  ['C', 'Chase / cockpit camera'],
  ['P', 'Pause'],
  ['R', 'Restart sortie'],
  ['M', 'Mute'],
  ['1–4 + Enter', 'Choose mission on title'],
  ['Esc', 'Back to title'],
];
