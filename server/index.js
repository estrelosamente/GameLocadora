const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const GameManager = require('./gameManager');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const game = new GameManager(io);

// Serve Three.js locally from node_modules so the 3D engine works 100% offline!
app.use('/vendor/three', express.static(path.join(__dirname, '..', 'node_modules', 'three', 'build')));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Simple health endpoint for LAN/local testing
app.get('/api/status', (_req, res) => {
  res.json({
    ok: true,
    round: game.round,
    phase: game.phase,
    players: game.players.size,
    stock: game.stock
  });
});

io.on('connection', (socket) => {
  let joined = false;

  socket.on('player:join', (payload = {}) => {
    if (joined) return;
    joined = true;

    const player = game.addPlayer(socket.id, payload.name);

    // Optional practice bots if player wants to test/race solo right away
    if (payload.withBots) {
      game.addPracticeBots(2);
    }

    socket.emit('joined', {
      playerId: player.id,
      playerName: player.name,
      playerColor: player.color,
      ...game.getRoundPayload()
    });
  });

  socket.on('player:add_bots', () => {
    if (!joined) return;
    game.addPracticeBots(2);
  });

  socket.on('player:move', (payload) => {
    if (!joined || !payload) return;
    game.handleMove(socket.id, payload);
  });

  socket.on('player:use_powerup', () => {
    if (!joined) return;
    game.handleActivatePowerUp(socket.id);
  });

  socket.on('player:request_path', () => {
    if (!joined) return;
    game.handleRequestPath(socket.id);
  });

  socket.on('player:open_door', () => {
    if (!joined) return;
    game.handleOpenDoor(socket.id);
  });

  socket.on('draft:pick', (payload = {}) => {
    if (!joined || !payload.movieId) return;
    game.handlePickMovie(socket.id, payload.movieId);
  });

  socket.on('disconnect', () => {
    if (joined) {
      game.removePlayer(socket.id);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n========================================`);
  console.log(`  LOCADORA REBOBINA 2000 - SERVIDOR ON`);
  console.log(`  Local:   http://localhost:${PORT}`);
  console.log(`========================================\n`);
});
