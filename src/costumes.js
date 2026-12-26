// Character costumes available in the pre-spawn lobby and in Costume View.

export const DEFAULT_COSTUME_ID = 'explorer';

export const COSTUMES = [
  {
    id: 'explorer',
    name: 'Trailblazer',
    tagline: 'A weathered adventurer built for long journeys.',
    palette: {
      skin: 0xd8a47a,
      hair: 0x54351f,
      shirt: 0x3f7d4f,
      shirtDark: 0x2c5b3a,
      sleeves: 0x376f46,
      pants: 0x6f6046,
      boots: 0x3a2919,
      accent: 0xe0ad4e,
      cape: 0x7a4a2b,
    },
    accessory: 'scarf',
    swatches: ['#3f7d4f', '#6f6046', '#e0ad4e'],
  },
  {
    id: 'knight',
    name: 'Iron Guard',
    tagline: 'Polished plate armor with a crimson cape and plume.',
    palette: {
      skin: 0xe0b08a,
      hair: 0x3a2a1c,
      shirt: 0xaab4c2,
      shirtDark: 0x7a8595,
      sleeves: 0x949fad,
      pants: 0x4b5260,
      boots: 0x2d3038,
      accent: 0xd94b4b,
      cape: 0xb73535,
    },
    accessory: 'helmet',
    swatches: ['#aab4c2', '#4b5260', '#d94b4b'],
  },
  {
    id: 'wizard',
    name: 'Star Sage',
    tagline: 'A pointed cosmic hat and a teal-trimmed robe.',
    palette: {
      skin: 0xe6bb98,
      hair: 0xa8b4cc,
      shirt: 0x56328f,
      shirtDark: 0x3b2168,
      sleeves: 0x4a2b7d,
      pants: 0x2c1e50,
      boots: 0x1b1532,
      accent: 0x44d7c9,
      cape: 0x2a1751,
    },
    accessory: 'wizardHat',
    swatches: ['#56328f', '#44d7c9', '#2a1751'],
  },
  {
    id: 'builder',
    name: 'Site Chief',
    tagline: 'High-visibility overalls and a bright hard hat.',
    palette: {
      skin: 0xc78e63,
      hair: 0x2b2119,
      shirt: 0x3d6da8,
      shirtDark: 0x2e5483,
      sleeves: 0xe07b2f,
      pants: 0x355f8c,
      boots: 0x5a3a22,
      accent: 0xf5d547,
      cape: 0x000000,
    },
    accessory: 'hardHat',
    swatches: ['#3d6da8', '#e07b2f', '#f5d547'],
  },
];

export function isCostumeId(id) {
  return COSTUMES.some((c) => c.id === id);
}

export function getCostume(id) {
  return COSTUMES.find((c) => c.id === id) || COSTUMES[0];
}

export function cycleCostume(id, step = 1) {
  const index = COSTUMES.findIndex((c) => c.id === id);
  const start = index < 0 ? 0 : index;
  const next = (start + step + COSTUMES.length * 100) % COSTUMES.length;
  return COSTUMES[next].id;
}

export function cssHex(value) {
  return `#${Number(value).toString(16).padStart(6, '0')}`;
}
