// Static game data: tools, jobs, crew, cosmetics, ranks, tower milestones.
import { SKIN_TONES, HAIR_COLORS } from '../models/characters.js';

export const TOOLS = {
  nailgun: { name: 'Nail Gun', charges: null, action: 'NAIL', color: '#f6b812' },
  hammer: { name: 'Sledgehammer', charges: null, action: 'SMASH', color: '#9aa3ae' },
  plunger: { name: 'Plunger Gun', charges: 4, action: 'YANK', color: '#2fb3a8' },
  grapple: { name: 'Grapple Gun', charges: 3, action: 'GRAPPLE', color: '#ff7a1a' },
  balloon: { name: 'Balloon Pump', charges: 3, action: 'INFLATE', color: '#ff5fa8' },
  dynamite: { name: 'Dynamite', charges: 2, action: 'THROW', color: '#e3304a' },
  spring: { name: 'Spring Pad', charges: 2, action: 'PLACE', color: '#ffde3b' },
};

export const DISTRICTS = [
  { id: 'brickside', name: 'Brickside', theme: 'brickside', color: '#e2603f' },
  { id: 'steel', name: 'Steel Heights', theme: 'steel', color: '#3f8fe0' },
  { id: 'sunset', name: 'Sunset Docks', theme: 'sunset', color: '#ff9a4a' },
  { id: 'storm', name: 'Storm Spire', theme: 'storm', color: '#7b5cff' },
];

const J = (id, name, district, target, segs, par) => ({ id, name, district, target, segs, par });
export const JOBS = [
  J(1, 'First Day on the Job', 0, 'HOTEL', ['gap:0', 'boards:0', 'climb:0'], 150),
  J(2, 'Pizza Rush', 0, 'PIZZA', ['gap:1', 'climb:1', 'traffic:0', 'gap:1'], 210),
  J(3, 'Kaboom Delivery', 0, 'BANK', ['wall:0', 'gap:1', 'boards:1', 'wall:1'], 220),
  J(4, 'Up, Up and Away', 0, 'BAKERY', ['balloon:0', 'gap:2', 'balloon:1', 'climb:1'], 230),
  J(5, 'Pull That Lever', 0, 'CINEMA', ['drawbridge:0', 'gap:2', 'plate:0', 'traffic:1'], 260),
  J(6, 'Brickside Big Job', 0, 'TOWN HALL', ['traffic:1', 'wall:1', 'girder:0', 'gap:2', 'climb:2'], 320),
  J(7, 'Glass Act', 1, 'OFFICE', ['grapple:0', 'gap:2', 'lift:0'], 230),
  J(8, 'Girder Gauntlet', 1, 'TOWER', ['girder:1', 'climb:2', 'girder:1', 'gap:3'], 280),
  J(9, 'Crane Game', 1, 'MALL', ['crane:0', 'boards:1', 'crane:1'], 260),
  J(10, 'Power Trip', 1, 'STUDIO', ['lift:1', 'grapple:1', 'spring:0', 'gap:3'], 300),
  J(11, 'Rush Hour', 1, 'MUSEUM', ['traffic:2', 'gap:3', 'traffic:2', 'balloon:2'], 300),
  J(12, 'Sky High Showdown', 1, 'SKY BAR', ['grapple:1', 'girder:2', 'lift:1', 'crane:1', 'climb:3'], 380),
  J(13, 'Dockside Drop', 2, 'DINER', ['spring:1', 'gap:3', 'wall:2'], 240),
  J(14, 'Container Climb', 2, 'ARCADE', ['climb:3', 'plate:1', 'grapple:2', 'gap:3'], 300),
  J(15, 'Golden Hour', 2, 'SPA', ['balloon:2', 'drawbridge:1', 'girder:2', 'spring:1'], 320),
  J(16, 'Boom Town', 2, 'BOWLING', ['wall:2', 'crane:2', 'wall:2', 'traffic:3'], 330),
  J(17, 'Harbor Hustle', 2, 'AQUARIUM', ['lift:2', 'gap:4', 'plate:1', 'grapple:2', 'balloon:2'], 380),
  J(18, 'Sunset Spectacular', 2, 'LIGHTHOUSE', ['traffic:3', 'spring:2', 'crane:2', 'girder:3', 'gap:4', 'climb:3'], 440),
  J(19, 'Thunder Shift', 3, 'RADIO', ['gap:4', 'lift:2', 'grapple:3'], 280),
  J(20, 'Zap Attack', 3, 'ARENA', ['girder:3', 'wall:3', 'drawbridge:2', 'spring:2'], 340),
  J(21, 'Night Crane', 3, 'THEATER', ['crane:3', 'balloon:3', 'gap:4', 'traffic:4'], 360),
  J(22, 'Rain Check', 3, 'STADIUM', ['plate:2', 'grapple:3', 'girder:3', 'climb:4', 'gap:5'], 400),
  J(23, 'Lightning Rod', 3, 'OBSERVATORY', ['lift:3', 'spring:3', 'wall:3', 'crane:3', 'balloon:3'], 440),
  J(24, 'The Spire', 3, 'THE SPIRE', ['traffic:4', 'girder:4', 'grapple:4', 'gap:5', 'lift:3', 'climb:4'], 520),
];

