const {
  CELL_SIZE,
  MAZE_COLS,
  MAZE_ROWS,
  POWER_UP_TYPES,
  POWER_UP_ORDER
} = require('./constants');

// Seeded PRNG (mulberry32) so every round can be logged / reproduced
function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates an urban labyrinth with:
 * - 0 = street (walkable)
 * - 1 = building/wall block (solid brick/plaster house or tall wall)
 * - 2 = closed iron gate wall (looks like a gated alley/lot — solid!)
 * - 3 = spawn residence interior (walkable room attached to maze start)
 * - 4 = rental store interior (walkable room behind the store door)
 *
 * Grid coordinate (gx, gz) -> World position:
 *   wx = gx * CELL_SIZE + CELL_SIZE / 2
 *   wz = gz * CELL_SIZE + CELL_SIZE / 2
 */
function generateMaze(seed = Date.now()) {
  const rng = createRng(seed);
  const cols = MAZE_COLS;
  const rows = MAZE_ROWS;

  // Start with all walls (1)
  const grid = Array.from({ length: rows }, () => Array(cols).fill(1));

  // Recursive backtracker on odd coordinates
  const startGx = 1;
  const startGz = 1;
  const stack = [[startGx, startGz]];
  grid[startGz][startGx] = 0;

  const dirs = [
    [0, -2], [2, 0], [0, 2], [-2, 0]
  ];

  while (stack.length > 0) {
    const [cx, cz] = stack[stack.length - 1];
    const neighbors = [];

    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx > 0 && nx < cols - 1 && nz > 0 && nz < rows - 1 && grid[nz][nx] === 1) {
        neighbors.push([nx, nz, cx + dx / 2, cz + dz / 2]);
      }
    }

    if (neighbors.length > 0) {
      const [nx, nz, wx, wz] = neighbors[Math.floor(rng() * neighbors.length)];
      grid[wz][wx] = 0;
      grid[nz][nx] = 0;
      stack.push([nx, nz]);
    } else {
      stack.pop();
    }
  }

  // Open a FEW strategic extra loops (~14% of interior removable walls) so
  // players can dodge/outplay each other while keeping lots of dead ends!
  const loopCandidates = [];
  for (let z = 2; z < rows - 2; z++) {
    for (let x = 2; x < cols - 2; x++) {
      if (grid[z][x] !== 1) continue;
      const horiz = grid[z][x - 1] === 0 && grid[z][x + 1] === 0 && grid[z - 1][x] === 1 && grid[z + 1][x] === 1;
      const vert = grid[z - 1][x] === 0 && grid[z + 1][x] === 0 && grid[z][x - 1] === 1 && grid[z][x + 1] === 1;
      if (horiz || vert) {
        loopCandidates.push([x, z]);
      }
    }
  }
  shuffle(loopCandidates, rng);
  const loopsToOpen = Math.floor(loopCandidates.length * 0.16);
  for (let i = 0; i < loopsToOpen; i++) {
    const [lx, lz] = loopCandidates[i];
    grid[lz][lx] = 0;
  }

  // Mark some interior wall faces adjacent to streets as "closed iron gate" lots (code 2)
  // purely for authentic urban dead-end/gate atmosphere — still solid!
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[z][x] !== 1) continue;
      const adjStreets =
        (grid[z - 1][x] === 0 ? 1 : 0) +
        (grid[z + 1][x] === 0 ? 1 : 0) +
        (grid[z][x - 1] === 0 ? 1 : 0) +
        (grid[z][x + 1] === 0 ? 1 : 0);
      if (adjStreets >= 2 && rng() < 0.24) {
        grid[z][x] = 2;
      }
    }
  }

  // Carve Spawn Residence room outside the north wall connecting straight into (1, 1)
  // Actually let's keep grid coordinates 0..cols-1 and put spawn INSIDE a 2x1 room
  // on the south-west corner or top edge so everything stays inside a clean rectangle!
  // Let's prepend 2 rows at top (negative z? Better: build spawn room directly at z = -1, -2 or expand grid).
  // Even cleaner: spawn is a dedicated 1-cell hallway + living room opening to (1, 1) via z = 0, x = 1.
  grid[0][1] = 0; // Front doorway from residence to street (1,1)

  // Compute BFS distances from (1, 1) to pick the farthest street cell for the Rental Store
  const distFromStart = bfsDistances(grid, cols, rows, 1, 1);

  let bestStoreCell = { gx: cols - 2, gz: rows - 2, dist: -1 };
  const openCells = [];
  const deadEnds = [];

  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[z][x] !== 0) continue;
      const d = distFromStart[z][x];
      if (d < 0) continue;
      openCells.push({ gx: x, gz: z, dist: d });

      // Prioritize cells on the far perimeter (row rows-2 or col cols-2) for clean store exterior
      const onSouth = z === rows - 2;
      const onEast = x === cols - 2;
      const edgeBonus = (onSouth || onEast) ? 3.5 : 0;
      if (d + edgeBonus > bestStoreCell.dist && (onSouth || onEast)) {
        bestStoreCell = { gx: x, gz: z, dist: d + edgeBonus, side: onSouth ? 'south' : 'east' };
      }

      // Count open neighbors to identify dead ends
      let nOpen = 0;
      if (grid[z - 1][x] === 0) nOpen++;
      if (grid[z + 1][x] === 0) nOpen++;
      if (grid[z][x - 1] === 0) nOpen++;
      if (grid[z][x + 1] === 0) nOpen++;
      if (nOpen === 1 && !(x === 1 && z === 1)) {
        deadEnds.push({ gx: x, gz: z, dist: d });
      }
    }
  }

  // Fallback if needed
  if (!bestStoreCell.side) {
    bestStoreCell = { gx: cols - 2, gz: rows - 2, side: 'south' };
  }

  // Ensure the store outer wall cell becomes the rental store doorway
  const storeApproach = { gx: bestStoreCell.gx, gz: bestStoreCell.gz };
  const storeDoor = bestStoreCell.side === 'south'
    ? { gx: bestStoreCell.gx, gz: rows - 1, dir: 'south' } // looking south (+z) into store
    : { gx: cols - 1, gz: bestStoreCell.gz, dir: 'east' }; // looking east (+x) into store

  // Carve doorway in outer border for store
  grid[storeDoor.gz][storeDoor.gx] = 4;

  // Build deterministic facade style metadata for each wall block so all clients render the exact same town
  const wallStyles = Array.from({ length: rows }, (_, z) =>
    Array.from({ length: cols }, (__, x) => {
      const code = grid[z][x];
      if (code === 0 || code === 4) return null;
      return {
        type: code === 2 ? 'gate' : 'house',
        height: code === 2 ? 3.2 : (3.6 + Math.floor(rng() * 3) * 1.15), // varied 1-2 story heights
        wallVariant: Math.floor(rng() * 6), // brick/plaster color styles
        trimVariant: Math.floor(rng() * 4), // shutters/doors/awnings
        hasUpperWindow: rng() < 0.72,
        hasAwning: rng() < 0.25,
        hasMeter: rng() < 0.4,
        hasAC: rng() < 0.3,
        seed: Math.floor(rng() * 10000)
      };
    })
  );

  // Place streetlamps along intersections & occasional straight alleys (warm sodium bulbs)
  const lamps = [];
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[z][x] !== 0) continue;
      if ((x + z) % 2 === 0 && rng() < 0.36) {
        // Place pole tucked against an adjacent wall corner
        const offsetX = grid[z][x - 1] !== 0 ? -1.85 : (grid[z][x + 1] !== 0 ? 1.85 : -1.85);
        const offsetZ = grid[z - 1][x] !== 0 ? -1.85 : (grid[z + 1][x] !== 0 ? 1.85 : -1.85);
        lamps.push({
          x: x * CELL_SIZE + CELL_SIZE / 2 + offsetX,
          z: z * CELL_SIZE + CELL_SIZE / 2 + offsetZ,
          cellX: x,
          cellZ: z,
          flicker: rng() < 0.12
        });
      }
    }
  }
  // Cap lamps for crisp mobile performance (~22-28 poles, only closest lights active in Three.js)
  shuffle(lamps, rng);
  const selectedLamps = lamps.slice(0, 26);

  // Spawn residence world position (just north of cell (1,0), centered at x=1.5*CELL_SIZE, z=-2.2*CELL_SIZE)
  const spawnRoom = {
    centerX: 1 * CELL_SIZE + CELL_SIZE / 2,
    centerZ: -1.4 * CELL_SIZE,
    width: CELL_SIZE * 2.2,
    depth: CELL_SIZE * 2.8,
    doorX: 1 * CELL_SIZE + CELL_SIZE / 2,
    doorZ: 0 * CELL_SIZE + 0.15, // connects into cell (1,0) -> (1,1)
    spawnPositions: Array.from({ length: 12 }, (_, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      return {
        x: 1 * CELL_SIZE + CELL_SIZE / 2 + (col - 1) * 1.45,
        z: -1.8 * CELL_SIZE + (row - 1) * 1.35,
        yaw: Math.PI // looking +z (south) toward the front door & urban maze!
      };
    })
  };

  // Rental store world coordinates
  const doorWorldX = storeDoor.dir === 'south'
    ? storeDoor.gx * CELL_SIZE + CELL_SIZE / 2
    : storeDoor.gx * CELL_SIZE + 0.2;
  const doorWorldZ = storeDoor.dir === 'south'
    ? storeDoor.gz * CELL_SIZE + 0.2
    : storeDoor.gz * CELL_SIZE + CELL_SIZE / 2;

  const storeRoom = {
    dir: storeDoor.dir,
    approachGx: storeApproach.gx,
    approachGz: storeApproach.gz,
    doorGx: storeDoor.gx,
    doorGz: storeDoor.gz,
    doorX: doorWorldX,
    doorZ: doorWorldZ,
    centerX: storeDoor.dir === 'south'
      ? storeDoor.gx * CELL_SIZE + CELL_SIZE / 2
      : (storeDoor.gx + 1.1) * CELL_SIZE,
    centerZ: storeDoor.dir === 'south'
      ? (storeDoor.gz + 1.1) * CELL_SIZE
      : storeDoor.gz * CELL_SIZE + CELL_SIZE / 2,
    width: CELL_SIZE * 2.2,
    depth: CELL_SIZE * 2.2
  };

  // Scatter EXACTLY 23 gift boxes across maze streets (favoring dead ends & mid-to-far intersections!)
  const giftCandidates = openCells
    .filter(c => !(c.gx === 1 && c.gz === 1) && !(c.gx === storeApproach.gx && c.gz === storeApproach.gz))
    .filter(c => c.dist >= 2);

  // Build weighted list so dead ends are juicy targets for exploration
  const deadEndSet = new Set(deadEnds.map(d => `${d.gx},${d.gz}`));
  const deadEndCells = giftCandidates.filter(c => deadEndSet.has(`${c.gx},${c.gz}`));
  const corridorCells = giftCandidates.filter(c => !deadEndSet.has(`${c.gx},${c.gz}`));
  shuffle(deadEndCells, rng);
  shuffle(corridorCells, rng);

  const chosenCells = [...deadEndCells, ...corridorCells].slice(0, 23);

  // Exact deck of 23 power-ups: 9 SPEED, 7 ARROWS, 5 CAR, 2 PAUSE
  const typeDeck = [];
  for (const typeId of POWER_UP_ORDER) {
    for (let i = 0; i < POWER_UP_TYPES[typeId].total; i++) {
      typeDeck.push(typeId);
    }
  }
  shuffle(typeDeck, rng);

  const gifts = chosenCells.map((cell, idx) => {
    const jitterX = (rng() - 0.5) * 1.6;
    const jitterZ = (rng() - 0.5) * 1.6;
    return {
      id: `gift_${idx}`,
      type: typeDeck[idx],
      gx: cell.gx,
      gz: cell.gz,
      x: cell.gx * CELL_SIZE + CELL_SIZE / 2 + jitterX,
      z: cell.gz * CELL_SIZE + CELL_SIZE / 2 + jitterZ,
      collected: false,
      collectedBy: null
    };
  });

  // Precompute shortest-path direction table (BFS backwards from storeApproach)
  // Every walkable cell knows the exact next cell on the shortest path to the rental store!
  const distToStore = bfsDistances(grid, cols, rows, storeApproach.gx, storeApproach.gz);

  return {
    seed,
    cellSize: CELL_SIZE,
    cols,
    rows,
    grid,
    wallStyles,
    lamps: selectedLamps,
    spawnRoom,
    storeRoom,
    gifts,
    distToStore
  };
}

