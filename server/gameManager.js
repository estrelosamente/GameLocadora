const {
  POWER_UP_TYPES,
  POWER_UP_ORDER,
  MOVIE_POOL,
  PLAYER_COLORS,
  BOT_NAMES,
  MATCH_CONFIG
} = require('./constants');
const { generateMaze, getShortestPath, isWalkableWorld } = require('./maze');

class GameManager {
  constructor(io) {
    this.io = io;
    this.round = 1;
    this.phase = 'playing'; // 'playing' | 'drafting' | 'countdown'
    this.players = new Map(); // id -> player
    this.maze = null;
    this.stock = {};
    this.winners = []; // [{ id, name, color, place, timeMs, movieId, isBot }]
    this.movies = [];
    this.roundStartedAt = Date.now();
    this.doorOpen = false;
    this.pauseState = {
      active: false,
      byId: null,
      byName: null,
      endsAt: 0
    };
    this.graceTimer = null;
    this.graceEndsAt = 0;
    this.draftTurnIndex = 0;
    this.draftTurnEndsAt = 0;
    this.draftTimer = null;
    this.nextRoundTimer = null;
    this.nextRoundEndsAt = 0;
    this.botCounter = 0;

    this.initRound(false);

    // Authoritative tick loop (20Hz) for timers, bots, pause expiry, & state sync
    this.tickInterval = setInterval(() => this.tick(), 50);
  }

  initRound(incrementRound = true) {
    if (incrementRound) this.round++;
    this.clearTimers();

    const seed = Math.floor(Math.random() * 1e9);
    this.maze = generateMaze(seed);
    this.stock = {};
    for (const key of POWER_UP_ORDER) {
      this.stock[key] = POWER_UP_TYPES[key].total;
    }

    this.winners = [];
    this.doorOpen = false;
    this.phase = 'playing';
    this.roundStartedAt = Date.now();
    this.graceEndsAt = 0;
    this.draftTurnIndex = 0;
    this.draftTurnEndsAt = 0;
    this.nextRoundEndsAt = 0;
    this.pauseState = { active: false, byId: null, byName: null, endsAt: 0 };

    // Pick 3 random parody movies from the pool
    const shuffled = [...MOVIE_POOL].sort(() => Math.random() - 0.5);
    this.movies = shuffled.slice(0, 3).map(m => ({ ...m, pickedBy: null, pickedByName: null }));

    // Reposition all connected players & bots inside the spawn residence
    let idx = 0;
    for (const p of this.players.values()) {
      const sp = this.maze.spawnRoom.spawnPositions[idx % this.maze.spawnRoom.spawnPositions.length];
      idx++;
      p.x = sp.x;
      p.z = sp.z;
      p.yaw = sp.yaw; // Math.PI => faces +z out the residence front door into the maze
      p.pitch = 0;
      p.inventory = null;
      p.activeBuff = null; // { type, endsAt }
      p.finished = false;
      p.finishPlace = null;
      p.carTargetIndex = 0;
      p.botPath = [];
      p.botPathTimer = 0;
      p.botThinkTimer = 0.2;
      p.botVisited = {};
      p.botPrevKey = null;
      p.botTarget = null;
      p.botLookTimer = 0;
      p.botLookDir = Math.random() < 0.5 ? 1 : -1;
      p.botStartDelay = p.isBot ? (0.15 + (idx % 4) * 0.45) : 0;
      p.lastMoveAt = Date.now();
    }

    this.io.emit('round:start', this.getRoundPayload());
  }

  clearTimers() {
    if (this.graceTimer) { clearTimeout(this.graceTimer); this.graceTimer = null; }
    if (this.draftTimer) { clearTimeout(this.draftTimer); this.draftTimer = null; }
    if (this.nextRoundTimer) { clearTimeout(this.nextRoundTimer); this.nextRoundTimer = null; }
  }

  getRoundPayload() {
    return {
      round: this.round,
      phase: this.phase,
      maze: {
        seed: this.maze.seed,
        cellSize: this.maze.cellSize,
        cols: this.maze.cols,
        rows: this.maze.rows,
        grid: this.maze.grid,
        wallStyles: this.maze.wallStyles,
        lamps: this.maze.lamps,
        spawnRoom: this.maze.spawnRoom,
        storeRoom: this.maze.storeRoom
      },
      gifts: this.maze.gifts.map(g => ({
        id: g.id,
        type: g.type,
        x: g.x,
        z: g.z,
        collected: g.collected
      })),
      stock: { ...this.stock },
      doorOpen: this.doorOpen,
      pauseState: { ...this.pauseState },
      winners: this.winners,
      movies: this.movies,
      players: this.getSerializedPlayers()
    };
  }