export const OVERTIME_TARGETS = ['DONUTS', 'GYM', 'LIBRARY', 'TACOS', 'LAUNDRY', 'NOODLES', 'BARBER', 'FLOWERS', 'BURGERS', 'POOL', 'ZOO', 'CAFE', 'TOYS', 'SUSHI'];
export const SEGMENT_POOL = ['gap', 'climb', 'boards', 'wall', 'balloon', 'grapple', 'traffic', 'girder', 'crane', 'lift', 'drawbridge', 'spring', 'plate'];
export const MODIFIERS = [
  { id: 'windy', name: 'Windy Day', desc: 'Gusts push you around. +25% pay', pay: 1.25 },
  { id: 'lowgrav', name: 'Moon Boots', desc: 'Floaty low gravity. +10% pay', pay: 1.1 },
  { id: 'rush', name: 'Rush Job', desc: 'Par time is shorter. +30% pay', pay: 1.3 },
  { id: 'pigeons', name: 'Pigeon Party', desc: 'Way more pigeons. +20% pay', pay: 1.2 },
  { id: 'butter', name: 'Butterfingers', desc: 'Held items wobble. +25% pay', pay: 1.25 },
];

const L = (o) => ({ body: 'regular', skin: SKIN_TONES[1], hair: HAIR_COLORS[0], outfit: 'hivis_orange', hat: 'hardhat', eyes: 'round', stache: 'none', ...o });
export const CREW = [
  { id: 'bob', name: 'Bob', perk: 'Always happy to help. Catches you when you fall.', perkId: null, cost: 0, look: L({ hat: 'hardhat', stache: 'handlebar', skin: SKIN_TONES[1], hair: HAIR_COLORS[0], outfit: 'hivis_orange' }) },
  { id: 'rosa', name: 'Rosa', perk: '+1 Hard Hat (extra life) every job', perkId: 'life', cost: 500, look: L({ hat: 'cone', skin: SKIN_TONES[3], hair: HAIR_COLORS[1], outfit: 'hivis_yellow', eyes: 'round' }) },
  { id: 'bruno', name: 'Big Bruno', perk: 'Hammer hits 60% harder, throws go farther', perkId: 'strong', cost: 900, milestone: 10, look: L({ body: 'chunky', hat: 'beanie', skin: SKIN_TONES[4], hair: HAIR_COLORS[1], outfit: 'plaid', stache: 'walrus' }) },
  { id: 'pearl', name: 'Nana Pearl', perk: '+1 Balloon Pump charge', perkId: 'balloon', cost: 1300, look: L({ hat: 'bucket', skin: SKIN_TONES[0], hair: HAIR_COLORS[4], outfit: 'pink', eyes: 'glasses' }) },
  { id: 'sparky', name: 'Sparky', perk: 'Shrugs off one zap or explosion per job', perkId: 'shield', cost: 1800, milestone: 30, look: L({ body: 'lanky', hat: 'hardhat_white', skin: SKIN_TONES[2], hair: HAIR_COLORS[3], outfit: 'overalls', eyes: 'goggles' }) },
  { id: 'tex', name: 'Tex', perk: '+1 Grapple and Plunger charge', perkId: 'grapple', cost: 2300, look: L({ hat: 'cowboy', skin: SKIN_TONES[2], hair: HAIR_COLORS[5], outfit: 'green_team', stache: 'chevron' }) },
  { id: 'dyna', name: 'Lil Dyna', perk: '+1 Dynamite and Spring Pad charge', perkId: 'boom', cost: 2800, look: L({ hat: 'headphones', skin: SKIN_TONES[5], hair: HAIR_COLORS[1], outfit: 'hivis_orange', eyes: 'shades' }) },
  { id: 'rivet', name: 'Prof. Rivet', perk: '+25% cash from every job', perkId: 'cash', cost: 3600, milestone: 70, look: L({ body: 'lanky', hat: 'tophat', skin: SKIN_TONES[0], hair: HAIR_COLORS[4], outfit: 'tux', eyes: 'glasses', stache: 'handlebar' }) },
  { id: 'gus', name: 'Golden Gus', perk: '+50% cash and the respect of the whole city', perkId: 'gold', cost: null, milestone: 100, look: L({ body: 'chunky', hat: 'hardhat_gold', skin: SKIN_TONES[1], hair: HAIR_COLORS[2], outfit: 'golden', stache: 'beard' }) },
];

