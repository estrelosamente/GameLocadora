import * as THREE from '/vendor/three/three.module.js';
import { createTextures } from './textures.js';
import { POWER_UP_TYPES } from './constants.js';

export class WorldScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.textures = createTextures();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7db8ec');
    this.scene.fog = new THREE.FogExp2('#c9e0f5', 0.015);

    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 140);
    this.camera.rotation.order = 'YXZ';

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    // Bright nostalgic daytime sky/ground lighting (Brazilian afternoon sun)
    this.hemi = new THREE.HemisphereLight('#bfe0ff', '#a3927d', 1.25);
    this.scene.add(this.hemi);

    this.moonLight = new THREE.DirectionalLight('#fff4d6', 2.05);
    this.moonLight.position.set(35, 65, 25);
    this.scene.add(this.moonLight);

    // Subtle secondary bounce fill so shaded alleys stay crisp and readable
    this.fillLight = new THREE.DirectionalLight('#a9cef2', 0.55);
    this.fillLight.position.set(-30, 35, -20);
    this.scene.add(this.fillLight);

    // Soft subtle eye fill only
    this.playerLight = new THREE.PointLight('#fff8eb', 0.22, 8, 1.5);
    this.scene.add(this.playerLight);

    // Dynamic groups cleared on each new round
    this.mazeGroup = new THREE.Group();
    this.giftGroup = new THREE.Group();
    this.arrowGroup = new THREE.Group();
    this.avatarGroup = new THREE.Group();
    this.scene.add(this.mazeGroup, this.giftGroup, this.arrowGroup, this.avatarGroup);

    this.giftMeshes = new Map();
    this.avatarMeshes = new Map();
    this.lampFlickers = [];
    this.doorPivot = null;
    this.doorOpen = false;
    this.doorAngle = 0;
    this.crtScreenMat = null;
    this.storeLight = null;
    this.maze = null;

    // Shared gift materials per type
    this.giftMats = {};
    for (const [id, def] of Object.entries(POWER_UP_TYPES)) {
      this.giftMats[id] = new THREE.MeshStandardMaterial({
        map: this.textures.makeGiftWrap(def.color, def.accent),
        emissive: new THREE.Color(def.color),
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.1
      });
    }

    this.handleResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.handleResize);
  }

  handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  disposeGroup(group) {
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
    }
  }

  buildMaze(maze, gifts = []) {
    this.maze = maze;
    this.disposeGroup(this.mazeGroup);
    this.disposeGroup(this.giftGroup);
    this.disposeGroup(this.arrowGroup);
    this.giftMeshes.clear();
    this.lampFlickers = [];
    this.doorOpen = false;
    this.doorAngle = 0;

    const cs = maze.cellSize;
    const totalW = maze.cols * cs;
    const totalD = maze.rows * cs;

    // 1. Urban asphalt street floor (spanning whole maze)
    const streetGeo = new THREE.PlaneGeometry(totalW + 20, totalD + 20);
    const streetMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphalt,
      roughness: 0.92,
      metalness: 0.05
    });
    const street = new THREE.Mesh(streetGeo, streetMat);
    street.rotation.x = -Math.PI / 2;
    street.position.set(totalW / 2, 0, totalD / 2);
    this.mazeGroup.add(street);

    // 2. Materials for houses & closed iron gates
    const houseMats = this.textures.houseWalls.map(tex =>
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.04 })
    );
    const roofMat = new THREE.MeshStandardMaterial({ color: '#6b6461', roughness: 0.95 });
    const concreteMat = new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.85 });
    const gateMat = new THREE.MeshStandardMaterial({ map: this.textures.ironGate, roughness: 0.72, metalness: 0.35 });

    const curbGeo = new THREE.BoxGeometry(cs + 0.25, 0.16, cs + 0.25);

    // 3. Build maze blocks
    for (let z = 0; z < maze.rows; z++) {
      for (let x = 0; x < maze.cols; x++) {
        const code = maze.grid[z][x];
        if (code === 0 || code === 4) continue;
        const style = maze.wallStyles[z]?.[x] || { type: 'house', height: 4.2, wallVariant: 0 };
        const h = style.height;
        const wx = x * cs + cs / 2;
        const wz = z * cs + cs / 2;

        // Concrete sidewalk apron
        const curb = new THREE.Mesh(curbGeo, concreteMat);
        curb.position.set(wx, 0.08, wz);
        this.mazeGroup.add(curb);

        if (style.type === 'gate') {
          const wallGeo = new THREE.BoxGeometry(cs, h, cs);
          const gateBlock = new THREE.Mesh(wallGeo, gateMat);
          gateBlock.position.set(wx, h / 2, wz);
          this.mazeGroup.add(gateBlock);
        } else {
          const sideMat = houseMats[style.wallVariant % houseMats.length];
          const mats = [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat];
          const blockGeo = new THREE.BoxGeometry(cs - 0.12, h, cs - 0.12);
          const house = new THREE.Mesh(blockGeo, mats);
          house.position.set(wx, h / 2, wz);
          this.mazeGroup.add(house);

          // Occasional protruding concrete marquee / awning slab
          if (style.hasAwning) {
            const awn = new THREE.Mesh(new THREE.BoxGeometry(cs + 0.16, 0.12, cs + 0.16), roofMat);
            awn.position.set(wx, 2.75, wz);
            this.mazeGroup.add(awn);
          }
        }
      }
    }

    // 4. Streetlights (unlit utility poles during bright daytime)
    const poleMat = new THREE.MeshStandardMaterial({ color: '#5c626d', metalness: 0.45, roughness: 0.55 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#dfe6ee', roughness: 0.35, metalness: 0.2 });
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 4.6, 8);
    const armGeo = new THREE.BoxGeometry(0.7, 0.08, 0.08);
    const bulbGeo = new THREE.SphereGeometry(0.16, 8, 8);

    maze.lamps.forEach((lamp) => {
      const grp = new THREE.Group();
      grp.position.set(lamp.x, 0, lamp.z);

      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 2.3;
      grp.add(pole);

      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(0.3, 4.5, 0);
      grp.add(arm);

      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(0.55, 4.35, 0);
      grp.add(bulb);

      this.mazeGroup.add(grp);
    });

    // Subtle overhead utility wires crossing between opposite corners of the maze sky
    const wireMat = new THREE.LineBasicMaterial({ color: '#0c0e14', transparent: true, opacity: 0.7 });
    for (let z = 1; z < maze.rows; z += 3) {
      const pts = [
        new THREE.Vector3(0, 5.2, z * cs),
        new THREE.Vector3(totalW / 2, 4.65, z * cs),
        new THREE.Vector3(totalW, 5.2, z * cs)
      ];
      const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
      this.mazeGroup.add(wire);
    }

    // 5. Build Spawn Residence interior (where everyone starts together!)
    this.buildSpawnHouse(maze.spawnRoom, cs);

    // 6. Build LOCADORA REBOBINA 2000 destination!
    this.buildRentalStore(maze.storeRoom, cs);

    // 7. Build floating gift boxes
    this.syncGifts(gifts);
  }

  buildSpawnHouse(sr, cs) {
    const grp = new THREE.Group();
    const w = sr.width;
    const d = sr.depth;
    const h = 3.5;

    // Ceramic floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map: this.textures.houseTile, roughness: 0.75 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(sr.centerX, 0.02, sr.centerZ);
    grp.add(floor);

    // Ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: '#bdb5a4', roughness: 0.9 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(sr.centerX, h, sr.centerZ);
    grp.add(ceil);

    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.houseInterior, roughness: 0.85 });

    // North back wall
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.25), wallMat);
    backWall.position.set(sr.centerX, h / 2, sr.centerZ - d / 2);
    grp.add(backWall);

    // West & East walls
    const sideGeo = new THREE.BoxGeometry(0.25, h, d);
    const leftWall = new THREE.Mesh(sideGeo, wallMat);
    leftWall.position.set(sr.centerX - w / 2, h / 2, sr.centerZ);
    grp.add(leftWall);

    const rightWall = new THREE.Mesh(sideGeo, wallMat);
    rightWall.position.set(sr.centerX + w / 2, h / 2, sr.centerZ);
    grp.add(rightWall);

    // South wall flanks around the wide front doorway opening into cell (1, 0)
    const doorHalf = cs * 0.48;
    const sideSpan = (w - doorHalf * 2) / 2;
    if (sideSpan > 0.2) {
      const fLeft = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, h, 0.25), wallMat);
      fLeft.position.set(sr.centerX - doorHalf - sideSpan / 2, h / 2, sr.centerZ + d / 2);
      grp.add(fLeft);
      const fRight = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, h, 0.25), wallMat);
      fRight.position.set(sr.centerX + doorHalf + sideSpan / 2, h / 2, sr.centerZ + d / 2);
      grp.add(fRight);
    }

    // Wooden doorframe header + exit hint plaque
    const frameMat = new THREE.MeshStandardMaterial({ color: '#4d3221', roughness: 0.7 });
    const header = new THREE.Mesh(new THREE.BoxGeometry(doorHalf * 2 + 0.3, 0.75, 0.35), frameMat);
    header.position.set(sr.centerX, h - 0.38, sr.centerZ + d / 2);
    grp.add(header);

    // Nostalgic CRT TV & wooden stand against west wall
    const standMat = new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.8 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 1.8), standMat);
    stand.position.set(sr.centerX - w / 2 + 0.85, 0.375, sr.centerZ);
    grp.add(stand);

    const tvBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.75, 0.95),
      new THREE.MeshStandardMaterial({ color: '#2b2d34', roughness: 0.65 })
    );
    tvBody.position.set(sr.centerX - w / 2 + 0.85, 1.12, sr.centerZ);
    grp.add(tvBody);

    this.crtScreenMat = new THREE.MeshBasicMaterial({ color: '#70b8ff' });
    const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.56), this.crtScreenMat);
    tvScreen.rotation.y = Math.PI / 2;
    tvScreen.position.set(sr.centerX - w / 2 + 1.24, 1.14, sr.centerZ);
    grp.add(tvScreen);

    // Retro brown sofa against east wall
    const sofaMat = new THREE.MeshStandardMaterial({ color: '#6b4735', roughness: 0.92 });
    const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.55, 2.8), sofaMat);
    sofaSeat.position.set(sr.centerX + w / 2 - 0.9, 0.275, sr.centerZ - 0.4);
    grp.add(sofaSeat);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.95, 2.8), sofaMat);
    sofaBack.position.set(sr.centerX + w / 2 - 0.45, 0.7, sr.centerZ - 0.4);
    grp.add(sofaBack);

    // Cozy daylight lamp inside the residence
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#fff6de' })
    );
    bulb.position.set(sr.centerX, h - 0.25, sr.centerZ);
    grp.add(bulb);

    const houseLight = new THREE.PointLight('#fff4d6', 1.65, 16, 1.4);
    houseLight.position.set(sr.centerX, h - 0.45, sr.centerZ);
    grp.add(houseLight);

    // Faint blue glow from CRT TV
    const tvGlow = new THREE.PointLight('#55aaff', 0.9, 6.5, 1.8);
    tvGlow.position.set(sr.centerX - w / 2 + 1.6, 1.2, sr.centerZ);
    grp.add(tvGlow);

    this.mazeGroup.add(grp);
  }

  buildRentalStore(store, cs) {
    const grp = new THREE.Group();
    const isSouth = store.dir === 'south';
    const w = store.width;
    const d = store.depth;
    const h = 4.6;

    // Position store interior room oriented cleanly to the doorway
    grp.position.set(store.doorX, 0, store.doorZ);
    grp.rotation.y = isSouth ? 0 : -Math.PI / 2;

    // Floor inside store (extending +z from local 0..d)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map: this.textures.storeFloor, roughness: 0.45, metalness: 0.15 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.03, d / 2);
    grp.add(floor);

    // Ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: '#1b132b', roughness: 0.9 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, h, d / 2);
    grp.add(ceil);

    // DVD shelf walls lining interior!
    const shelfMat = new THREE.MeshStandardMaterial({
      map: this.textures.dvdShelf,
      emissive: new THREE.Color('#221133'),
      emissiveIntensity: 0.45,
      roughness: 0.6
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), shelfMat);
    backWall.position.set(0, h / 2, d);
    grp.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, h, d), shelfMat);
    leftWall.position.set(-w / 2, h / 2, d / 2);
    grp.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, h, d), shelfMat);
    rightWall.position.set(w / 2, h / 2, d / 2);
    grp.add(rightWall);

    // Storefront neon facade above doorway
    const signFrame = new THREE.Mesh(
      new THREE.BoxGeometry(cs + 1.2, 2.1, 0.35),
      new THREE.MeshStandardMaterial({ color: '#1e1135', roughness: 0.5 })
    );
    signFrame.position.set(0, 3.7, -0.05);
    grp.add(signFrame);

    const signMat = new THREE.MeshBasicMaterial({ map: this.textures.locadoraSign });
    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(cs + 0.9, 1.8), signMat);
    signFace.rotation.y = Math.PI; // face outward into street (-z local)
    signFace.position.set(0, 3.7, -0.25);
    grp.add(signFace);

    // Magenta & cyan neon light tubes around door frame
    const pinkMat = new THREE.MeshBasicMaterial({ color: '#ff2e93' });
    const cyanMat = new THREE.MeshBasicMaterial({ color: '#00f5ff' });
    const leftNeon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.0, 0.14), pinkMat);
    leftNeon.position.set(-1.35, 1.5, -0.22);
    grp.add(leftNeon);
    const rightNeon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.0, 0.14), cyanMat);
    rightNeon.position.set(1.35, 1.5, -0.22);
    grp.add(rightNeon);
    const topNeon = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.14, 0.14), cyanMat);
    topNeon.position.set(0, 2.95, -0.22);
    grp.add(topNeon);

    // Animated hinged glass & metal door
    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-1.2, 0, -0.1);
    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.85, 0.12),
      new THREE.MeshStandardMaterial({
        color: '#2be4ff',
        emissive: '#0a4866',
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.62,
        roughness: 0.2,
        metalness: 0.35
      })
    );
    doorFrame.position.set(1.2, 1.425, 0);
    this.doorPivot.add(doorFrame);

    // Bright door handle bar + "ABERTO" sticker
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.85, 0.18),
      new THREE.MeshStandardMaterial({ color: '#ffd60a', metalness: 0.7, roughness: 0.2 })
    );
    handle.position.set(2.15, 1.35, -0.05);
    this.doorPivot.add(handle);

    grp.add(this.doorPivot);

    // Bright counter inside the store
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 1.05, 0.9),
      new THREE.MeshStandardMaterial({ color: '#3b1f5e', roughness: 0.45 })
    );
    counter.position.set(0, 0.525, d - 2.2);
    grp.add(counter);

    // Store neon/beacon tuned for vivid daytime visibility
    this.storeLight = new THREE.PointLight('#ff4da6', 2.0, 16, 1.3);
    this.storeLight.position.set(0, 3.0, -1.6);
    grp.add(this.storeLight);

    const interiorLight = new THREE.PointLight('#00f5ff', 1.8, 14, 1.3);
    interiorLight.position.set(0, 3.2, d / 2);
    grp.add(interiorLight);

    // Subtle tall beacon marker above roofline so players glimpse the store down sunlit streets
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 1.5, 16, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ff2e93',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    beacon.position.set(0, 11, 1.2);
    grp.add(beacon);

    this.mazeGroup.add(grp);
  }

  syncGifts(gifts) {
    const aliveIds = new Set();
    const boxGeo = new THREE.BoxGeometry(0.76, 0.76, 0.76);
    const bowGeo = new THREE.TorusGeometry(0.18, 0.05, 6, 12);

    for (const g of gifts) {
      if (g.collected) {
        this.removeGift(g.id);
        continue;
      }
      aliveIds.add(g.id);
      if (this.giftMeshes.has(g.id)) continue;

      const def = POWER_UP_TYPES[g.type] || POWER_UP_TYPES.SPEED;
      const grp = new THREE.Group();
      grp.position.set(g.x, 1.05, g.z);

      const cube = new THREE.Mesh(boxGeo, this.giftMats[g.type]);
      grp.add(cube);

      // Festive bow loops on top
      const bowMat = new THREE.MeshBasicMaterial({ color: def.accent });
      const b1 = new THREE.Mesh(bowGeo, bowMat);
      b1.position.set(-0.14, 0.44, 0);
      b1.rotation.z = 0.5;
      grp.add(b1);
      const b2 = new THREE.Mesh(bowGeo, bowMat);
      b2.position.set(0.14, 0.44, 0);
      b2.rotation.z = -0.5;
      grp.add(b2);

      // Glowing floor halo ring underneath
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.65, 20),
        new THREE.MeshBasicMaterial({
          color: def.color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -0.96;
      grp.add(ring);

      grp.userData = { baseY: 1.05, phase: Math.random() * Math.PI * 2, cube };
      this.giftGroup.add(grp);
      this.giftMeshes.set(g.id, grp);
    }

    for (const id of [...this.giftMeshes.keys()]) {
      if (!aliveIds.has(id)) this.removeGift(id);
    }
  }

  removeGift(giftId) {
    const mesh = this.giftMeshes.get(giftId);
    if (mesh) {
      this.giftGroup.remove(mesh);
      this.giftMeshes.delete(giftId);
    }
  }

  setGuideArrows(path) {
    this.disposeGroup(this.arrowGroup);
    if (!path || path.length === 0) return;

    const arrowMat = new THREE.MeshBasicMaterial({
      color: '#00f5ff',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide
    });
    const coneGeo = new THREE.ConeGeometry(0.32, 0.72, 4);
    coneGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      const next = path[i + 1] || p;
      const dx = next.x - p.x;
      const dz = next.z - p.z;
      const angle = (Math.hypot(dx, dz) > 0.01) ? Math.atan2(dx, dz) : 0;

      const mesh = new THREE.Mesh(coneGeo, arrowMat);
      mesh.position.set(p.x, 0.62, p.z);
      mesh.rotation.y = angle;
      mesh.userData = { phase: i * 0.45, baseY: 0.62 };
      this.arrowGroup.add(mesh);
    }
  }

  clearGuideArrows() {
    this.disposeGroup(this.arrowGroup);
  }

  setDoorOpen(isOpen) {
    this.doorOpen = isOpen;
  }

  makeNameSprite(name, color) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(10, 12, 22, 0.76)';
    ctx.fillRect(16, 12, 224, 40);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 12, 224, 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 14), 128, 33);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sprite.scale.set(2.0, 0.5, 1);
    sprite.position.y = 2.35;
    return sprite;
  }

  syncPlayers(players, myId) {
    const alive = new Set();
    for (const p of players) {
      if (p.id === myId) continue;
      alive.add(p.id);
      let mesh = this.avatarMeshes.get(p.id);
      if (!mesh) {
        mesh = new THREE.Group();
        const bodyMat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.55 });
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.85, 6, 10), bodyMat);
        body.position.y = 0.82;
        mesh.add(body);

        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 10, 10),
          new THREE.MeshStandardMaterial({ color: '#f1c7a4', roughness: 0.7 })
        );
        head.position.y = 1.62;
        mesh.add(head);

        // 90s backwards cap!
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.29, 0.3, 0.14, 10),
          new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 })
        );
        cap.position.y = 1.82;
        mesh.add(cap);

        // Floating name tag
        mesh.add(this.makeNameSprite(p.name, p.color));

        // Frozen pause ring indicator
        const freezeHalo = new THREE.Mesh(
          new THREE.RingGeometry(0.5, 0.68, 16),
          new THREE.MeshBasicMaterial({ color: '#ff006e', side: THREE.DoubleSide })
        );
        freezeHalo.rotation.x = -Math.PI / 2;
        freezeHalo.position.y = 0.08;
        freezeHalo.visible = false;
        mesh.userData = { targetX: p.x, targetZ: p.z, targetYaw: p.yaw, freezeHalo };
        mesh.add(freezeHalo);

        mesh.position.set(p.x, 0, p.z);
        this.avatarGroup.add(mesh);
        this.avatarMeshes.set(p.id, mesh);
      } else {
        mesh.userData.targetX = p.x;
        mesh.userData.targetZ = p.z;
        mesh.userData.targetYaw = p.yaw;
        mesh.userData.freezeHalo.visible = !!p.frozen;
      }
    }

    for (const id of [...this.avatarMeshes.keys()]) {
      if (!alive.has(id)) {
        this.avatarGroup.remove(this.avatarMeshes.get(id));
        this.avatarMeshes.delete(id);
      }
    }
  }

  update(dt, timeSec, camPos, yaw, pitch, speedBoostActive) {
    // Smooth FOV zoom when Speed or Carona active
    const targetFov = speedBoostActive ? 83 : 72;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(camPos.x, camPos.y, camPos.z);
    this.camera.rotation.y = yaw;
    this.camera.rotation.x = pitch;

    this.playerLight.position.set(camPos.x, camPos.y + 0.15, camPos.z);

    // Animate floating spinning gift boxes
    for (const grp of this.giftMeshes.values()) {
      grp.rotation.y += dt * 1.9;
      grp.position.y = grp.userData.baseY + Math.sin(timeSec * 3.2 + grp.userData.phase) * 0.18;
    }

    // Animate personal BFS guide arrows pulsing forward
    for (const arrow of this.arrowGroup.children) {
      arrow.position.y = arrow.userData.baseY + Math.sin(timeSec * 6 - arrow.userData.phase) * 0.16;
    }

    // Interpolate other players smoothly
    const alpha = Math.min(1, dt * 14);
    for (const mesh of this.avatarMeshes.values()) {
      mesh.position.x += (mesh.userData.targetX - mesh.position.x) * alpha;
      mesh.position.z += (mesh.userData.targetZ - mesh.position.z) * alpha;
      mesh.rotation.y = mesh.userData.targetYaw;
    }

    // Animate swinging rental store door
    const targetAngle = this.doorOpen ? -Math.PI * 0.62 : 0;
    if (this.doorPivot && Math.abs(this.doorAngle - targetAngle) > 0.005) {
      this.doorAngle += (targetAngle - this.doorAngle) * Math.min(1, dt * 6);
      this.doorPivot.rotation.y = this.doorAngle;
    }

    // Subtle nostalgic CRT flicker in the starting house
    if (this.crtScreenMat) {
      const flick = 0.78 + Math.sin(timeSec * 19) * 0.08 + Math.random() * 0.08;
      this.crtScreenMat.color.setRGB(0.38 * flick, 0.72 * flick, 1.0 * flick);
    }

    // Occasional streetlamp flicker
    for (const lf of this.lampFlickers) {
      const on = Math.sin(timeSec * 14 + lf.phase) > -0.78;
      lf.mat.color.set(on ? '#ffc966' : '#524020');
      if (lf.light) lf.light.intensity = on ? 1.45 : 0.25;
    }

    // Store neon pulse
    if (this.storeLight) {
      this.storeLight.intensity = 3.2 + Math.sin(timeSec * 3.5) * 0.5;
    }

    this.renderer.render(this.scene, this.camera);
  }
}
