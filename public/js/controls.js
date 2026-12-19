/**
 * Dual-mode controls:
 * 1. Mobile/Touch primary: Virtual analog joystick shaped as an OUTER BALL with a ROLLING MINI BALL inside.
 *    Dragging the inner mini ball farther from center accelerates the player (0% -> 100%) in 360°.
 *    Releasing springs it smoothly back to center!
 * 2. Camera look: Drag on the right side of the screen (touch or mouse drag).
 * 3. Optional PC support in parallel: WASD / Arrow keys + Mouse Pointer Lock (when clicking the canvas) + E/Space door + F/Q power-up.
 */
export class Controls {
  constructor({ joystickEl, knobEl, canvas, onUsePowerUp, onOpenDoor }) {
    this.joystickEl = joystickEl;
    this.knobEl = knobEl;
    this.canvas = canvas;
    this.onUsePowerUp = onUsePowerUp;
    this.onOpenDoor = onOpenDoor;

    this.keys = new Set();
    this.yaw = Math.PI; // looking +z out the residence front door
    this.pitch = 0;

    // Rolling ball joystick state
    this.joyActive = false;
    this.joyTouchId = null;
    this.joyVector = { x: 0, y: 0 }; // normalized -1..1 (length = throttle!)
    this.knobRollX = 0;
    this.knobRollY = 0;

    // Right-side drag camera look state
    this.lookTouchId = null;
    this.lookLastX = 0;
    this.lookLastY = 0;
    this.mouseDragging = false;

    this.bindEvents();
  }

