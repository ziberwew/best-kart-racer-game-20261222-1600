// config.js — every constant the game tunes by: race format, kart roster,
// item catalogue, track layouts and physics numbers. No logic lives here.

export const RACE = {
  laps: 3,
  racers: 8,
  countdownSeconds: 3,
  itemBoxRespawnSeconds: 6,
  spinSeconds: 1.15,
};

export const TUNING = {
  engineAccel: 355,          // units/s^2 at full throttle
  brakeAccel: 520,
  reverseMaxSpeed: 125,
  topSpeed: 438,
  boostTopSpeed: 578,
  offroadTopSpeed: 205,
  boostAccel: 560,
  steerRate: 2.55,           // rad/s at full lock and full speed
  driftSteerBonus: 1.5,
  grip: 9.5,                 // lateral velocity decay, normal driving
  driftGrip: 2.1,            // lateral decay while drifting (the slide)
  drag: 0.32,
  coastDrag: 0.85,
  driftMinSpeed: 235,
  driftTier1Seconds: 0.65,   // blue sparks -> short boost
  driftTier2Seconds: 1.35,   // orange sparks -> long boost
  kartRadius: 21,
};

// The eight racers. The player is always roster[0]; colours and stripe styles
// keep every kart readable at thumbnail size.
export const RACERS = [
  { name: 'YOU',   driver: 'Nova',  body: '#ffcf3f', accent: '#20242e', stripe: 'twin',  skill: 1.0 },
  { name: 'RUBY',  driver: 'Ruby',  body: '#e63b4e', accent: '#ffffff', stripe: 'single', skill: 0.985 },
  { name: 'AZURE', driver: 'Azul',  body: '#2e7de6', accent: '#bfe3ff', stripe: 'twin',  skill: 0.975 },
  { name: 'JADE',  driver: 'Jade',  body: '#22b573', accent: '#eafff3', stripe: 'dots',  skill: 0.965 },
  { name: 'VIOLET',driver: 'Vio',   body: '#8b4de6', accent: '#ffe45e', stripe: 'single', skill: 0.955 },
  { name: 'CORAL', driver: 'Cora',  body: '#ff7a45', accent: '#40210f', stripe: 'twin',  skill: 0.945 },
  { name: 'MINT',  driver: 'Milo',  body: '#3fd6c5', accent: '#0b3b38', stripe: 'dots',  skill: 0.935 },
  { name: 'ROSE',  driver: 'Rosa',  body: '#ff5fa2', accent: '#ffffff', stripe: 'single', skill: 0.925 },
];

// Five original items. `kind` drives items.js; colour + glyph drive the HUD slot.
export const ITEMS = {
  turbo:  { id: 'turbo',  name: 'Turbo Canister', glyph: '»', color: '#ffb02e',
            blurb: 'Instant boost burst' },
  seeker: { id: 'seeker', name: 'Seeker Orb',     glyph: '◎', color: '#ff4d6d',
            blurb: 'Homes on the kart ahead' },
  slick:  { id: 'slick',  name: 'Gum Slick',      glyph: '●', color: '#7ee63b',
            blurb: 'Drop it: rivals spin once' },
  aegis:  { id: 'aegis',  name: 'Aegis Bubble',   glyph: '◍', color: '#4dc9ff',
            blurb: 'Blocks one hit' },
  magnet: { id: 'magnet', name: 'Magnet Coil',    glyph: '∩', color: '#c792ff',
            blurb: 'Pulls you to the kart ahead' },
};

// Comeback weighting: leaders roll defence, trailers roll speed and offence.
export const ITEM_WEIGHTS_BY_POSITION = [
  { slick: 34, aegis: 30, turbo: 20, magnet: 10, seeker: 6 },   // 1st
  { slick: 26, aegis: 24, turbo: 26, magnet: 12, seeker: 12 },  // 2nd
  { slick: 18, aegis: 18, turbo: 30, magnet: 16, seeker: 18 },  // 3rd
  { slick: 12, aegis: 14, turbo: 34, magnet: 20, seeker: 20 },  // 4th
  { slick: 8,  aegis: 12, turbo: 38, magnet: 22, seeker: 20 },  // 5th
  { slick: 6,  aegis: 10, turbo: 40, magnet: 24, seeker: 20 },  // 6th
  { slick: 4,  aegis: 8,  turbo: 42, magnet: 26, seeker: 20 },  // 7th
  { slick: 4,  aegis: 8,  turbo: 44, magnet: 26, seeker: 18 },  // 8th
];

// Track layouts: closed Catmull-Rom control points (world units), a shortcut
// chord between two lap fractions, item-box rows and boost pads by lap fraction.
export const TRACKS = [
  {
    id: 'sunset-bay',
    name: 'Sunset Bay Circuit',
    tagline: 'Coastal sweepers, one brave shortcut',
    halfWidth: 92,
    scale: 1.55,
    points: [
      [-620, 560], [-700, 60], [-560, -420], [-120, -660], [420, -640],
      [760, -320], [700, 140], [380, 330], [560, 680], [80, 820], [-380, 760],
    ],
    shortcut: { from: 0.565, to: 0.685, halfWidth: 52, label: 'PIER SHORTCUT' },
    itemRows: [0.045, 0.20, 0.36, 0.52, 0.68, 0.84],
    boostPads: [{ at: 0.335, lat: 0 }, { at: 0.715, lat: -0.35 }, { at: 0.965, lat: 0.3 }],
    palette: {
      terrainA: '#1d7a6b', terrainB: '#14604f', speckle: '#2a9a7d',
      water: '#1b6fb8', sand: '#f2d492',
      asphalt: '#3a4152', asphaltEdge: '#f4f6fb', kerbA: '#e63b4e', kerbB: '#ffffff',
      line: 'rgba(255,255,255,0.55)', shortcutFill: '#c9a35f',
      tree: '#0f5c46', treeTop: '#2fbf8f', rock: '#8d99ae',
    },
  },
  {
    id: 'neon-harbor',
    name: 'Neon Harbor GP',
    tagline: 'Night docks, tight hairpin, dockyard cut',
    halfWidth: 86,
    scale: 1.55,
    points: [
      [-560, 620], [-760, 180], [-640, -300], [-240, -560], [180, -420],
      [330, -700], [760, -560], [820, -60], [460, 260], [700, 640],
      [220, 800], [-240, 700],
    ],
    shortcut: { from: 0.40, to: 0.515, halfWidth: 48, label: 'DOCKYARD CUT' },
    itemRows: [0.08, 0.24, 0.41, 0.58, 0.75, 0.90],
    boostPads: [{ at: 0.30, lat: 0.3 }, { at: 0.66, lat: 0 }, { at: 0.94, lat: -0.3 }],
    palette: {
      terrainA: '#232946', terrainB: '#181d33', speckle: '#2e3763',
      water: '#123a6b', sand: '#3c4a7a',
      asphalt: '#2b3044', asphaltEdge: '#37e0ff', kerbA: '#ff2e88', kerbB: '#f4f6fb',
      line: 'rgba(120,240,255,0.6)', shortcutFill: '#5a4a8a',
      tree: '#173a5e', treeTop: '#1f7a8c', rock: '#5a6a94',
    },
  },
];

export const CONTROLS_LINE =
  'WASD / Arrows drive · SHIFT drift · E or Click item · P pause · R restart · 1/2 track · M mute';
