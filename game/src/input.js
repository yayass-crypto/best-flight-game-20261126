// input.js — keyboard + mouse, with edge detection (pressed this frame)
// so menus and toggles react once per keypress, not once per frame.

import { CONTROLS } from './config.js';

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // consumed at end of each frame
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.anyGesture = false;
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.anyGesture = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouseDown = true;
      this.anyGesture = true;
      const r = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
    });
    window.addEventListener('mouseup', () => { this.mouseDown = false; });
  }

  down(code) { return this.keys.has(code); }
  wasPressed(code) { return this.pressed.has(code); }

  // Named actions, so game code reads intent, not key codes.
  get throttleUp() { return this.down(CONTROLS.throttleUp); }
  get throttleDown() { return this.down(CONTROLS.throttleDown); }
  get pitchUp() { return this.down(CONTROLS.pitchUp); }
  get pitchDown() { return this.down(CONTROLS.pitchDown); }
  get rollLeft() { return this.down(CONTROLS.rollLeft); }
  get rollRight() { return this.down(CONTROLS.rollRight); }
  get rudderLeft() { return this.down(CONTROLS.rudderLeft); }
  get rudderRight() { return this.down(CONTROLS.rudderRight); }
  get spray() { return this.down(CONTROLS.spray) || this.mouseDown; }
  get pause() { return this.wasPressed(CONTROLS.pause); }
  get restart() { return this.wasPressed(CONTROLS.restart); }
  get flaps() { return this.wasPressed(CONTROLS.flaps); }
  get camera() { return this.wasPressed(CONTROLS.camera); }
  get mute() { return this.wasPressed(CONTROLS.mute); }
  get confirm() { return this.wasPressed('Enter') || this.wasPressed('NumpadEnter'); }

  endFrame() { this.pressed.clear(); }
}