function bfsDistances(grid, cols, rows, targetGx, targetGz) {
  const dist = Array.from({ length: rows }, () => Array(cols).fill(-1));
  const queue = [[targetGx, targetGz]];
  dist[targetGz][targetGx] = 0;
  let head = 0;
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  while (head < queue.length) {
    const [cx, cz] = queue[head++];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      if (dist[nz][nx] !== -1) continue;
      if (grid[nz][nx] === 0) {
        dist[nz][nx] = dist[cz][cx] + 1;
        queue.push([nx, nz]);
      }
    }
  }
  return dist;
}

/**
 * Returns the shortest path of world coordinates from (wx, wz) toward the rental store door.
 */
function getShortestPath(maze, wx, wz, maxSteps = 20) {
  const { cellSize, cols, rows, distToStore, grid, storeRoom } = maze;
  let gx = Math.max(0, Math.min(cols - 1, Math.floor(wx / cellSize)));
  let gz = Math.max(0, Math.min(rows - 1, Math.floor(wz / cellSize)));

  // If player is inside the spawn house (gz < 0), guide them straight out the front door first
  if (wz < 0) {
    const outPoints = [
      { x: maze.spawnRoom.doorX, z: maze.spawnRoom.doorZ },
      { x: 1 * cellSize + cellSize / 2, z: 0.5 * cellSize },
      { x: 1 * cellSize + cellSize / 2, z: 1.5 * cellSize }
    ];
    gx = 1;
    gz = 1;
    const rest = tracePath(distToStore, grid, cols, rows, cellSize, gx, gz, maxSteps - 3, storeRoom);
    return [...outPoints, ...rest];
  }

  // If standing on a non-walkable cell due to rounding, snap to closest walkable
  if (distToStore[gz][gx] < 0) {
    let bestD = Infinity;
    let bx = 1, bz = 1;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx, nz = gz + dz;
        if (nx >= 0 && nx < cols && nz >= 0 && nz < rows && distToStore[nz][nx] >= 0) {
          const cx = nx * cellSize + cellSize / 2;
          const cz = nz * cellSize + cellSize / 2;
          const dd = Math.hypot(cx - wx, cz - wz);
          if (dd < bestD) { bestD = dd; bx = nx; bz = nz; }
        }
      }
    }
    gx = bx; gz = bz;
  }

  return tracePath(distToStore, grid, cols, rows, cellSize, gx, gz, maxSteps, storeRoom);
}

