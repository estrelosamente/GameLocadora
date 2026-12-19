/**
 * Procedural Web Audio engine:
 * - Tense, anxious muffled retro synth ambient loop (creates disorientation — you don't know where it's coming from!)
 * - Spatialized rental store audio radiating from the store door (neon hum + nostalgic muffled 90s chime)
 * - SFX for footsteps, gift pickup, power-ups, VHS PAUSE tape-stop, car autopilot, door open, confetti fanfare
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.ambientFilter = null;
    this.storePanner = null;
    this.storeGain = null;
    this.muted = false;
    this.initialized = false;
    this.ambientTimer = null;
    this.storeTimer = null;
    this.stepTimer = 0;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.65;
    this.masterGain.connect(this.ctx.destination);

    // Muffled ambient bus (low-pass filtered retro synth drone + eerie stereo echoes)
    this.ambientFilter = this.ctx.createBiquadFilter();
    this.ambientFilter.type = 'lowpass';
    this.ambientFilter.frequency.value = 460;
    this.ambientFilter.Q.value = 3.2;

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.24;

    this.ambientFilter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);

    this.startAmbientDrone();
    this.setupStoreSpatialAudio();

    this.initialized = true;
  }

  setMuted(flag) {
    this.muted = flag;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(flag ? 0 : 0.65, this.ctx.currentTime, 0.08);
    }
  }

  startAmbientDrone() {
    const ctx = this.ctx;
    // Two slightly detuned dark analog pads (creates anxious beating)
    const freqs = [55.0, 55.4, 82.41]; // A1 + detune + E2
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 2 ? 'triangle' : 'sawtooth';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = idx === 2 ? 0.1 : 0.14;
      osc.connect(g);
      g.connect(this.ambientFilter);
      osc.start();
    });

    // Slow eerie LFO sweeping the muffled lowpass cutoff
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 240;
    lfo.connect(lfoGain);
    lfoGain.connect(this.ambientFilter.frequency);
    lfo.start();

    // Subtle spatial/stereo random anxious synth plucks (sounds like they come from unknown alleys!)
    const scale = [220, 233.08, 261.63, 293.66, 311.13, 329.63, 196.0]; // tense A minor / Phrygian feel
    const playPhantomNote = () => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      const note = scale[Math.floor(Math.random() * scale.length)] * (Math.random() > 0.65 ? 2 : 1);
      osc.type = Math.random() > 0.5 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(note, t);
      osc.frequency.exponentialRampToValueAtTime(note * 0.985, t + 1.4);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);

      osc.connect(g);
      if (pan) {
        pan.pan.value = (Math.random() * 2 - 1) * 0.92;
        g.connect(pan);
        pan.connect(this.ambientFilter);
      } else {
        g.connect(this.ambientFilter);
      }
      osc.start(t);
      osc.stop(t + 1.9);
    };

    this.ambientTimer = setInterval(() => {
      if (Math.random() < 0.72) playPhantomNote();
    }, 1550);
  }

  setupStoreSpatialAudio() {
    const ctx = this.ctx;
    this.storePanner = ctx.createPanner();
    this.storePanner.panningModel = 'equalpower';
    this.storePanner.distanceModel = 'inverse';
    this.storePanner.refDistance = 5.5;
    this.storePanner.maxDistance = 42;
    this.storePanner.rolloffFactor = 1.6;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;

    this.storeGain = ctx.createGain();
    this.storeGain.gain.value = 0.5;

    // Subtle warm neon transformer hum radiating from the Locadora sign
    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 120;
    const humG = ctx.createGain();
    humG.gain.value = 0.04;
    hum.connect(humG);
    humG.connect(filter);
    hum.start();

    filter.connect(this.storeGain);
    this.storeGain.connect(this.storePanner);
    this.storePanner.connect(this.masterGain);

    // Nostalgic warm 90s chord chime coming from inside the rental store!
    const chords = [
      [261.63, 329.63, 392.0], // C
      [220.0, 261.63, 329.63], // Am
      [349.23, 440.0, 523.25], // F
      [392.0, 493.88, 587.33]  // G
    ];
    let step = 0;
    this.storeTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const notes = chords[step % chords.length];
      step++;
      notes.forEach((n, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = n;
        g.gain.setValueAtTime(0.0001, t + i * 0.06);
        g.gain.linearRampToValueAtTime(0.08, t + i * 0.06 + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
        osc.connect(g);
        g.connect(filter);
        osc.start(t + i * 0.06);
        osc.stop(t + 1.25);
      });
    }, 1250);
  }

  updateSpatialListener(px, pz, yaw, storeDoorX, storeDoorZ) {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    const listener = this.ctx.listener;

    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(px, t, 0.05);
      listener.positionY.setTargetAtTime(1.6, t, 0.05);
      listener.positionZ.setTargetAtTime(pz, t, 0.05);
      listener.forwardX.setTargetAtTime(fx, t, 0.05);
      listener.forwardY.setTargetAtTime(0, t, 0.05);
      listener.forwardZ.setTargetAtTime(fz, t, 0.05);
      listener.upX.setTargetAtTime(0, t, 0.05);
      listener.upY.setTargetAtTime(1, t, 0.05);
      listener.upZ.setTargetAtTime(0, t, 0.05);
    } else if (listener.setPosition) {
      listener.setPosition(px, 1.6, pz);
      listener.setOrientation(fx, 0, fz, 0, 1, 0);
    }

    if (this.storePanner) {
      if (this.storePanner.positionX) {
        this.storePanner.positionX.setTargetAtTime(storeDoorX, t, 0.1);
        this.storePanner.positionY.setTargetAtTime(2.0, t, 0.1);
        this.storePanner.positionZ.setTargetAtTime(storeDoorZ, t, 0.1);
      } else if (this.storePanner.setPosition) {
        this.storePanner.setPosition(storeDoorX, 2.0, storeDoorZ);
      }
    }
  }

  playFootstep(dt, speed, insideHouse) {
    if (!this.initialized || !this.ctx || speed < 0.6) {
      this.stepTimer = 0.12;
      return;
    }
    this.stepTimer -= dt;
    if (this.stepTimer > 0) return;
    this.stepTimer = Math.max(0.22, 0.5 - speed * 0.032);

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = insideHouse ? 135 : 88;
    osc.frequency.setValueAtTime(baseFreq + Math.random() * 20, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.065);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  playCollectGift() {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = n;
      g.gain.setValueAtTime(0.001, t + i * 0.055);
      g.gain.linearRampToValueAtTime(0.07, t + i * 0.055 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.055 + 0.18);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.2);
    });
  }

  playPowerUp(type) {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (type === 'PAUSE') {
      // VHS tape stop + buzz!
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.55);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.68);
      return;
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    if (type === 'CAR') {
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(280, t + 0.45);
    } else if (type === 'SPEED') {
      osc.frequency.setValueAtTime(300, t);
      osc.frequency.exponentialRampToValueAtTime(920, t + 0.35);
    } else {
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.exponentialRampToValueAtTime(660, t + 0.28);
    }
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.5);
  }

  playDoorWin() {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Shop bell ding + celebratory retro fanfare!
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((n, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = n;
      const start = t + i * 0.085;
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.14, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.7);
    });
  }
}
