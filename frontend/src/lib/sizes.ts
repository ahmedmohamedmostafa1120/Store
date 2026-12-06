/** Men's sizing. The backend stores US and EU; UK and CM are derived with Nike's men's chart. */
export type SizeSystem = 'US' | 'UK' | 'EU' | 'CM';
export const sizeSystems: SizeSystem[] = ['US', 'UK', 'EU', 'CM'];

const US_TO_EU: Record<string, number> = {
  '4': 36, '4.5': 36.5, '5': 37.5, '5.5': 38, '6': 38.5, '6.5': 39, '7': 40, '7.5': 40.5, '8': 41, '8.5': 42,
  '9': 42.5, '9.5': 43, '10': 44, '10.5': 44.5, '11': 45, '11.5': 45.5, '12': 46, '12.5': 47, '13': 47.5,
  '14': 48.5, '15': 49.5,
};

/** The size run shown in filters and preferences. */
export const US_SIZE_RUN = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 14, 15];

export const fmtSize = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function usToEu(us: number): number {
  return US_TO_EU[String(us)] ?? Math.round((us + 33) * 2) / 2;
}

export function convertSize(us: number, system: SizeSystem, eu?: number): string {
  switch (system) {
    case 'US':
      return fmtSize(us);
    case 'UK':
      return fmtSize(us - 1);
    case 'EU':
      return fmtSize(eu ?? usToEu(us));
    case 'CM':
      return fmtSize(us + 18);
  }
}

export const sizeLabel = (us: number, system: SizeSystem, eu?: number) => `${system} ${convertSize(us, system, eu)}`;
