export const POWER_UP_TYPES = {
  SPEED: {
    id: 'SPEED',
    name: 'Tênis Rápido',
    shortName: 'Tênis',
    total: 9,
    durationMs: 5000,
    color: '#ff5e3a',
    accent: '#ffd166',
    icon: '👟'
  },
  ARROWS: {
    id: 'ARROWS',
    name: 'Setas Indicativas',
    shortName: 'Setas',
    total: 7,
    durationMs: 5000,
    color: '#00d2ff',
    accent: '#a8ff78',
    icon: '➤'
  },
  CAR: {
    id: 'CAR',
    name: 'Carona Automática',
    shortName: 'Carona',
    total: 5,
    durationMs: 5000,
    color: '#ffbe0b',
    accent: '#fb5607',
    icon: '🚗'
  },
  PAUSE: {
    id: 'PAUSE',
    name: 'Pause Geral',
    shortName: 'Pause',
    total: 2,
    durationMs: 5000,
    color: '#ff006e',
    accent: '#8338ec',
    icon: '⏸'
  }
};

export const POWER_UP_ORDER = ['SPEED', 'ARROWS', 'CAR', 'PAUSE'];

export const MATCH_CONFIG = {
  PLAYER_RADIUS: 0.45,
  BASE_SPEED: 4.8,
  SPEED_MULTIPLIER: 1.9,
  CAR_SPEED: 9.8,
  DOOR_INTERACT_RADIUS: 3.3,
  EYE_HEIGHT: 1.62
};
