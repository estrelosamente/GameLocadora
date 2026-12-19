import { MATCH_CONFIG } from './constants.js';
import { AudioEngine } from './audio.js';
import { WorldScene } from './world.js';
import { Controls } from './controls.js';
import { UIManager } from './ui.js';

const socket = io();
const canvas = document.getElementById('game-canvas');
const lobbyOverlay = document.getElementById('lobby-overlay');
const nameInput = document.getElementById('player-name-input');
const playBtn = document.getElementById('play-btn');
const playBotsBtn = document.getElementById('play-bots-btn');
const addBotsHudBtn = document.getElementById('add-bots-btn');
const muteBtn = document.getElementById('mute-btn');

const audio = new AudioEngine();
const world = new WorldScene(canvas);

// Local client state
const state = {
  joined: false,
  playerId: null,
  maze: null,
  x: 7.5,
  z: -7.5,
  inventory: null,
  activeBuff: null,
  frozen: false,
  pauseState: { active: false, byId: null, byName: null, endsAt: 0 },
  doorOpen: false,
  phase: 'playing',
  winners: [],
  movies: [],
  turnWinnerId: null,
  turnPlace: null,
  autoFinal: false,
  graceEndsAt: 0,
  nextRoundEndsAt: 0,
  guidePath: [],
  carPath: [],
  bobTime: 0,
  lastSendAt: 0,
  lastPathReqAt: 0,
  lastFrameAt: performance.now()
};

const ui = new UIManager({
  onUsePowerUp: () => {
    if (!state.joined || state.phase !== 'playing') return;
    if (!state.inventory || state.frozen) return;
    socket.emit('player:use_powerup');
  },
  onOpenDoor: () => {
    if (!state.joined || state.phase !== 'playing' || !state.maze) return;
    if (state.frozen) return;
    const d = Math.hypot(state.x - state.maze.storeRoom.doorX, state.z - state.maze.storeRoom.doorZ);
    if (d <= MATCH_CONFIG.DOOR_INTERACT_RADIUS) {
      socket.emit('player:open_door');
    }
  },
  onPickMovie: (movieId) => {
    socket.emit('draft:pick', { movieId });
  }
});

const controls = new Controls({
  joystickEl: document.getElementById('rolling-joystick'),
  knobEl: document.getElementById('rolling-knob'),
  canvas,
  onUsePowerUp: () => ui.onUsePowerUp(),
  onOpenDoor: () => ui.onOpenDoor()
});

// Lobby start handlers
function enterGame(withBots = false) {
  audio.init();
  const chosenName = (nameInput.value || '').trim() || `Fita_${Math.floor(10 + Math.random() * 89)}`;
  localStorage.setItem('locadora_player_name', chosenName);
  socket.emit('player:join', { name: chosenName, withBots });
  lobbyOverlay.classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
}

const savedName = localStorage.getItem('locadora_player_name');
if (savedName) nameInput.value = savedName;

playBtn.addEventListener('click', () => enterGame(false));
playBotsBtn.addEventListener('click', () => enterGame(true));
addBotsHudBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  socket.emit('player:add_bots');
});
muteBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.init();
  const next = !audio.muted;
  audio.setMuted(next);
  muteBtn.textContent = next ? '🔇' : '🔊';
});

// Client-side collision matching server's maze.js for crisp prediction
function isWalkableLocal(maze, x, z, radius = MATCH_CONFIG.PLAYER_RADIUS) {
  const sr = maze.spawnRoom;
  const cs = maze.cellSize;
  const halfW = sr.width / 2 - radius;
  const minHouseZ = sr.centerZ - sr.depth / 2 + radius;
  const maxHouseZ = 0.05;

  if (z < 0) {
    return (x >= sr.centerX - halfW && x <= sr.centerX + halfW && z >= minHouseZ && z <= maxHouseZ);
  }

  const checks = [
    [x - radius, z - radius],
    [x + radius, z - radius],
    [x - radius, z + radius],
    [x + radius, z + radius]
  ];
  for (const [cx, cz] of checks) {
    if (cz < 0) {
      if (cx >= 1 * cs + radius * 0.4 && cx <= 2 * cs - radius * 0.4 && cz >= minHouseZ) continue;
      return false;
    }
    const gx = Math.floor(cx / cs);
    const gz = Math.floor(cz / cs);
    if (gx < 0 || gx >= maze.cols || gz < 0 || gz >= maze.rows) return false;
    const cell = maze.grid[gz][gx];
    if (cell !== 0 && cell !== 4) return false;
  }
  return true;
}

