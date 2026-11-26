// SAWAH DAWN — Terrace Crop-Duster Run
// config.js — every tunable number, the palette, and the 10 sortie definitions.
// Dieng highlands, Central Java: terraced hills, Sindoro and Sumbing volcanoes,
// a dirt strip between the terraces. All names, art and sounds are original.

export const GAME_TITLE = 'SAWAH DAWN';
export const GAME_SUBTITLE = 'Terrace Crop-Duster Run — Dieng Highlands, Central Java';
export const GAME_VERSION = '1.0.0';

// ---- world (metres; x east, z south, y up; north is -z) ----
export const WORLD = {
  halfSize: 3200,          // terrain extends +-3200 m in x and z
  cell: 25,                // terrain mesh cell
  runway: {
    x: 0, z: 0,            // dirt strip centre
    length: 420,           // along x
    width: 26,
    heading: 0,            // east-west strip
    elevation: 118,        // valley floor height at the strip
  },
  // Volcano skyline: Sindoro (west) and Sumbing (east), far to the north.
  volcanoes: [
    { name: 'Sindoro', x: -1500, z: -2700, height: 980, radius: 1350, snow: 760 },
    { name: 'Sumbing', x: 1050, z: -2950, height: 920, radius: 1250, snow: 720 },
  ],
  // Terrace fields the player sprays: {x, z, w, d, name}
  fields: [
    { x: -420, z: -260, w: 300, d: 220, name: 'Teras Sawah Barat' },
    { x: 480, z: -300, w: 320, d: 240, name: 'Teras Sawah Timur' },
    { x: -150, z: 420, w: 360, d: 200, name: 'Teras Sawah Selatan' },
    { x: 900, z: 500, w: 280, d: 200, name: 'Teras Kembang' },
    { x: -950, z: 480, w: 300, d: 220, name: 'Teras Kali' },
    { x: 250, z: -950, w: 340, d: 220, name: 'Teras Utara' },
  ],
};

// ---- aircraft ----
export const PLANE = {
  cruiseSpeed: 42,         // m/s at full throttle, level
  minSpeed: 16,            // below this the duster stalls and sinks
  maxSpeed: 68,
  climbRate: 9,            // m/s at full throttle, nose up
  sinkRate: 12,
  turnRate: 0.55,          // rad/s at full bank
  maxBank: 0.9,            // rad
  accel: 14,               // m/s^2 throttle response
  drag: 0.12,
  fuelCapacity: 100,       // percent
  fuelBurn: 0.55,          // percent per second at full throttle
  sprayCapacity: 100,      // percent
  sprayRate: 9,            // percent per second while spraying
  sprayWidth: 26,          // metres of swath on the ground
  sprayCeiling: 55,        // metres above ground: spraying higher wastes it
  crashSpeed: 24,          // landing faster than this on the strip = hard landing
  takeoffSpeed: 22,
};

// ---- sortie definitions: 10 dawn sorties, rising wind and tighter rings ----
export const SORTIES = [
  { n: 1, name: 'First Light', rings: 3, wind: 1.5, windDir: 0.6, target: 55, field: 0, brief: 'Warm up: three rings over the west terraces, then spray Teras Sawah Barat.' },
  { n: 2, name: 'Mist Valley', rings: 3, wind: 2.5, windDir: 2.4, target: 60, field: 1, brief: 'Morning mist thickens. Ring run east, then cover Teras Sawah Timur.' },
  { n: 3, name: 'South Terraces', rings: 4, wind: 3.0, windDir: 1.1, target: 65, field: 2, brief: 'Four rings down the south valley. Spray Teras Sawah Selatan low and slow.' },
  { n: 4, name: 'Flower Beds', rings: 4, wind: 3.5, windDir: 4.2, target: 65, field: 3, brief: 'Crosswind over Teras Kembang. Keep the wings level through the rings.' },
  { n: 5, name: 'River Bend', rings: 4, wind: 4.0, windDir: 5.5, target: 70, field: 4, brief: 'Follow the Kali river terraces. Five minutes of fuel is plenty — if you do not dawdle.' },
  { n: 6, name: 'North Ridge', rings: 5, wind: 4.5, windDir: 0.9, target: 70, field: 5, brief: 'Climb the north ridge rings, then drop low to spray Teras Utara.' },
  { n: 7, name: 'Twin Volcanoes', rings: 5, wind: 5.0, windDir: 3.4, target: 75, field: 0, brief: 'Rings framed by Sindoro and Sumbing. Gusts shove the tail — trim with rudder.' },
  { n: 8, name: 'Golden Hour', rings: 5, wind: 5.5, windDir: 2.0, target: 75, field: 1, brief: 'Low sun, long shadows. The east terraces want a full coat before dusk.' },
  { n: 9, name: 'Storm Edge', rings: 6, wind: 6.5, windDir: 4.8, target: 80, field: 2, brief: 'Wind off the storm edge. Six rings, one tank, no second chances.' },
  { n: 10, name: 'Dawn Champion', rings: 6, wind: 7.0, windDir: 1.8, target: 85, field: 3, brief: 'The full circuit: every ring, every terrace, one perfect dawn run.' },
];

// ---- scoring ----
export const SCORE = {
  ring: 150,               // per ring passed
  ringCombo: 25,           // extra per consecutive ring without a miss
  coveragePoint: 4,        // per percent of field coverage, at sortie end
  landing: 200,            // clean landing on the strip
  landingBonusPerFuel: 2,  // per percent of fuel left on landing
  crashPenalty: -150,
  perfectSpray: 100,       // coverage >= 95%
};

// ---- dawn palette (golden hour over Dieng) ----
export const PALETTE = {
  skyTop: '#2b3a6e',
  skyMid: '#7d6aa0',
  skyLow: '#e8915a',
  horizon: '#f7c489',
  sun: '#ffd98a',
  sunCore: '#fff3c4',
  haze: '#e8b98d',
  mist: 'rgba(244, 226, 205, 0.55)',
  terraceLight: '#7fb069',
  terraceMid: '#5d9b4a',
  terraceDark: '#477a38',
  terraceWet: '#3f6d33',
  fieldDirt: '#8a6b46',
  runwayDirt: '#a98d62',
  runwayEdge: '#e8dcc0',
  forest: '#2f5d33',
  rock: '#8d8578',
  snow: '#f4ede0',
  planeYellow: '#f2b705',
  planeCream: '#f7ead0',
  planeRed: '#c0392b',
  hudAmber: '#ffb347',
  hudGreen: '#8dff6e',
  hudRed: '#ff6b5e',
  panelDark: '#1c1a17',
  panelFace: '#2a2620',
};

// ---- input / feel ----
export const CONTROLS = {
  throttleUp: 'KeyW',
  throttleDown: 'KeyS',
  pitchUp: 'ArrowDown',
  pitchDown: 'ArrowUp',
  rollLeft: 'ArrowLeft',
  rollRight: 'ArrowRight',
  rudderLeft: 'KeyA',
  rudderRight: 'KeyD',
  spray: 'Space',
  flaps: 'KeyF',
  pause: 'KeyP',
  restart: 'KeyR',
  camera: 'KeyC',
  mute: 'KeyM',
};

export const SAVE_KEY = 'sawah-dawn-saves-v1';
export const BEST_KEY = 'sawah-dawn-best-v1';