// Cosmetics: price null = milestone/locked reward only, 0 = free
export const COSMETICS = {
  hat: [
    ['hardhat', 'Hard Hat', 0], ['cap', 'Ball Cap', 0], ['beanie', 'Beanie', 150], ['hardhat_white', 'Boss Hat', 250],
    ['cone', 'Traffic Cone', null, 5], ['bucket', 'Bucket Hat', 300], ['beret', 'Beret', 350], ['cowboy', 'Cowboy', 450],
    ['headphones', 'DJ Phones', 500], ['tophat', 'Top Hat', 600], ['chef', 'Chef', 650], ['pot', 'Cooking Pot', 400],
    ['fez', 'Fez', 550], ['party', 'Party Hat', 700], ['pirate', 'Captain', 800], ['sombrero', 'Sombrero', 900],
    ['viking', 'Viking', null, 20], ['crown', 'Crown', null, 50], ['propeller', 'Propeller', null, 60], ['hardhat_gold', 'Golden Hat', null, 90],
    ['none', 'No Hat', 0],
  ],
  eyes: [['round', 'Googly', 0], ['glasses', 'Specs', 200], ['shades', 'Shades', 400], ['goggles', 'Goggles', 500]],
  stache: [['none', 'Clean', 0], ['handlebar', 'Handlebar', 150], ['chevron', 'Chevron', 200], ['walrus', 'Walrus', 300], ['goatee', 'Goatee', 250], ['beard', 'Big Beard', 500]],
  outfit: [
    ['hivis_orange', 'Hi-Vis Orange', 0], ['hivis_yellow', 'Hi-Vis Yellow', 0], ['overalls', 'Overalls', 300], ['green_team', 'Site Green', 350],
    ['plaid', 'Lumber Red', 400], ['inspector', 'Inspector', 600], ['pink', 'Bubblegum', null, 15], ['tux', 'Fancy Tux', null, 40],
    ['astro', 'Space Cadet', null, 80], ['golden', 'Golden Legend', null, 100],
  ],
  skin: SKIN_TONES.map((c, i) => [c, 'Tone ' + (i + 1), 0]),
  body: [['regular', 'Regular', 0], ['chunky', 'Chunky', 0], ['lanky', 'Lanky', 0]],
};