// --- Socket.io event wiring ---
function applyRound(data) {
  state.phase = data.phase;
  state.maze = data.maze;
  state.doorOpen = !!data.doorOpen;
  state.pauseState = data.pauseState || { active: false };
  state.winners = data.winners || [];
  state.movies = data.movies || [];
  state.turnWinnerId = null;
  state.autoFinal = false;
  state.graceEndsAt = 0;
  state.nextRoundEndsAt = 0;
  state.guidePath = [];
  state.carPath = [];
  state.inventory = null;
  state.activeBuff = null;
  state.frozen = false;

  world.buildMaze(data.maze, data.gifts || []);
  world.setDoorOpen(state.doorOpen);
  world.clearGuideArrows();

  const me = (data.players || []).find(p => p.id === state.playerId);
  if (me) {
    state.x = me.x;
    state.z = me.z;
    controls.yaw = me.yaw ?? Math.PI;
    controls.pitch = 0;
  }

  ui.setRound(data.round);
  ui.updateStock(data.stock || {});
  ui.updateInventory(null);
  ui.updateActiveBuff(null);
  ui.hideDraftModal();
  ui.setPlayerCount((data.players || []).length);
}

socket.on('joined', (data) => {
  state.joined = true;
  state.playerId = data.playerId;
  applyRound(data);
  ui.pushAlert({ kind: 'info', text: 'Saia da casa e encontre a LOCADORA REBOBINA!' });
});

socket.on('round:start', (data) => {
  if (!state.joined) return;
  applyRound(data);
  ui.pushAlert({ kind: 'info', text: `Nova rodada ${data.round}! Labirinto e 23 presentes embaralhados!` });
});

socket.on('state:update', (snap) => {
  if (!state.joined) return;
  state.phase = snap.phase;
  state.pauseState = snap.pauseState || { active: false };
  state.doorOpen = !!snap.doorOpen;
  state.graceEndsAt = snap.graceEndsAt || 0;

  world.setDoorOpen(state.doorOpen);
  world.syncPlayers(snap.players || [], state.playerId);

  ui.updateStock(snap.stock || {});
  ui.setPlayerCount((snap.players || []).length);

  const me = (snap.players || []).find(p => p.id === state.playerId);
  if (me) {
    state.inventory = me.inventory;
    state.activeBuff = me.activeBuff;
    state.frozen = !!me.frozen;

    // Gentle server reconciliation only when diverged noticeably (e.g., frozen rejection)
    const err = Math.hypot(me.x - state.x, me.z - state.z);
    if (err > 1.8 || state.frozen) {
      state.x = me.x;
      state.z = me.z;
    }

    ui.updateInventory(state.inventory);
    if (!state.activeBuff) {
      world.clearGuideArrows();
      state.guidePath = [];
      state.carPath = [];
    }
  }
});

socket.on('gift:collected', (data) => {
  world.removeGift(data.giftId);
  ui.updateStock(data.stock || {});
  if (data.playerId === state.playerId) {
    audio.playCollectGift();
  }
});

socket.on('alert:global', (alert) => {
  ui.pushAlert(alert);
  if (alert.kind === 'activate' && alert.powerUpType) {
    audio.playPowerUp(alert.powerUpType);
  }
});

socket.on('powerup:path', (data) => {
  // Personal BFS path sent ONLY to the activator (Setas Indicativas stays secret!)
  if (data.type === 'ARROWS') {
    state.guidePath = data.path || [];
    world.setGuideArrows(state.guidePath);
  } else if (data.type === 'CAR') {
    state.carPath = data.path || [];
  }
});

