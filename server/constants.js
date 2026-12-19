const CELL_SIZE = 5.0; // meters per grid cell (narrow urban streets!)
const MAZE_COLS = 15;  // odd numbers work best for recursive backtracker
const MAZE_ROWS = 15;

const POWER_UP_TYPES = {
  SPEED: {
    id: 'SPEED',
    name: 'Tênis Rápido',
    shortName: 'Tênis',
    total: 9,
    durationMs: 5000,
    color: '#ff5e3a',
    accent: '#ffd166',
    icon: '👟',
    description: 'Aumenta sua velocidade por 5 segundos'
  },
  ARROWS: {
    id: 'ARROWS',
    name: 'Setas Indicativas',
    shortName: 'Setas',
    total: 7,
    durationMs: 5000,
    color: '#00d2ff',
    accent: '#a8ff78',
    icon: '➤',
    description: 'Mostra setas secretas até a locadora (só para você)'
  },
  CAR: {
    id: 'CAR',
    name: 'Carona Automática',
    shortName: 'Carona',
    total: 5,
    durationMs: 5000,
    color: '#ffbe0b',
    accent: '#fb5607',
    icon: '🚗',
    description: 'Leva você automaticamente na direção da locadora'
  },
  PAUSE: {
    id: 'PAUSE',
    name: 'Pause Geral',
    shortName: 'Pause',
    total: 2,
    durationMs: 5000,
    color: '#ff006e',
    accent: '#8338ec',
    icon: '⏸',
    description: 'Congela todos os outros jogadores por 5 segundos'
  }
};

const TOTAL_GIFTS = Object.values(POWER_UP_TYPES).reduce((sum, p) => sum + p.total, 0); // 23

const POWER_UP_ORDER = ['SPEED', 'ARROWS', 'CAR', 'PAUSE'];

// Nostalgic parody movie shelf pool (3 picked per round)
const MOVIE_POOL = [
  {
    id: 'rei-da-selva',
    title: 'O Príncipe da Savana',
    subtitle: 'EDIÇÃO OURO 1995',
    genre: 'AVENTURA',
    rating: 'L',
    year: '1995',
    palette: ['#f59e0b', '#7c2d12', '#fef08a'],
    motif: 'sun',
    tagline: 'Todo beco tem seu reino.'
  },
  {
    id: 'corrida-dos-becos',
    title: 'Corrida dos Becos 2000',
    subtitle: 'TURBO EDITION',
    genre: 'AÇÃO / CORRIDA',
    rating: '10',
    year: '2000',
    palette: ['#ef4444', '#1e1b4b', '#38bdf8'],
    motif: 'checkers',
    tagline: 'Sem freio até a locadora.'
  },
  {
    id: 'de-volta-ao-fita',
    title: 'De Volta ao Rebobina',
    subtitle: 'COLECIONADOR VHS',
    genre: 'FICÇÃO CIENTÍFICA',
    rating: 'L',
    year: '1997',
    palette: ['#06b6d4', '#172554', '#f97316'],
    motif: 'clock',
    tagline: '88 por hora antes da multa.'
  },
  {
    id: 'brinquedos-da-prateleira',
    title: 'A Turma da Prateleira',
    subtitle: 'CLÁSSICO INFANTIL',
    genre: 'ANIMAÇÃO',
    rating: 'L',
    year: '1996',
    palette: ['#3b82f6', '#1e3a8a', '#facc15'],
    motif: 'stars',
    tagline: 'Quando a porta fecha, eles jogam.'
  },
  {
    id: 'cacadores-de-fita',
    title: 'Caçadores da Fita Perdida',
    subtitle: 'VERSÃO ESTENDIDA',
    genre: 'COMÉDIA / TERROR',
    rating: '12',
    year: '1999',
    palette: ['#10b981', '#064e3b', '#fde047'],
    motif: 'tape',
    tagline: 'Quem rebobina por último, ri melhor.'
  },
  {
    id: 'matriz-analogica',
    title: 'Código do Tubo CRT',
    subtitle: 'LANÇAMENTO DUPLO',
    genre: 'SCI-FI',
    rating: '14',
    year: '2001',
    palette: ['#22c55e', '#052e16', '#bbf7d0'],
    motif: 'grid',
    tagline: 'Você escolhe a fita azul ou a amarela.'
  },
  {
    id: 'parque-dos-lagartos',
    title: 'Vila dos Lagartos Gigantes',
    subtitle: 'WIDESCREEN',
    genre: 'AVENTURA',
    rating: '10',
    year: '1994',
    palette: ['#eab308', '#450a0a', '#ef4444'],
    motif: 'tracks',
    tagline: 'A vida sempre acha um atalho.'
  },
  {
    id: 'guerra-das-antenas',
    title: 'Guerra das Antenas Parabólicas',
    subtitle: 'TRILOGIA REMASTER',
    genre: 'ESPACIAL',
    rating: 'L',
    year: '1998',
    palette: ['#a855f7', '#090d16', '#fde047'],
    motif: 'orbit',
    tagline: 'Que o sinal esteja com você.'
  }
];

const PLAYER_COLORS = [
  '#ff5e5b', '#00cecb', '#ffbe0b', '#8ac926',
  '#a56ef5', '#ff924c', '#4cc9f0', '#f72585'
];

const BOT_NAMES = ['Dudu_99', 'Bia_VHS', 'Juninho2K', 'Tati_Fita', 'Léo_K7'];

const MATCH_CONFIG = {
  MAX_WINNERS: 3,
  PLAYER_RADIUS: 0.45,
  BASE_SPEED: 4.8,         // m/s
  SPEED_MULTIPLIER: 1.9,   // Tênis Rápido
  CAR_SPEED: 9.8,          // Carona Automática
  GIFT_PICKUP_RADIUS: 1.55,
  DOOR_INTERACT_RADIUS: 3.3,
  DRAFT_TURN_SECONDS: 15,
  POST_DRAFT_SECONDS: 6,
  SOLO_GRACE_SECONDS: 8,   // After 1st arrives, if others haven't finished within timeout (or all connected finished)
  MULTIPLAYER_GRACE_SECONDS: 35,
  ROUND_START_COUNTDOWN: 4
};

module.exports = {
  CELL_SIZE,
  MAZE_COLS,
  MAZE_ROWS,
  POWER_UP_TYPES,
  POWER_UP_ORDER,
  TOTAL_GIFTS,
  MOVIE_POOL,
  PLAYER_COLORS,
  BOT_NAMES,
  MATCH_CONFIG
};