export const RANKS = ['Intern', 'Apprentice', 'Helper', 'Hammer Hand', 'Nail Ninja', 'Plank Pro', 'Beam Boss', 'Site Star', 'Foreman', 'Head Foreman', 'Chief Builder', 'Sky Walker', 'Tower Titan', 'Legend'];
export function xpForRank(r) { return 120 * r + 40 * r * r; }
export function rankFromXp(xp) {
  let r = 0;
  while (xpForRank(r + 1) <= xp) r++;
  return r;
}
export function rankName(r) { return r < RANKS.length ? RANKS[r] : 'Legend ' + (r - RANKS.length + 2); }

export const TOWER_GOAL = 100;
export const MILESTONES = [
  { floor: 5, type: 'hat', id: 'cone', label: 'Traffic Cone Hat' },
  { floor: 10, type: 'crew', id: 'bruno', label: 'Crew: Big Bruno' },
  { floor: 15, type: 'outfit', id: 'pink', label: 'Bubblegum Outfit' },
  { floor: 20, type: 'hat', id: 'viking', label: 'Viking Helmet' },
  { floor: 25, type: 'cash', id: 1000, label: '$1,000 Bonus' },
  { floor: 30, type: 'crew', id: 'sparky', label: 'Crew: Sparky' },
  { floor: 40, type: 'outfit', id: 'tux', label: 'Fancy Tux' },
  { floor: 50, type: 'hat', id: 'crown', label: 'Royal Crown' },
  { floor: 60, type: 'hat', id: 'propeller', label: 'Propeller Cap' },
  { floor: 70, type: 'crew', id: 'rivet', label: 'Crew: Prof. Rivet' },
  { floor: 80, type: 'outfit', id: 'astro', label: 'Space Cadet Suit' },
  { floor: 90, type: 'hat', id: 'hardhat_gold', label: 'Golden Hard Hat' },
  { floor: 100, type: 'crew', id: 'gus', label: 'Golden Gus + Golden Legend Suit' },
];

export const UPGRADES = [
  { id: 'nailrate', name: 'Rapid Nailer', desc: 'Nail Gun fires 40% faster', cost: 400 },
  { id: 'reach', name: 'Long Arms', desc: 'Grab and nail from farther away', cost: 500 },
  { id: 'boots', name: 'Bouncy Boots', desc: 'Jump 15% higher', cost: 800 },
  { id: 'balloon1', name: 'Extra Balloon', desc: '+1 Balloon Pump charge', cost: 600 },
  { id: 'grapple1', name: 'Spare Hook', desc: '+1 Grapple Gun charge', cost: 700 },
  { id: 'helmet', name: 'Padded Helmet', desc: 'Take 30% less fall damage', cost: 900 },
  { id: 'magnet', name: 'Bolt Magnet', desc: 'Golden bolts fly to you from farther', cost: 650 },
  { id: 'lives', name: 'Spare Hard Hat', desc: '+1 life every job', cost: 1500 },
];

export const CREW_LINES = {
  idle: ['Is this even legal?', 'Safety third!', 'Who ordered all these planks?', 'I love the smell of sawdust.', 'My mom thinks I\'m a dentist.', 'Nice weather for falling.', 'Hold my sandwich.', 'I measured twice. Cut zero times.', 'Lunch soon?', 'Don\'t look down. I looked down.'],
  cheer: ['Nailed it!', 'Woohoo!', 'Look at us go!', 'Teamwork!', 'Promotion incoming!', 'Beautiful work!'],
  death: ['Ooof. Balloon time!', 'Walk it off!', 'I\'ll get the balloon!', 'That looked expensive.', 'Again! Again!', 'Ouch. Classic.'],
  hit: ['HEY!', 'Ow ow ow!', 'Not the face!', 'Rude!', 'I\'m telling the foreman!'],
  wait: ['Build me a bridge!', 'I\'ll wait here...', 'You go first, boss.', 'I\'m not jumping that.'],
  fall: ['Waaaaah!', 'Not againnn!', 'Catch meee!'],
};
