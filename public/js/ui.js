import { POWER_UP_TYPES, POWER_UP_ORDER } from './constants.js';

export class UIManager {
  constructor({ onUsePowerUp, onOpenDoor, onPickMovie }) {
    this.onUsePowerUp = onUsePowerUp;
    this.onOpenDoor = onOpenDoor;
    this.onPickMovie = onPickMovie;

    // Elements
    this.stockEl = document.getElementById('stock-counter');
    this.alertFeed = document.getElementById('alert-feed');
    this.inventoryBtn = document.getElementById('inventory-slot');
    this.inventoryIcon = document.getElementById('inv-icon');
    this.inventoryLabel = document.getElementById('inv-label');
    this.buffBar = document.getElementById('active-buff-bar');
    this.buffText = document.getElementById('active-buff-text');
    this.buffFill = document.getElementById('active-buff-fill');
    this.doorPrompt = document.getElementById('door-prompt');
    this.pauseOverlay = document.getElementById('vhs-pause-overlay');
    this.pauseBy = document.getElementById('vhs-pause-by');
    this.pauseTimer = document.getElementById('vhs-pause-timer');
    this.roundBadge = document.getElementById('round-badge');
    this.playersBadge = document.getElementById('players-badge');
    this.carBadge = document.getElementById('car-autopilot-badge');
    this.arrowHint = document.getElementById('arrow-hud-indicator');
    this.graceBanner = document.getElementById('grace-banner');

    // Draft / Podium modal
    this.draftModal = document.getElementById('draft-modal');
    this.podiumEl = document.getElementById('podium-list');
    this.shelfEl = document.getElementById('movie-shelf');
    this.draftStatus = document.getElementById('draft-status');
    this.nextRoundBanner = document.getElementById('next-round-banner');

    // Confetti canvas
    this.confettiCanvas = document.getElementById('confetti-canvas');
    this.confettiCtx = this.confettiCanvas.getContext('2d');
    this.confettiPieces = [];
    this.confettiRunning = false;

    this.inventoryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onUsePowerUp && this.onUsePowerUp();
    });
    this.doorPrompt.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onOpenDoor && this.onOpenDoor();
    });

    this.resizeConfetti();
    window.addEventListener('resize', () => this.resizeConfetti());
  }

  resizeConfetti() {
    this.confettiCanvas.width = window.innerWidth;
    this.confettiCanvas.height = window.innerHeight;
  }

  setRound(round) {
    this.roundBadge.textContent = `RODADA ${round}`;
  }

  setPlayerCount(count) {
    this.playersBadge.textContent = `👥 ${count}`;
  }

  updateStock(stock) {
    let totalRemaining = 0;
    let totalMax = 0;
    const rows = POWER_UP_ORDER.map(typeId => {
      const def = POWER_UP_TYPES[typeId];
      const rem = stock[typeId] ?? def.total;
      totalRemaining += rem;
      totalMax += def.total;
      const emptyCls = rem === 0 ? 'empty' : '';
      return `
        <div class="stock-row ${emptyCls}" title="${def.name}">
          <span class="stock-dot" style="background:${def.color}"></span>
          <span class="stock-icon">${def.icon}</span>
          <span class="stock-name">${def.shortName}</span>
          <span class="stock-val">${rem}/${def.total}</span>
        </div>
      `;
    }).join('');

    this.stockEl.innerHTML = `
      <div class="stock-header">
        <span>PRESENTES</span>
        <strong>${totalRemaining}/${totalMax}</strong>
      </div>
      ${rows}
    `;
  }

  updateInventory(typeId) {
    if (!typeId) {
      this.inventoryBtn.classList.remove('filled');
      this.inventoryBtn.style.removeProperty('--inv-color');
      this.inventoryIcon.textContent = '🎁';
      this.inventoryLabel.textContent = 'VAZIO';
      return;
    }
    const def = POWER_UP_TYPES[typeId];
    this.inventoryBtn.classList.add('filled');
    this.inventoryBtn.style.setProperty('--inv-color', def.color);
    this.inventoryIcon.textContent = def.icon;
    this.inventoryLabel.textContent = 'ATIVAR';
  }

  updateActiveBuff(activeBuff, now = Date.now()) {
    if (!activeBuff || now >= activeBuff.endsAt) {
      this.buffBar.classList.add('hidden');
      this.carBadge.classList.add('hidden');
      this.arrowHint.classList.add('hidden');
      return;
    }
    const def = POWER_UP_TYPES[activeBuff.type];
    const remainMs = Math.max(0, activeBuff.endsAt - now);
    const pct = (remainMs / def.durationMs) * 100;
    this.buffBar.classList.remove('hidden');
    this.buffText.textContent = `${def.icon} ${def.name} — ${(remainMs / 1000).toFixed(1)}s`;
    this.buffFill.style.width = `${pct}%`;
    this.buffFill.style.background = `linear-gradient(90deg, ${def.color}, ${def.accent})`;

    this.carBadge.classList.toggle('hidden', activeBuff.type !== 'CAR');
    this.arrowHint.classList.toggle('hidden', activeBuff.type !== 'ARROWS');
  }

  updateDoorPrompt(visible, doorOpen) {
    if (visible && !doorOpen) {
      this.doorPrompt.textContent = '🚪 ABRIR PORTA DA LOCADORA [E]';
      this.doorPrompt.classList.remove('hidden');
    } else if (visible && doorOpen) {
      this.doorPrompt.textContent = '🎉 ENTRAR NA LOCADORA! [E]';
      this.doorPrompt.classList.remove('hidden');
    } else {
      this.doorPrompt.classList.add('hidden');
    }
  }

  updatePauseOverlay(frozen, byName, endsAt) {
    if (frozen && endsAt > Date.now()) {
      this.pauseOverlay.classList.remove('hidden');
      this.pauseBy.textContent = `${byName || 'Alguém'} ativou PAUSE GERAL`;
      const sec = Math.max(0, (endsAt - Date.now()) / 1000).toFixed(1);
      this.pauseTimer.textContent = `RETOMANDO EM ${sec}s`;
    } else {
      this.pauseOverlay.classList.add('hidden');
    }
  }

  updateGraceBanner(endsAt) {
    if (!endsAt || endsAt <= Date.now()) {
      this.graceBanner.classList.add('hidden');
      return;
    }
    const sec = Math.ceil((endsAt - Date.now()) / 1000);
    this.graceBanner.textContent = `⏱ PÓDIO ABRE EM ${sec}s — CORRA!`;
    this.graceBanner.classList.remove('hidden');
  }

  pushAlert(alert) {
    const el = document.createElement('div');
    el.className = `alert-toast kind-${alert.kind || 'info'}`;
    if (alert.powerUpType && POWER_UP_TYPES[alert.powerUpType]) {
      el.style.borderLeftColor = POWER_UP_TYPES[alert.powerUpType].color;
    }
    el.textContent = alert.text;
    this.alertFeed.prepend(el);

    while (this.alertFeed.children.length > 4) {
      this.alertFeed.removeChild(this.alertFeed.lastChild);
    }

    setTimeout(() => {
      el.classList.add('fade-out');
      setTimeout(() => el.remove(), 450);
    }, 5200);
  }

  triggerConfetti() {
    const colors = ['#ff2e93', '#00f5ff', '#ffd60a', '#8ac926', '#ff5e3a', '#a855f7', '#ffffff'];
    for (let i = 0; i < 160; i++) {
      this.confettiPieces.push({
        x: Math.random() * this.confettiCanvas.width,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 6,
        vy: 2.5 + Math.random() * 5.2,
        w: 6 + Math.random() * 8,
        h: 8 + Math.random() * 10,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25
      });
    }
    if (!this.confettiRunning) {
      this.confettiRunning = true;
      this.animateConfetti();
    }
  }

  animateConfetti() {
    const ctx = this.confettiCtx;
    const W = this.confettiCanvas.width;
    const H = this.confettiCanvas.height;
    ctx.clearRect(0, 0, W, H);

    this.confettiPieces = this.confettiPieces.filter(p => p.y < H + 40);
    for (const p of this.confettiPieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }

    if (this.confettiPieces.length > 0) {
      requestAnimationFrame(() => this.animateConfetti());
    } else {
      this.confettiRunning = false;
      ctx.clearRect(0, 0, W, H);
    }
  }

  /**
   * Renders the nostalgic parody VHS/DVD cover art SVG for each movie on the shelf
   */
  renderMovieSvg(movie) {
    const [c1, c2, c3] = movie.palette;
    let artwork = '';
    if (movie.motif === 'sun') {
      artwork = `<circle cx="80" cy="95" r="38" fill="${c3}" opacity="0.9"/><rect x="0" y="102" width="160" height="8" fill="${c2}"/><rect x="0" y="114" width="160" height="5" fill="${c2}"/>`;
    } else if (movie.motif === 'checkers') {
      artwork = `<polygon points="0,130 80,68 160,130" fill="${c3}" opacity="0.8"/><path d="M25,130 L68,78 M135,130 L92,78 M80,130 L80,75" stroke="#fff" stroke-width="3" stroke-dasharray="6,5"/>`;
    } else if (movie.motif === 'clock') {
      artwork = `<circle cx="80" cy="95" r="36" fill="none" stroke="${c3}" stroke-width="5"/><line x1="80" y1="95" x2="80" y2="68" stroke="#fff" stroke-width="4"/><line x1="80" y1="95" x2="104" y2="95" stroke="${c3}" stroke-width="4"/>`;
    } else if (movie.motif === 'stars') {
      artwork = `<polygon points="80,58 89,83 116,83 94,99 102,124 80,108 58,124 66,99 44,83 71,83" fill="${c3}"/>`;
    } else if (movie.motif === 'tape') {
      artwork = `<rect x="30" y="72" width="100" height="52" rx="6" fill="#111" stroke="${c3}" stroke-width="3"/><circle cx="58" cy="98" r="13" fill="#e5e7eb"/><circle cx="102" cy="98" r="13" fill="#e5e7eb"/><rect x="74" y="88" width="12" height="20" fill="${c1}"/>`;
    } else if (movie.motif === 'grid') {
      artwork = `<path d="M10,125 L150,125 M20,105 L140,105 M35,85 L125,85 M80,65 L15,130 M80,65 L145,130 M80,65 L80,130" stroke="${c3}" stroke-width="2" opacity="0.85"/>`;
    } else if (movie.motif === 'tracks') {
      artwork = `<circle cx="80" cy="95" r="34" fill="none" stroke="${c3}" stroke-width="6"/><path d="M62,108 C65,80 95,80 98,108" fill="${c3}" opacity="0.85"/>`;
    } else {
      artwork = `<ellipse cx="80" cy="96" rx="46" ry="15" transform="rotate(-18 80 96)" fill="none" stroke="${c3}" stroke-width="3"/><circle cx="80" cy="96" r="18" fill="${c1}" stroke="#fff" stroke-width="2"/>`;
    }

    return `
      <svg viewBox="0 0 160 220" class="dvd-svg" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="g_${movie.id}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${c1}"/>
            <stop offset="100%" stop-color="${c2}"/>
          </linearGradient>
        </defs>
        <rect width="160" height="220" rx="6" fill="url(#g_${movie.id})"/>
        <rect x="6" y="6" width="148" height="208" rx="4" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
        <rect x="0" y="14" width="160" height="18" fill="rgba(0,0,0,0.62)"/>
        <text x="80" y="27" text-anchor="middle" fill="#ffd60a" font-family="monospace" font-size="9" font-weight="bold">DVD • VHS • ${movie.year}</text>
        ${artwork}
        <rect x="0" y="140" width="160" height="80" fill="rgba(8,8,16,0.72)"/>
        <text x="80" y="162" text-anchor="middle" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="11.5">${escapeXml(movie.title.slice(0, 18))}</text>
        ${movie.title.length > 18 ? `<text x="80" y="176" text-anchor="middle" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="11">${escapeXml(movie.title.slice(18))}</text>` : ''}
        <text x="80" y="193" text-anchor="middle" fill="${c3}" font-family="monospace" font-size="8.5" font-weight="bold">${escapeXml(movie.subtitle)}</text>
        <rect x="12" y="198" width="22" height="14" rx="2" fill="#22c55e"/>
        <text x="23" y="208" text-anchor="middle" fill="#052e16" font-family="sans-serif" font-size="9" font-weight="bold">${movie.rating}</text>
        <text x="148" y="208" text-anchor="end" fill="#e5e7eb" font-family="sans-serif" font-size="7.5">${movie.genre}</text>
        <polygon points="0,0 70,0 0,110" fill="rgba(255,255,255,0.08)"/>
      </svg>
    `;
  }

  showDraftModal({ winners, movies, myId, turnWinnerId, turnPlace, autoFinal, nextRoundText }) {
    this.draftModal.classList.remove('hidden');

    // Render podium 1st / 2nd / 3rd
    const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    this.podiumEl.innerHTML = [1, 2, 3].map(place => {
      const w = winners.find(x => x.place === place);
      if (!w) {
        return `<div class="podium-card place-${place} empty"><span>${medals[place]} ${place}º</span><small>—</small></div>`;
      }
      const picked = movies.find(m => m.id === w.movieId);
      const activeCls = w.id === turnWinnerId ? 'picking-now' : '';
      return `
        <div class="podium-card place-${place} ${activeCls}">
          <div class="podium-medal">${medals[place]} ${place}º LUGAR</div>
          <div class="podium-name" style="color:${w.color}">${w.name}</div>
          <div class="podium-time">${(w.timeMs / 1000).toFixed(1)}s</div>
          <div class="podium-movie">${picked ? `📼 ${picked.title}` : 'Escolhendo...'}</div>
        </div>
      `;
    }).join('');

    // Render shelf of 3 movies
    const isMyTurn = turnWinnerId && turnWinnerId === myId && !autoFinal;
    this.shelfEl.innerHTML = '';
    movies.forEach(m => {
      const btn = document.createElement('button');
      btn.className = `movie-card ${m.pickedBy ? 'picked' : ''} ${isMyTurn && !m.pickedBy ? 'selectable' : ''}`;
      btn.disabled = !isMyTurn || !!m.pickedBy;
      btn.innerHTML = `
        ${this.renderMovieSvg(m)}
        <div class="movie-meta">
          <div class="movie-title">${m.title}</div>
          <div class="movie-tagline">"${m.tagline}"</div>
          ${m.pickedByName
            ? `<span class="picked-badge">PEGOU: ${m.pickedByName}</span>`
            : (isMyTurn ? `<span class="pick-cta">ESCOLHER ESTE DVD</span>` : `<span class="avail-badge">DISPONÍVEL</span>`)}
        </div>
      `;
      if (isMyTurn && !m.pickedBy) {
        btn.addEventListener('click', () => this.onPickMovie && this.onPickMovie(m.id));
      }
      this.shelfEl.appendChild(btn);
    });

    if (nextRoundText) {
      this.draftStatus.textContent = 'Todos garantiram seu filme de lançamento!';
      this.nextRoundBanner.textContent = nextRoundText;
      this.nextRoundBanner.classList.remove('hidden');
    } else if (autoFinal) {
      this.draftStatus.textContent = `O ${turnPlace}º lugar fica automaticamente com o último filme da prateleira!`;
      this.nextRoundBanner.classList.add('hidden');
    } else if (isMyTurn) {
      this.draftStatus.textContent = `SUA VEZ (${turnPlace}º lugar)! Escolha seu filme na prateleira!`;
      this.nextRoundBanner.classList.add('hidden');
    } else if (turnWinnerId) {
      const tw = winners.find(w => w.id === turnWinnerId);
      this.draftStatus.textContent = `Aguardando ${tw ? tw.name : 'vencedor'} (${turnPlace}º lugar) escolher um filme...`;
      this.nextRoundBanner.classList.add('hidden');
    }
  }

  hideDraftModal() {
    this.draftModal.classList.add('hidden');
    this.nextRoundBanner.classList.add('hidden');
  }
}

function escapeXml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