socket.on('pause:started', (data) => {
  state.pauseState = { active: true, ...data };
  audio.playPowerUp('PAUSE');
});

socket.on('pause:ended', () => {
  state.pauseState = { active: false, byId: null, byName: null, endsAt: 0 };
});

socket.on('store:door_opened', (data) => {
  state.doorOpen = true;
  state.winners = data.winners || [];
  world.setDoorOpen(true);

  if (data.winner && data.winner.id === state.playerId) {
    audio.playDoorWin();
    ui.triggerConfetti();
  } else {
    // Small celebratory pop even when another player finishes
    ui.triggerConfetti();
  }
});

socket.on('race:grace', (data) => {
  state.graceEndsAt = data.endsAt;
});

socket.on('draft:start', (data) => {
  state.phase = 'drafting';
  state.winners = data.winners || [];
  state.movies = data.movies || [];
  ui.showDraftModal({
    winners: state.winners,
    movies: state.movies,
    myId: state.playerId,
    turnWinnerId: null
  });
});

socket.on('draft:turn', (data) => {
  state.turnWinnerId = data.winnerId;
  state.turnPlace = data.place;
  state.autoFinal = !!data.autoFinal;
  ui.showDraftModal({
    winners: state.winners,
    movies: state.movies,
    myId: state.playerId,
    turnWinnerId: data.winnerId,
    turnPlace: data.place,
    autoFinal: state.autoFinal
  });
});

socket.on('draft:picked', (data) => {
  state.winners = data.winners || [];
  state.movies = data.movies || [];
  ui.pushAlert({
    kind: 'finish',
    text: `📼 ${data.winnerName} (${data.place}º) garantiu "${data.movieTitle}"!`
  });
  ui.showDraftModal({
    winners: state.winners,
    movies: state.movies,
    myId: state.playerId,
    turnWinnerId: null
  });
});

socket.on('round:ending', (data) => {
  state.phase = 'countdown';
  state.winners = data.winners || [];
  state.movies = data.movies || [];
  state.nextRoundEndsAt = data.nextRoundEndsAt || (Date.now() + 6000);
  ui.showDraftModal({
    winners: state.winners,
    movies: state.movies,
    myId: state.playerId,
    turnWinnerId: null,
    nextRoundText: `Nova partida em ${data.seconds || 6}s...`
  });
});

