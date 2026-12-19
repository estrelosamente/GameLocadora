import * as THREE from '/vendor/three/three.module.js';

function makeCanvas(w = 256, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function addNoise(ctx, w, h, alpha = 0.06, grain = 2) {
  for (let y = 0; y < h; y += grain) {
    for (let x = 0; x < w; x += grain) {
      const v = Math.random() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
      ctx.fillRect(x, y, grain, grain);
    }
  }
}

export function createTextures() {
  const textures = {};

  // 1. Sunlit urban asphalt (street floor) — NO grass, NO flowers
  {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#5c616b';
    ctx.fillRect(0, 0, 256, 256);
    // Subtle sun-bleached tar patches
    ctx.fillStyle = '#4f545e';
    ctx.fillRect(20, 40, 72, 48);
    ctx.fillRect(150, 140, 68, 56);
    ctx.fillStyle = '#686e78';
    ctx.fillRect(100, 12, 60, 42);
    // Cracks
    ctx.strokeStyle = 'rgba(28,30,36,0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(40, 0); ctx.lineTo(54, 65); ctx.lineTo(42, 130); ctx.lineTo(75, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(185, 0); ctx.lineTo(175, 90); ctx.lineTo(205, 160);
    ctx.stroke();
    addNoise(ctx, 256, 256, 0.12, 2);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.asphalt = tex;
  }

  // 2. Concrete curb/sidewalk edge
  {
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#b4b7be';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#7e828c';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 60, 60);
    ctx.strokeRect(64, 2, 62, 60);
    ctx.strokeRect(2, 64, 60, 62);
    ctx.strokeRect(64, 64, 62, 62);
    addNoise(ctx, 128, 128, 0.08, 2);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.concrete = tex;
  }

  // 3. Six sunlit 90s Brazilian neighborhood wall/facade variants (brick & plaster/reboco)
  const wallConfigs = [
    { name: 'plasterOchre', base: '#d9b98b', lower: '#9c7c57', brick: false, window: '#3a4a5e', trim: '#f2ead8' },
    { name: 'exposedBrick', base: '#b8684e', lower: '#7d4534', brick: true,  window: '#334155', trim: '#d6d1c6' },
    { name: 'agedCream',    base: '#ded6c5', lower: '#a1988a', brick: false, window: '#384c63', trim: '#4b6482' },
    { name: 'mutedTeal',    base: '#7ea1a6', lower: '#567075', brick: false, window: '#2f4152', trim: '#ebe4d5' },
    { name: 'rawCement',    base: '#b0b1b5', lower: '#7c7e85', brick: false, window: '#353e4a', trim: '#a65d4c' },
    { name: 'oldPeach',     base: '#cf9e88', lower: '#966b59', brick: true,  window: '#364659', trim: '#ebe3d5' }
  ];

  textures.houseWalls = wallConfigs.map((cfg, idx) => {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = cfg.base;
    ctx.fillRect(0, 0, 256, 256);

    // Brick pattern for brick walls
    if (cfg.brick) {
      for (let row = 0; row < 16; row++) {
        const y = row * 16;
        const offset = (row % 2) * 16;
        for (let col = -1; col < 9; col++) {
          const x = col * 32 + offset;
          const shade = (Math.random() - 0.5) * 26;
          ctx.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 190 : 0},0,${Math.abs(shade) / 255})`;
          ctx.fillRect(x + 1, y + 1, 30, 14);
          ctx.strokeStyle = 'rgba(40,34,30,0.45)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y, 32, 16);
        }
      }
    }

    // Lower painted base / moisture band (rodapé de muro)
    ctx.fillStyle = cfg.lower;
    ctx.fillRect(0, 198, 256, 58);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 195, 256, 4);

    // Subtle vertical grime streaks near roofline
    const grad = ctx.createLinearGradient(0, 0, 0, 48);
    grad.addColorStop(0, 'rgba(0,0,0,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 48);

    // Repetitive house facade elements: barred window with daytime sky reflection + door
    // Left window
    ctx.fillStyle = cfg.trim;
    ctx.fillRect(36, 86, 62, 68);
    ctx.fillStyle = cfg.window;
    ctx.fillRect(42, 92, 50, 56);
    // Subtle daytime glass reflection streak
    ctx.fillStyle = 'rgba(200, 232, 255, 0.24)';
    ctx.beginPath();
    ctx.moveTo(42, 132); ctx.lineTo(78, 92); ctx.lineTo(92, 92); ctx.lineTo(52, 148); ctx.closePath();
    ctx.fill();
    // Iron window bars (grade)
    ctx.strokeStyle = '#1d1f24';
    ctx.lineWidth = 2;
    for (let bx = 48; bx <= 88; bx += 10) {
      ctx.beginPath(); ctx.moveTo(bx, 92); ctx.lineTo(bx, 148); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(42, 120); ctx.lineTo(92, 120); ctx.stroke();

    // Door / wooden entrance on right side
    ctx.fillStyle = cfg.trim;
    ctx.fillRect(154, 118, 56, 134);
    ctx.fillStyle = idx % 2 === 0 ? '#4e3524' : '#3a4149';
    ctx.fillRect(160, 124, 44, 128);
    ctx.fillStyle = '#c4a86e';
    ctx.fillRect(194, 186, 5, 5); // doorknob

    // Small house number plaque
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(120, 134, 24, 16);
    ctx.fillStyle = '#e5e7eb';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(12 + idx * 17), 132, 146);

    // Concrete roof coping
    ctx.fillStyle = '#4e4e52';
    ctx.fillRect(0, 0, 256, 12);

    addNoise(ctx, 256, 256, 0.08, 2);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });

  // 4. Closed Iron Gate (Portão fechado de garagem/beco)
  {
    const [c, ctx] = makeCanvas(256, 256);
    // Concrete frame/pillars
    ctx.fillStyle = '#a6a29a';
    ctx.fillRect(0, 0, 256, 256);
    // Dark recessed interior behind iron bars
    ctx.fillStyle = '#18191f';
    ctx.fillRect(24, 42, 208, 214);
    // Vertical rusty steel bars
    ctx.fillStyle = '#3d454c';
    ctx.fillRect(24, 42, 208, 12);
    ctx.fillRect(24, 148, 208, 10);
    ctx.fillRect(24, 240, 208, 16);
    for (let x = 28; x <= 228; x += 14) {
      ctx.fillStyle = (x % 28 === 0) ? '#444c54' : '#353c43';
      ctx.fillRect(x, 42, 6, 214);
      // Slight rust streaks
      ctx.fillStyle = 'rgba(130, 62, 32, 0.35)';
      ctx.fillRect(x + 1, 130, 3, 60);
    }
    // Lower sheet metal panel
    ctx.fillStyle = '#2d3741';
    ctx.fillRect(24, 158, 208, 86);
    // Diagonal brace stripes
    ctx.strokeStyle = '#3e4a56';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 162, 98, 78);
    ctx.strokeRect(130, 162, 98, 78);
    // Padlock & warning sign
    ctx.fillStyle = '#d4a02c';
    ctx.fillRect(122, 145, 12, 14);
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(160, 78, 52, 24);
    ctx.fillStyle = '#b91c1c';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FECHADO', 186, 94);
    addNoise(ctx, 256, 256, 0.08, 2);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.ironGate = tex;
  }

  // 5. Residence interior ceramic floor tile (classic 90s Brazilian house)
  {
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#c8beaa';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#8b8273';
    ctx.lineWidth = 3;
    ctx.strokeRect(1, 1, 62, 62);
    ctx.strokeRect(65, 1, 62, 62);
    ctx.strokeRect(1, 65, 62, 62);
    ctx.strokeRect(65, 65, 62, 62);
    ctx.fillStyle = '#b3a892';
    ctx.fillRect(65, 1, 62, 62);
    ctx.fillRect(1, 65, 62, 62);
    addNoise(ctx, 128, 128, 0.05, 2);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.houseTile = tex;
  }

  // 6. Residence interior wall (cream plaster + wood baseboard)
  {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#d3cbb7';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#5c402c';
    ctx.fillRect(0, 224, 256, 32);
    ctx.fillStyle = '#473020';
    ctx.fillRect(0, 220, 256, 5);
    addNoise(ctx, 256, 256, 0.05, 2);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.houseInterior = tex;
  }

  // 7. LOCADORA REBOBINA neon sign texture
  {
    const [c, ctx] = makeCanvas(512, 192);
    const bg = ctx.createLinearGradient(0, 0, 0, 192);
    bg.addColorStop(0, '#14082b');
    bg.addColorStop(1, '#2a0c4e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 192);

    // Double neon border
    ctx.strokeStyle = '#ff2e93';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 172);
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 472, 152);

    // Main title
    ctx.shadowColor = '#ff2e93';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffd60a';
    ctx.font = 'bold 54px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LOCADORA', 256, 86);

    ctx.shadowColor = '#00f5ff';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#00f5ff';
    ctx.font = 'bold 36px "Courier New", monospace';
    ctx.fillText('REBOBINA 2000', 256, 130);

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff85c0';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('LANÇAMENTOS  •  DVD  •  VHS  •  ABERTO', 256, 160);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.locadoraSign = tex;
  }

  // 8. DVD rental shelf texture (interior walls of the store!)
  {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#1b1628';
    ctx.fillRect(0, 0, 256, 256);
    const colors = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#a855f7', '#f97316', '#06b6d4', '#ec4899'];
    for (let shelf = 0; shelf < 4; shelf++) {
      const sy = shelf * 64 + 4;
      ctx.fillStyle = '#3f2e4f';
      ctx.fillRect(0, sy + 50, 256, 8);
      for (let x = 8; x < 248; x += 26) {
        const col = colors[(shelf * 7 + Math.floor(x / 26)) % colors.length];
        ctx.fillStyle = col;
        ctx.fillRect(x, sy + 6, 22, 44);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x + 2, sy + 10, 18, 12);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(x + 3, sy + 36, 16, 6);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.dvdShelf = tex;
  }

  // 9. Store neon checkered floor
  {
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#241a38';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#32254d';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillRect(64, 64, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.storeFloor = tex;
  }

  // 10. Gift wrap texture (bright Mario-Kart-style festive wrapping with diagonal stripes)
  textures.makeGiftWrap = (mainColor, accentColor) => {
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = mainColor;
    ctx.fillRect(0, 0, 128, 128);
    // Subtle diagonal sheen stripes
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = -128; i < 256; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 10, 0); ctx.lineTo(i - 40, 128); ctx.lineTo(i - 50, 128);
      ctx.fill();
    }
    // Ribbon cross
    ctx.fillStyle = accentColor;
    ctx.fillRect(54, 0, 20, 128);
    ctx.fillRect(0, 54, 128, 20);
    // Question mark emblem on face
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 42px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 64, 66);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return textures;
}