  bindEvents() {
    // --- Rolling Ball Joystick (Pointer + Touch friendly) ---
    const startJoy = (clientX, clientY) => {
      this.joyActive = true;
      this.updateJoystick(clientX, clientY);
    };

    const moveJoy = (clientX, clientY) => {
      if (!this.joyActive) return;
      this.updateJoystick(clientX, clientY);
    };

    const endJoy = () => {
      this.joyActive = false;
      this.joyTouchId = null;
      this.joyVector.x = 0;
      this.joyVector.y = 0;
      this.knobEl.classList.remove('dragging');
      this.knobEl.style.transform = `translate(0px, 0px) rotate(0deg)`;
      this.knobEl.style.setProperty('--roll-x', '50%');
      this.knobEl.style.setProperty('--roll-y', '50%');
    };

    this.joystickEl.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.joyTouchId !== null) return;
      const t = e.changedTouches[0];
      this.joyTouchId = t.identifier;
      startJoy(t.clientX, t.clientY);
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joyTouchId) {
          e.preventDefault();
          moveJoy(t.clientX, t.clientY);
        } else if (t.identifier === this.lookTouchId) {
          e.preventDefault();
          const dx = t.clientX - this.lookLastX;
          const dy = t.clientY - this.lookLastY;
          this.lookLastX = t.clientX;
          this.lookLastY = t.clientY;
          this.applyLookDelta(dx, dy, 0.0052);
        }
      }
    }, { passive: false });

    const onTouchEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joyTouchId) endJoy();
        if (t.identifier === this.lookTouchId) this.lookTouchId = null;
      }
    };
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);

    // Mouse support on the rolling ball joystick too (for desktop users testing the ball!)
    this.joystickEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      startJoy(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => {
      if (this.joyActive && this.joyTouchId === null) {
        moveJoy(e.clientX, e.clientY);
      } else if (document.pointerLockElement === this.canvas) {
        this.applyLookDelta(e.movementX, e.movementY, 0.0028);
      } else if (this.mouseDragging) {
        const dx = e.clientX - this.lookLastX;
        const dy = e.clientY - this.lookLastY;
        this.lookLastX = e.clientX;
        this.lookLastY = e.clientY;
        this.applyLookDelta(dx, dy, 0.0044);
      }
    });
    window.addEventListener('mouseup', () => {
      if (this.joyActive && this.joyTouchId === null) endJoy();
      this.mouseDragging = false;
    });

    // --- Right-side screen camera drag (touch) ---
    this.canvas.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (this.lookTouchId === null && t.clientX >= window.innerWidth * 0.35) {
          this.lookTouchId = t.identifier;
          this.lookLastX = t.clientX;
          this.lookLastY = t.clientY;
        }
      }
    }, { passive: true });

    // --- Desktop mouse drag fallback OR pointer lock on double-click ---
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.mouseDragging = true;
        this.lookLastX = e.clientX;
        this.lookLastY = e.clientY;
      }
    });
    this.canvas.addEventListener('dblclick', () => {
      if (this.canvas.requestPointerLock) {
        try { this.canvas.requestPointerLock(); } catch {}
      }
    });

    // --- PC Keyboard (WASD / Arrows / Actions) ---
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;
      this.keys.add(code);
      if (code === 'KeyE' || code === 'Space') {
        this.onOpenDoor && this.onOpenDoor();
      }
      if (code === 'KeyF' || code === 'KeyQ' || code === 'ShiftLeft') {
        this.onUsePowerUp && this.onUsePowerUp();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  updateJoystick(clientX, clientY) {
    const rect = this.joystickEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = rect.width * 0.36;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    const normX = dx / maxRadius; // -1..1
    const normY = dy / maxRadius; // -1..1
    this.joyVector.x = normX;
    this.joyVector.y = normY;

    // Visual rolling mini-ball effect: position + shifting specular highlight + slight roll rotation!
    this.knobEl.classList.add('dragging');
    const rollAngle = Math.atan2(dy, dx) * (180 / Math.PI) * 0.25 + dist * 1.4;
    const specX = 35 + normX * 30;
    const specY = 30 + normY * 30;
    this.knobEl.style.transform = `translate(${dx}px, ${dy}px) rotate(${rollAngle}deg)`;
    this.knobEl.style.setProperty('--roll-x', `${specX}%`);
    this.knobEl.style.setProperty('--roll-y', `${specY}%`);
  }

  applyLookDelta(dx, dy, sens) {
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    const maxPitch = Math.PI * 0.38;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
  }

  /**
   * Returns movement & camera rotation driven directly by the rolling-ball cursor!
   *   throttle: -1..1 (+1 forward, -1 backward — proportional to vertical distance from center)
   *   turn:     -1..1 (+1 rotate right, -1 rotate left — proportional to horizontal distance!)
   *   strafe:   -1..1 (used only by PC keyboard A/D strafing)
   *   magnitude: 0..1
   */
  getMoveInput() {
    let kbFwd = 0;
    let kbStrafe = 0;
    let kbTurn = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbFwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbFwd -= 1;
    if (this.keys.has('ArrowLeft')) kbTurn -= 1;
    if (this.keys.has('ArrowRight')) kbTurn += 1;

    // A/D rotate camera when NOT pointer-locked, or strafe when pointer-locked with mouse!
    if (document.pointerLockElement === this.canvas) {
      if (this.keys.has('KeyA')) kbStrafe -= 1;
      if (this.keys.has('KeyD')) kbStrafe += 1;
    } else {
      if (this.keys.has('KeyA')) kbTurn -= 1;
      if (this.keys.has('KeyD')) kbTurn += 1;
    }

    if (kbFwd !== 0 || kbStrafe !== 0 || kbTurn !== 0) {
      return {
        throttle: kbFwd,
        strafe: kbStrafe,
        turn: Math.max(-1, Math.min(1, kbTurn)),
        magnitude: Math.min(1, Math.hypot(kbFwd, kbStrafe))
      };
    }

    const mag = Math.min(1, Math.hypot(this.joyVector.x, this.joyVector.y));
    if (mag < 0.08) {
      return { throttle: 0, strafe: 0, turn: 0, magnitude: 0 };
    }

    // Small deadzone for pure forward/back or pure rotation accuracy
    const dead = 0.08;
    const rawTurn = Math.abs(this.joyVector.x) < dead ? 0 : this.joyVector.x;
    const rawThrottle = Math.abs(this.joyVector.y) < dead ? 0 : -this.joyVector.y;

    return {
      throttle: rawThrottle,
      strafe: 0,
      turn: rawTurn,
      magnitude: Math.abs(rawThrottle)
    };
  }
}