// --- Main Render & Physics Loop ---
function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - state.lastFrameAt) / 1000));
  state.lastFrameAt = nowMs;
  const nowWall = Date.now();

  let moveSpeed = 0;

  if (state.joined && state.maze && state.phase === 'playing') {
    const hasSpeed = state.activeBuff && state.activeBuff.type === 'SPEED' && nowWall < state.activeBuff.endsAt;
    const hasCar = state.activeBuff && state.activeBuff.type === 'CAR' && nowWall < state.activeBuff.endsAt;
    const hasArrows = state.activeBuff && state.activeBuff.type === 'ARROWS' && nowWall < state.activeBuff.endsAt;

    // Periodically refresh shortest-path while ARROWS or CAR is active
    if ((hasArrows || hasCar) && nowWall - state.lastPathReqAt > 650) {
      state.lastPathReqAt = nowWall;
      socket.emit('player:request_path');
    }

    if (!state.frozen) {
      if (hasCar && state.carPath.length > 0) {
        // Carona Automática: smoothly drive along BFS shortest path hands-free!
        const target = state.carPath[0];
        const dx = target.x - state.x;
        const dz = target.z - state.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.85) {
          state.carPath.shift();
        } else {
          const step = MATCH_CONFIG.CAR_SPEED * dt;
          const nx = state.x + (dx / d) * step;
          const nz = state.z + (dz / d) * step;
          if (isWalkableLocal(state.maze, nx, nz)) {
            state.x = nx;
            state.z = nz;
          }
          // Smoothly rotate camera toward travel direction
          const targetYaw = Math.atan2(-dx, -dz);
          let diff = targetYaw - controls.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          controls.yaw += diff * Math.min(1, dt * 7);
          moveSpeed = MATCH_CONFIG.CAR_SPEED;
        }
      } else {
        // Rolling-ball cursor controls BOTH camera rotation (left/right) AND acceleration (up/down)!
        const input = controls.getMoveInput();

        // Smooth camera yaw rotation directly from the cursor itself
        if (input.turn !== 0) {
          const turnSpeed = 2.65; // rad/s at full ball deflection
          controls.yaw -= input.turn * turnSpeed * dt;
        }

        if (input.magnitude > 0 || input.strafe !== 0) {
          const maxSpd = hasSpeed
            ? MATCH_CONFIG.BASE_SPEED * MATCH_CONFIG.SPEED_MULTIPLIER
            : MATCH_CONFIG.BASE_SPEED;
          const fx = -Math.sin(controls.yaw);
          const fz = -Math.cos(controls.yaw);
          const rx = Math.cos(controls.yaw);
          const rz = -Math.sin(controls.yaw);

          let vx = fx * input.throttle + rx * input.strafe;
          let vz = fz * input.throttle + rz * input.strafe;
          const vl = Math.hypot(vx, vz);
          if (vl > 0.001) {
            const spd = maxSpd * Math.min(1, vl);
            vx = (vx / vl) * spd;
            vz = (vz / vl) * spd;

            const nx = state.x + vx * dt;
            const nz = state.z + vz * dt;
            if (isWalkableLocal(state.maze, nx, nz)) {
              state.x = nx;
              state.z = nz;
            } else if (isWalkableLocal(state.maze, nx, state.z)) {
              state.x = nx;
            } else if (isWalkableLocal(state.maze, state.x, nz)) {
              state.z = nz;
            }
            moveSpeed = spd;
          }
        }
      }
    }

    // Head bob & footsteps
    if (moveSpeed > 0.4) {
      state.bobTime += dt * (moveSpeed * 1.65);
    }
    audio.playFootstep(dt, moveSpeed, state.z < 0);

    // Update spatial audio listener relative to the rental store!
    audio.updateSpatialListener(
      state.x,
      state.z,
      controls.yaw,
      state.maze.storeRoom.doorX,
      state.maze.storeRoom.doorZ
    );

    // Send position update to authoritative server (~20Hz)
    if (nowWall - state.lastSendAt > 48) {
      state.lastSendAt = nowWall;
      socket.emit('player:move', {
        x: state.x,
        z: state.z,
        yaw: controls.yaw
      });
    }

    // Door interact prompt
    const doorDist = Math.hypot(state.x - state.maze.storeRoom.doorX, state.z - state.maze.storeRoom.doorZ);
    ui.updateDoorPrompt(doorDist <= MATCH_CONFIG.DOOR_INTERACT_RADIUS && !state.frozen, state.doorOpen);
    ui.updateActiveBuff(state.activeBuff, nowWall);
    ui.updatePauseOverlay(state.frozen, state.pauseState.byName, state.pauseState.endsAt);
    ui.updateGraceBanner(state.graceEndsAt);
  }

  // Update next-round countdown text live
  if (state.phase === 'countdown' && state.nextRoundEndsAt > 0) {
    const rem = Math.max(0, Math.ceil((state.nextRoundEndsAt - nowWall) / 1000));
    const el = document.getElementById('next-round-banner');
    if (el && !el.classList.contains('hidden')) {
      el.textContent = `Nova partida com labirinto inédito em ${rem}s...`;
    }
  }

  const bobY = (moveSpeed > 0.4 && !state.frozen) ? Math.sin(state.bobTime) * 0.055 : 0;
  const boostFov = state.activeBuff && (state.activeBuff.type === 'SPEED' || state.activeBuff.type === 'CAR') && nowWall < state.activeBuff.endsAt;

  world.update(
    dt,
    nowMs / 1000,
    { x: state.x, y: MATCH_CONFIG.EYE_HEIGHT + bobY, z: state.z },
    controls.yaw,
    controls.pitch,
    boostFov
  );
}

requestAnimationFrame(loop);
