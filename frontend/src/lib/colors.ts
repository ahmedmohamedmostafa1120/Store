/**
 * Colorway parsing. Colorways arrive as strings like "Varsity Red/Black/Sail/Muslin";
 * we map the words to a color family (for the swatch filter) and a hex (for swatches
 * and the generated studio renders).
 */
export type ColorFamily = 'black' | 'white' | 'grey' | 'red' | 'blue' | 'green' | 'brown' | 'orange' | 'yellow' | 'pink' | 'purple';

export const colorFamilies: { id: ColorFamily; label: string; hex: string }[] = [
  { id: 'black', label: 'Black', hex: '#111111' },
  { id: 'white', label: 'White', hex: '#FFFFFF' },
  { id: 'grey', label: 'Grey', hex: '#9CA3AF' },
  { id: 'red', label: 'Red', hex: '#B91C1C' },
  { id: 'blue', label: 'Blue', hex: '#1D4ED8' },
  { id: 'green', label: 'Green', hex: '#15803D' },
  { id: 'brown', label: 'Brown / Gum', hex: '#A16207' },
  { id: 'orange', label: 'Orange', hex: '#EA580C' },
  { id: 'yellow', label: 'Yellow', hex: '#EAB308' },
  { id: 'pink', label: 'Pink', hex: '#EC4899' },
  { id: 'purple', label: 'Purple', hex: '#7E22CE' },
];

/** Longest phrases first so "cool grey" wins over "grey". */
const dictionary: [string, ColorFamily, string][] = [
  ['varsity red', 'red', '#B4202E'],
  ['university red', 'red', '#C8102E'],
  ['radiant red', 'red', '#E0303A'],
  ['infrared', 'red', '#F2304A'],
  ['fire red', 'red', '#D2232A'],
  ['cool grey', 'grey', '#A3A6AA'],
  ['wolf grey', 'grey', '#B5B7BA'],
  ['clear granite', 'grey', '#C9C7C2'],
  ['rain cloud', 'grey', '#B9BBBE'],
  ['castlerock', 'grey', '#7E8084'],
  ['pure silver', 'grey', '#C7CACE'],
  ['metallic silver', 'grey', '#BFC3C7'],
  ['off noir', 'black', '#2A2A2C'],
  ['core black', 'black', '#141414'],
  ['cloud white', 'white', '#F6F6F4'],
  ['summit white', 'white', '#F4F3EF'],
  ['bliss blue', 'blue', '#9EC5E8'],
  ['university blue', 'blue', '#8EB8E5'],
  ['royal blue', 'blue', '#1F4FB8'],
  ['game royal', 'blue', '#2348A8'],
  ['pine green', 'green', '#1E5B3C'],
  ['light bone', 'white', '#E9E2D2'],
  ['egret', 'white', '#EFE9DB'],
  ['sail', 'white', '#EFE8D8'],
  ['muslin', 'brown', '#DCCDAF'],
  ['cream', 'white', '#EEE5CF'],
  ['bone', 'white', '#E6DFCF'],
  ['onyx', 'black', '#1C1C1E'],
  ['black', 'black', '#151515'],
  ['white', 'white', '#F7F7F7'],
  ['grey', 'grey', '#9CA0A6'],
  ['gray', 'grey', '#9CA0A6'],
  ['silver', 'grey', '#C2C5C9'],
  ['red', 'red', '#C8102E'],
  ['crimson', 'red', '#B3122E'],
  ['navy', 'blue', '#1C2A48'],
  ['blue', 'blue', '#2563EB'],
  ['royal', 'blue', '#1F4FB8'],
  ['green', 'green', '#2E7D4F'],
  ['olive', 'green', '#5B6236'],
  ['gum', 'brown', '#B9834A'],
  ['tan', 'brown', '#C8A273'],
  ['brown', 'brown', '#6B4A2E'],
  ['wheat', 'brown', '#D6A85C'],
  ['orange', 'orange', '#EA580C'],
  ['yellow', 'yellow', '#EAB308'],
  ['gold', 'yellow', '#C9A227'],
  ['pink', 'pink', '#EC8DB4'],
  ['purple', 'purple', '#6D28D9'],
];

export type ParsedColor = { family: ColorFamily; hex: string };

export function parseColorway(colorway: string): ParsedColor[] {
  const out: ParsedColor[] = [];
  for (const part of colorway.toLowerCase().split('/')) {
    const hit = dictionary.find(([word]) => part.includes(word));
    if (hit) out.push({ family: hit[1], hex: hit[2] });
  }
  return out.length ? out : [{ family: 'grey', hex: '#9CA0A6' }];
}

export function colorFamiliesOf(colorway: string): ColorFamily[] {
  return [...new Set(parseColorway(colorway).map((c) => c.family))];
}

export function familyHex(family: string): string {
  return colorFamilies.find((c) => c.id === family)?.hex ?? '#9CA3AF';
}