function tracePath(distToStore, grid, cols, rows, cellSize, startGx, startGz, maxSteps, storeRoom) {
  const path = [];
  let cx = startGx;
  let cz = startGz;
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  for (let i = 0; i < maxSteps; i++) {
    const curD = distToStore[cz][cx];
    if (curD <= 0) break;

    let bestNx = cx, bestNz = cz, bestD = curD;
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      if (grid[nz][nx] !== 0) continue;
      const nd = distToStore[nz][nx];
      if (nd >= 0 && nd < bestD) {
        bestD = nd;
        bestNx = nx;
        bestNz = nz;
      }
    }
    if (bestNx === cx && bestNz === cz) break;
    cx = bestNx;
    cz = bestNz;
    path.push({
      x: cx * cellSize + cellSize / 2,
      z: cz * cellSize + cellSize / 2
    });
  }

  // Always cap off near the store door itself
  if (distToStore[cz][cx] === 0) {
    path.push({ x: storeRoom.doorX, z: storeRoom.doorZ });
  }
  return path;
}

function isWalkableWorld(maze, x, z, radius = 0.45) {
  // Check spawn house bounds (connected south through doorway at x=1*cs..2*cs, z=0)
  const sr = maze.spawnRoom;
  const cs = maze.cellSize;
  const halfW = sr.width / 2 - radius;
  const minHouseZ = sr.centerZ - sr.depth / 2 + radius;
  const maxHouseZ = 0.05; // meets grid row 0

  if (z < 0) {
    // Must be inside living room rectangle
    if (x >= sr.centerX - halfW && x <= sr.centerX + halfW && z >= minHouseZ && z <= maxHouseZ) {
      return true;
    }
    return false;
  }

  // Check store doorway / interior once allowed (exterior approach stops at door wall)
  const checks = [
    [x - radius, z - radius],
    [x + radius, z - radius],
    [x - radius, z + radius],
    [x + radius, z + radius]
  ];

  for (const [cx, cz] of checks) {
    if (cz < 0) {
      // Allow crossing threshold only through the residence front door (cell 1,0)
      if (cx >= 1 * cs + radius * 0.4 && cx <= 2 * cs - radius * 0.4 && cz >= minHouseZ) {
        continue;
      }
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

module.exports = {
  generateMaze,
  getShortestPath,
  isWalkableWorld
};