  getSerializedPlayers() {
    const now = Date.now();
    return Array.from(this.players.values()).map(p => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: !!p.isBot,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      finished: p.finished,
      finishPlace: p.finishPlace,
      hasInventory: !!p.inventory,
      inventory: p.inventory,
      activeBuff: (p.activeBuff && p.activeBuff.endsAt > now)
        ? { type: p.activeBuff.type, endsAt: p.activeBuff.endsAt }
        : null,
      frozen: this.isPlayerFrozen(p.id, now)
    }));
  }

  isPlayerFrozen(playerId, now = Date.now()) {
    if (!this.pauseState.active) return false;
    if (now >= this.pauseState.endsAt) return false;
    return this.pauseState.byId !== playerId;
  }

  addPlayer(socketId, rawName) {
    const safeName = String(rawName || '').trim().slice(0, 16) || `Player_${socketId.slice(0, 4)}`;
    const color = PLAYER_COLORS[this.players.size % PLAYER_COLORS.length];
    const sp = this.maze.spawnRoom.spawnPositions[this.players.size % this.maze.spawnRoom.spawnPositions.length];

    const player = {
      id: socketId,
      name: safeName,
      color,
      isBot: false,
      x: sp.x,
      z: sp.z,
      yaw: sp.yaw,
      pitch: 0,
      inventory: null,
      activeBuff: null,
      finished: false,
      finishPlace: null,
      lastMoveAt: Date.now()
    };

    this.players.set(socketId, player);

    this.io.emit('alert:global', {
      id: `sys_${Date.now()}_${Math.random()}`,
      kind: 'join',
      text: `${safeName} entrou na residência!`,
      timestamp: Date.now()
    });

    return player;
  }

  addPracticeBots(count = 2) {
    const added = [];
    for (let i = 0; i < count; i++) {
      const existingBots = Array.from(this.players.values()).filter(p => p.isBot).length;
      if (existingBots >= 4) break;
      const botId = `bot_${++this.botCounter}`;
      const name = BOT_NAMES[(this.botCounter - 1) % BOT_NAMES.length];
      const color = PLAYER_COLORS[this.players.size % PLAYER_COLORS.length];
      const sp = this.maze.spawnRoom.spawnPositions[this.players.size % this.maze.spawnRoom.spawnPositions.length];
      const bot = {
        id: botId,
        name,
        color,
        isBot: true,
        x: sp.x,
        z: sp.z,
        yaw: sp.yaw,
        pitch: 0,
        inventory: null,
        activeBuff: null,
        finished: false,
        finishPlace: null,
        botPath: [],
        botPathTimer: 0,
        botUseDelay: 0,
        botVisited: {},
        botPrevKey: null,
        botTarget: null,
        botLookTimer: 0,
        botLookDir: Math.random() < 0.5 ? 1 : -1,
        botStartDelay: 0.2 + i * 0.55 + Math.random() * 0.3,
        lastMoveAt: Date.now()
      };
      this.players.set(botId, bot);
      added.push(bot);
      this.io.emit('alert:global', {
        id: `bot_${Date.now()}_${Math.random()}`,
        kind: 'join',
        text: `${name} (bot) entrou na corrida!`,
        timestamp: Date.now()
      });
    }
    return added;
  }

  removePlayer(socketId) {
    const p = this.players.get(socketId);
    if (!p) return;
    this.players.delete(socketId);

    this.io.emit('alert:global', {
      id: `leave_${Date.now()}_${Math.random()}`,
      kind: 'leave',
      text: `${p.name} saiu da partida.`,
      timestamp: Date.now()
    });

    // If all human players left, remove bots too so server stays clean
    const hasHumans = Array.from(this.players.values()).some(pl => !pl.isBot);
    if (!hasHumans) {
      for (const [id, pl] of this.players.entries()) {
        if (pl.isBot) this.players.delete(id);
      }
    }
  }

  handleMove(socketId, payload) {
    if (this.phase !== 'playing') return;
    const p = this.players.get(socketId);
    if (!p || p.finished) return;

    const now = Date.now();
    // Always allow camera yaw updates so frozen players can still look around nervously
    if (typeof payload.yaw === 'number' && Number.isFinite(payload.yaw)) {
      p.yaw = payload.yaw;
    }

    // Authoritative Pause Geral check! Reject position changes for frozen players.
    if (this.isPlayerFrozen(p.id, now)) {
      return;
    }

    // Clear expired buffs
    if (p.activeBuff && now >= p.activeBuff.endsAt) {
      p.activeBuff = null;
    }

    const reqX = Number(payload.x);
    const reqZ = Number(payload.z);
    if (!Number.isFinite(reqX) || !Number.isFinite(reqZ)) return;

    // Anti-teleport / speed sanity cap based on elapsed time + active buff
    const dt = Math.min(0.25, Math.max(0.016, (now - p.lastMoveAt) / 1000));
    const hasSpeed = p.activeBuff && p.activeBuff.type === 'SPEED' && now < p.activeBuff.endsAt;
    const hasCar = p.activeBuff && p.activeBuff.type === 'CAR' && now < p.activeBuff.endsAt;
    const maxSpeed = hasCar
      ? MATCH_CONFIG.CAR_SPEED * 1.35
      : (hasSpeed ? MATCH_CONFIG.BASE_SPEED * MATCH_CONFIG.SPEED_MULTIPLIER * 1.35 : MATCH_CONFIG.BASE_SPEED * 1.45);
    const maxDist = Math.max(1.1, maxSpeed * dt);

    const dx = reqX - p.x;
    const dz = reqZ - p.z;
    const dist = Math.hypot(dx, dz);

    let nextX = reqX;
    let nextZ = reqZ;
    if (dist > maxDist) {
      nextX = p.x + (dx / dist) * maxDist;
      nextZ = p.z + (dz / dist) * maxDist;
    }

    // Authoritative collision check with axis sliding
    const r = MATCH_CONFIG.PLAYER_RADIUS;
    if (isWalkableWorld(this.maze, nextX, nextZ, r)) {
      p.x = nextX;
      p.z = nextZ;
    } else if (isWalkableWorld(this.maze, nextX, p.z, r)) {
      p.x = nextX;
    } else if (isWalkableWorld(this.maze, p.x, nextZ, r)) {
      p.z = nextZ;
    }
    p.lastMoveAt = now;

    // Authoritative gift pickup check
    this.checkGiftPickup(p);
  }

  checkGiftPickup(player) {
    if (player.inventory) return; // One bonus slot at a time so finite stock isn't wasted!
    for (const gift of this.maze.gifts) {
      if (gift.collected) continue;
      const d = Math.hypot(player.x - gift.x, player.z - gift.z);
      if (d <= MATCH_CONFIG.GIFT_PICKUP_RADIUS) {
        gift.collected = true;
        gift.collectedBy = player.id;
        player.inventory = gift.type;
        this.stock[gift.type] = Math.max(0, (this.stock[gift.type] || 0) - 1);

        const def = POWER_UP_TYPES[gift.type];
        const remaining = this.stock[gift.type];

        this.io.emit('gift:collected', {
          giftId: gift.id,
          type: gift.type,
          playerId: player.id,
          playerName: player.name,
          stock: { ...this.stock }
        });

        // Required transparent global announcement
        this.io.emit('alert:global', {
          id: `col_${Date.now()}_${Math.random()}`,
          kind: 'collect',
          powerUpType: gift.type,
          text: `${player.name} encontrou: ${def.name}! (Restam ${remaining}/${def.total} no mapa)`,
          timestamp: Date.now()
        });

        if (player.isBot) {
          player.botUseDelay = 1.2 + Math.random() * 2.5;
        }
        break;
      }
    }
  }

  handleActivatePowerUp(socketId) {
    if (this.phase !== 'playing') return;
    const p = this.players.get(socketId);
    if (!p || p.finished || !p.inventory) return;

    const now = Date.now();
    // Can't activate while frozen by someone else's Pause Geral
    if (this.isPlayerFrozen(p.id, now)) return;

    const type = p.inventory;
    const def = POWER_UP_TYPES[type];
    p.inventory = null;
    const endsAt = now + def.durationMs; // EXACTLY 5000ms
    p.activeBuff = { type, endsAt };

    if (type === 'PAUSE') {
      this.pauseState = {
        active: true,
        byId: p.id,
        byName: p.name,
        endsAt
      };
      this.io.emit('pause:started', {
        byId: p.id,
        byName: p.name,
        endsAt,
        durationMs: def.durationMs
      });
    }

    // If ARROWS or CAR, compute initial path immediately so the client feels zero lag
    let path = null;
    if (type === 'ARROWS' || type === 'CAR') {
      path = getShortestPath(this.maze, p.x, p.z, 22);
    }

    // Send private path ONLY to activator (for ARROWS secrecy!)
    if (!p.isBot && path) {
      this.io.to(p.id).emit('powerup:path', { type, path, endsAt });
    }

    // Required transparent global announcement
    this.io.emit('alert:global', {
      id: `act_${Date.now()}_${Math.random()}`,
      kind: 'activate',
      powerUpType: type,
      text: `${p.name} ATIVOU: ${def.name}! (5s)`,
      timestamp: Date.now()
    });
  }

  handleRequestPath(socketId) {
    const p = this.players.get(socketId);
    if (!p || !p.activeBuff) return;
    const now = Date.now();
    if (now >= p.activeBuff.endsAt) return;
    if (p.activeBuff.type !== 'ARROWS' && p.activeBuff.type !== 'CAR') return;

    const path = getShortestPath(this.maze, p.x, p.z, 22);
    this.io.to(p.id).emit('powerup:path', {
      type: p.activeBuff.type,
      path,
      endsAt: p.activeBuff.endsAt
    });
  }

  handleOpenDoor(socketId) {
    if (this.phase !== 'playing') return;
    const p = this.players.get(socketId);
    if (!p || p.finished) return;

    const now = Date.now();
    if (this.isPlayerFrozen(p.id, now)) return;

    const d = Math.hypot(p.x - this.maze.storeRoom.doorX, p.z - this.maze.storeRoom.doorZ);
    if (d > MATCH_CONFIG.DOOR_INTERACT_RADIUS) return;

    if (this.winners.length >= MATCH_CONFIG.MAX_WINNERS) return;

    p.finished = true;
    const place = this.winners.length + 1;
    p.finishPlace = place;
    this.doorOpen = true;

    const winnerEntry = {
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: !!p.isBot,
      place,
      timeMs: now - this.roundStartedAt,
      movieId: null
    };
    this.winners.push(winnerEntry);

    this.io.emit('store:door_opened', {
      winner: winnerEntry,
      winners: this.winners,
      doorOpen: true
    });

    this.io.emit('alert:global', {
      id: `win_${Date.now()}_${Math.random()}`,
      kind: 'finish',
      text: `🏁 ${p.name} abriu a porta da Locadora em ${place}º lugar!`,
      timestamp: Date.now()
    });

    // Check if race is complete!
    const totalRacers = this.players.size;
    const requiredWinners = Math.min(MATCH_CONFIG.MAX_WINNERS, Math.max(1, totalRacers));

    if (this.winners.length >= requiredWinners) {
      // Short 2.2s beat to enjoy confetti before moving to podium draft!
      setTimeout(() => {
        if (this.phase === 'playing') this.startDraftPhase();
      }, 2200);
    } else if (!this.graceTimer) {
      // Start safety timer once 1st arrives so nobody gets stuck waiting forever
      const graceSec = totalRacers <= 2 ? MATCH_CONFIG.SOLO_GRACE_SECONDS : MATCH_CONFIG.MULTIPLAYER_GRACE_SECONDS;
      this.graceEndsAt = Date.now() + graceSec * 1000;
      this.io.emit('race:grace', { endsAt: this.graceEndsAt, seconds: graceSec });
      this.graceTimer = setTimeout(() => {
        if (this.phase === 'playing') this.startDraftPhase();
      }, graceSec * 1000);
    }
  }

  startDraftPhase() {
    this.clearTimers();
    this.phase = 'drafting';
    this.draftTurnIndex = 0;

    // Sort winners cleanly by place
    this.winners.sort((a, b) => a.place - b.place);

    this.io.emit('draft:start', {
      winners: this.winners,
      movies: this.movies,
      turnIndex: this.draftTurnIndex
    });

    this.advanceDraftTurn();
  }

  advanceDraftTurn() {
    if (this.draftTimer) { clearTimeout(this.draftTimer); this.draftTimer = null; }

    // Find next winner who hasn't picked a movie yet
    while (this.draftTurnIndex < this.winners.length && this.winners[this.draftTurnIndex].movieId) {
      this.draftTurnIndex++;
    }

    const available = this.movies.filter(m => !m.pickedBy);

    // If all winners picked or no movies left -> wrap up!
    if (this.draftTurnIndex >= this.winners.length || available.length === 0) {
      this.finishDraftAndLoop();
      return;
    }

    const currentWinner = this.winners[this.draftTurnIndex];

    // If only 1 movie remains (3rd place), auto-assign quickly after a brief dramatic pause!
    if (available.length === 1 && this.winners.length === 3 && currentWinner.place === 3) {
      this.draftTurnEndsAt = Date.now() + 2600;
      this.io.emit('draft:turn', {
        turnIndex: this.draftTurnIndex,
        winnerId: currentWinner.id,
        winnerName: currentWinner.name,
        place: currentWinner.place,
        endsAt: this.draftTurnEndsAt,
        autoFinal: true
      });
      this.draftTimer = setTimeout(() => {
        this.assignMovie(currentWinner.id, available[0].id);
      }, 2200);
      return;
    }

    // If it's a bot's turn, pick randomly after ~1.8s
    if (currentWinner.isBot) {
      this.draftTurnEndsAt = Date.now() + 2200;
      this.io.emit('draft:turn', {
        turnIndex: this.draftTurnIndex,
        winnerId: currentWinner.id,
        winnerName: currentWinner.name,
        place: currentWinner.place,
        endsAt: this.draftTurnEndsAt
      });
      this.draftTimer = setTimeout(() => {
        const pick = available[Math.floor(Math.random() * available.length)];
        this.assignMovie(currentWinner.id, pick.id);
      }, 1700);
      return;
    }

    // Real player turn
    this.draftTurnEndsAt = Date.now() + MATCH_CONFIG.DRAFT_TURN_SECONDS * 1000;
    this.io.emit('draft:turn', {
      turnIndex: this.draftTurnIndex,
      winnerId: currentWinner.id,
      winnerName: currentWinner.name,
      place: currentWinner.place,
      endsAt: this.draftTurnEndsAt
    });

    this.draftTimer = setTimeout(() => {
      const fallback = available[0];
      if (fallback) {
        this.assignMovie(currentWinner.id, fallback.id);
      }
    }, MATCH_CONFIG.DRAFT_TURN_SECONDS * 1000);
  }

  handlePickMovie(socketId, movieId) {
    if (this.phase !== 'drafting') return;
    const currentWinner = this.winners[this.draftTurnIndex];
    if (!currentWinner || currentWinner.id !== socketId) return;
    this.assignMovie(socketId, movieId);
  }

  assignMovie(winnerId, movieId) {
    const winner = this.winners.find(w => w.id === winnerId);
    const movie = this.movies.find(m => m.id === movieId);
    if (!winner || !movie || movie.pickedBy || winner.movieId) return;

    winner.movieId = movie.id;
    movie.pickedBy = winner.id;
    movie.pickedByName = winner.name;

    this.io.emit('draft:picked', {
      winnerId: winner.id,
      winnerName: winner.name,
      place: winner.place,
      movieId: movie.id,
      movieTitle: movie.title,
      winners: this.winners,
      movies: this.movies
    });

    this.draftTurnIndex++;
    this.advanceDraftTurn();
  }

  finishDraftAndLoop() {
    this.phase = 'countdown';
    this.nextRoundEndsAt = Date.now() + MATCH_CONFIG.POST_DRAFT_SECONDS * 1000;
    this.io.emit('round:ending', {
      winners: this.winners,
      movies: this.movies,
      nextRoundEndsAt: this.nextRoundEndsAt,
      seconds: MATCH_CONFIG.POST_DRAFT_SECONDS
    });

    this.nextRoundTimer = setTimeout(() => {
      this.initRound(true);
    }, MATCH_CONFIG.POST_DRAFT_SECONDS * 1000);
  }

  tick() {
    const now = Date.now();
    const dt = 0.05;

    // Check pause expiry
    if (this.pauseState.active && now >= this.pauseState.endsAt) {
      this.pauseState = { active: false, byId: null, byName: null, endsAt: 0 };
      this.io.emit('pause:ended', {});
    }

    // Expire individual buffs & update AI bots
    if (this.phase === 'playing') {
      for (const p of this.players.values()) {
        if (p.activeBuff && now >= p.activeBuff.endsAt) {
          p.activeBuff = null;
        }
        if (p.isBot && !p.finished) {
          this.updateBot(p, dt, now);
        }
      }
    }

    // Broadcast authoritative snapshot to all clients
    if (this.players.size > 0) {
      this.io.emit('state:update', {
        phase: this.phase,
        pauseState: this.pauseState,
        stock: this.stock,
        doorOpen: this.doorOpen,
        graceEndsAt: this.graceEndsAt,
        players: this.getSerializedPlayers()
      });
    }
  }

  updateBot(bot, dt, now) {
    if (this.isPlayerFrozen(bot.id, now)) return;

    // Stagger departure from the starting house slightly so bots fan out naturally
    if (bot.botStartDelay > 0) {
      bot.botStartDelay -= dt;
      bot.yaw += Math.sin(now * 0.004) * 0.02;
      return;
    }

    // Use inventory power-up strategically after short delay
    if (bot.inventory) {
      bot.botUseDelay -= dt;
      if (bot.botUseDelay <= 0) {
        this.handleActivatePowerUp(bot.id);
      }
    }

    // Brief confused look-around pause (at dead ends or occasional intersections)
    if (bot.botLookTimer > 0) {
      bot.botLookTimer -= dt;
      bot.yaw += bot.botLookDir * 2.2 * dt;
      if (bot.botLookTimer <= 0.35 && bot.botLookTimer > 0.3) {
        bot.botLookDir *= -1;
      }
      return;
    }

    const cs = this.maze.cellSize;
    const hasSpeed = bot.activeBuff && bot.activeBuff.type === 'SPEED' && now < bot.activeBuff.endsAt;
    const hasCar = bot.activeBuff && bot.activeBuff.type === 'CAR' && now < bot.activeBuff.endsAt;
    const hasArrows = bot.activeBuff && bot.activeBuff.type === 'ARROWS' && now < bot.activeBuff.endsAt;
    const speed = hasCar
      ? MATCH_CONFIG.CAR_SPEED * 0.9
      : (hasSpeed ? MATCH_CONFIG.BASE_SPEED * MATCH_CONFIG.SPEED_MULTIPLIER * 0.78 : MATCH_CONFIG.BASE_SPEED * 0.72);

    // Ensure state objects exist
    if (!bot.botVisited) bot.botVisited = {};

    // Check if close to store (spotting neon sign / hearing spatial audio)
    const gx = Math.max(0, Math.min(this.maze.cols - 1, Math.floor(bot.x / cs)));
    const gz = Math.max(0, Math.min(this.maze.rows - 1, Math.floor(bot.z / cs)));
    const distCellsToStore = this.maze.distToStore[gz]?.[gx] ?? 99;
    const useGuidedPath = hasCar || hasArrows || (bot.z >= 0 && distCellsToStore >= 0 && distCellsToStore <= 3);

    let target = null;

    if (bot.z < 0) {
      // Walk out the residence front door first into cell (1,1)
      target = bot.z < -0.2
        ? { x: this.maze.spawnRoom.doorX, z: 0.45 * cs }
        : { x: 1.5 * cs, z: 1.5 * cs };
    } else if (useGuidedPath) {
      // Legitimate guidance: CAR / ARROWS active OR right next to the store!
      bot.botPathTimer -= dt;
      if (bot.botPathTimer <= 0 || !bot.botPath || bot.botPath.length === 0) {
        bot.botPath = getShortestPath(this.maze, bot.x, bot.z, 18);
        bot.botPathTimer = 0.85;
      }
      target = bot.botPath[0] || { x: this.maze.storeRoom.doorX, z: this.maze.storeRoom.doorZ };
      if (target && Math.hypot(target.x - bot.x, target.z - bot.z) < 0.8) {
        bot.botPath.shift();
        target = bot.botPath[0] || target;
      }
      bot.botTarget = null;
    } else {
      // True exploration & getting lost! Never cheats with store location.
      const cellKey = `${gx},${gz}`;

      if (!bot.botTarget || Math.hypot(bot.botTarget.x - bot.x, bot.botTarget.z - bot.z) < 0.85) {
        // Record visit to current cell
        bot.botVisited[cellKey] = (bot.botVisited[cellKey] || 0) + 1;

        const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        const neighbors = [];
        for (const [dx, dz] of dirs) {
          const nx = gx + dx;
          const nz = gz + dz;
          if (nx < 0 || nx >= this.maze.cols || nz < 0 || nz >= this.maze.rows) continue;
          if (this.maze.grid[nz][nx] === 0) {
            neighbors.push({ gx: nx, gz: nz, key: `${nx},${nz}` });
          }
        }

        if (neighbors.length > 0) {
          // Dead end! Pause and look around confused before turning back
          if (neighbors.length === 1 && bot.botPrevKey !== null) {
            bot.botLookTimer = 0.55 + Math.random() * 0.6;
            bot.botLookDir = Math.random() < 0.5 ? 1 : -1;
          } else if (neighbors.length >= 3 && Math.random() < 0.28) {
            // Occasional hesitation at an intersection
            bot.botLookTimer = 0.35 + Math.random() * 0.45;
            bot.botLookDir = Math.random() < 0.5 ? 1 : -1;
          }

          // Collect uncollected gift cell set so bots naturally detour for gifts
          const giftCellKeys = new Set();
          if (!bot.inventory) {
            for (const g of this.maze.gifts) {
              if (!g.collected) giftCellKeys.add(`${g.gx},${g.gz}`);
            }
          }

          // Collect cells occupied/targeted by other bots so bots actively spread out!
          const otherBotKeys = new Set();
          for (const other of this.players.values()) {
            if (!other.isBot || other.id === bot.id || other.finished) continue;
            const ogx = Math.floor(other.x / cs);
            const ogz = Math.floor(other.z / cs);
            otherBotKeys.add(`${ogx},${ogz}`);
            if (other.botTarget) {
              otherBotKeys.add(`${other.botTarget.gx},${other.botTarget.gz}`);
            }
          }

          // Score each neighboring cell (lower = better choice)
          let bestScore = Infinity;
          let chosen = neighbors[0];
          for (const n of neighbors) {
            const visits = bot.botVisited[n.key] || 0;
            let score = visits * 4.5 + Math.random() * 3.8; // big randomness so bots take different turns!
            if (n.key === bot.botPrevKey && neighbors.length > 1) {
              score += 6.5; // avoid bouncing immediately back unless dead end
            }
            if (otherBotKeys.has(n.key)) {
              score += 7.0; // spread apart from other bots!
            }
            if (giftCellKeys.has(n.key)) {
              score -= 3.2; // curious detour for nearby gift boxes
            }
            if (score < bestScore) {
              bestScore = score;
              chosen = n;
            }
          }

          // Small jitter inside street lane so bots don't walk exact center rails
          const jx = (Math.random() - 0.5) * 1.1;
          const jz = (Math.random() - 0.5) * 1.1;
          bot.botPrevKey = cellKey;
          bot.botTarget = {
            gx: chosen.gx,
            gz: chosen.gz,
            x: chosen.gx * cs + cs / 2 + jx,
            z: chosen.gz * cs + cs / 2 + jz
          };
        }
      }

      target = bot.botTarget;
    }

    if (target) {
      const dx = target.x - bot.x;
      const dz = target.z - bot.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const nx = bot.x + (dx / d) * speed * dt;
        const nz = bot.z + (dz / d) * speed * dt;
        if (isWalkableWorld(this.maze, nx, nz, MATCH_CONFIG.PLAYER_RADIUS)) {
          bot.x = nx;
          bot.z = nz;
        } else if (isWalkableWorld(this.maze, nx, bot.z, MATCH_CONFIG.PLAYER_RADIUS)) {
          bot.x = nx;
        } else if (isWalkableWorld(this.maze, bot.x, nz, MATCH_CONFIG.PLAYER_RADIUS)) {
          bot.z = nz;
        } else {
          // Unstick if jitter grazed a corner
          bot.botTarget = null;
        }
        // Smooth yaw turn
        const desiredYaw = Math.atan2(-dx, -dz);
        let diff = desiredYaw - bot.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        bot.yaw += diff * Math.min(1, dt * 8);
      }
    }

    this.checkGiftPickup(bot);

    // Try opening door when close
    const doorDist = Math.hypot(bot.x - this.maze.storeRoom.doorX, bot.z - this.maze.storeRoom.doorZ);
    if (doorDist <= MATCH_CONFIG.DOOR_INTERACT_RADIUS - 0.8) {
      this.handleOpenDoor(bot.id);
    }
  }
}

module.exports = GameManager;
