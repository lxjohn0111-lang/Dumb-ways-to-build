// Shared game context (avoids circular imports between systems)
export const ctx = {
  RAPIER: null,
  game: null,
  renderer: null,
  scene: null,
  camera: null,
  physics: null,
  level: null,
  player: null,
  crew: null,
  fx: null,
  audio: null,
  ui: null,
  save: null,
  sdk: null,
  events: null,
  input: null,
  time: 0,
  dt: 0,
  paused: true,
  mobile: false,
  quality: 'high',
};

export const GROUP = {
  WORLD: 1,
  PROP: 2,
  PLAYER: 4,
  CREW: 8,
  DEBRIS: 16,
  HELD: 32,
  SENSOR: 64,
  CAR: 128,
};
export function groups(member, filter) {
  return ((member & 0xffff) << 16) | (filter & 0xffff);
}
export const G_WORLD = groups(GROUP.WORLD, 0xffff);
export const G_PROP = groups(GROUP.PROP, GROUP.WORLD | GROUP.PROP | GROUP.PLAYER | GROUP.CREW | GROUP.DEBRIS | GROUP.HELD | GROUP.CAR);
export const G_HELD = groups(GROUP.HELD, GROUP.WORLD | GROUP.PROP | GROUP.DEBRIS | GROUP.CAR);
export const G_DEBRIS = groups(GROUP.DEBRIS, GROUP.WORLD | GROUP.PROP | GROUP.DEBRIS | GROUP.HELD);
export const G_PLAYER = groups(GROUP.PLAYER, GROUP.WORLD | GROUP.PROP | GROUP.CAR);
export const G_CREW = groups(GROUP.CREW, GROUP.WORLD | GROUP.PROP);
export const G_CAR = groups(GROUP.CAR, GROUP.PROP | GROUP.PLAYER | GROUP.HELD);
// what the player's character controller collides with
export const F_PLAYER_MOVE = groups(GROUP.PLAYER, GROUP.WORLD | GROUP.PROP);
export const F_CREW_MOVE = groups(GROUP.CREW, GROUP.WORLD | GROUP.PROP);
