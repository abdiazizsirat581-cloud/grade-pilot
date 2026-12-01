export type CatMode = 'MODE_A' | 'MODE_B';

export interface GradingRule {
  grade: string;
  minimum: number;
  maximum: number;
}

export const DEFAULT_RULES: GradingRule[] = [
  { grade: 'A', minimum: 70, maximum: 100 },
  { grade: 'B', minimum: 60, maximum: 69.999 },
  { grade: 'C', minimum: 50, maximum: 59.999 },
  { grade: 'D', minimum: 40, maximum: 49.999 },
  { grade: 'F', minimum: 0, maximum: 39.999 }
];

export function validateMark(value: unknown, maximum: number, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a number`);
  }
  if (value < 0 || value > maximum) {
    throw new Error(`${label} must be between 0 and ${maximum}`);
  }
}

export function calculateAssessment(
  catMode: CatMode,
  cat1: number,
  cat2: number,
  examination: number,
  rules: GradingRule[] = DEFAULT_RULES
) {
  if (catMode !== 'MODE_A' && catMode !== 'MODE_B') throw new Error('Invalid CAT marking mode');
  validateMark(cat1, catMode === 'MODE_A' ? 15 : 30, 'CAT 1');
  validateMark(cat2, catMode === 'MODE_A' ? 15 : 30, 'CAT 2');
  validateMark(examination, 70, 'Examination mark');

  const normalizedCat = catMode === 'MODE_A' ? cat1 + cat2 : (cat1 + cat2) / 2;
  if (normalizedCat < 0 || normalizedCat > 30) throw new Error('CAT total must be between 0 and 30');
  const overall = Number((normalizedCat + examination).toFixed(4));
  const rule = [...rules]
    .sort((a, b) => b.minimum - a.minimum)
    .find((item) => overall >= item.minimum && overall <= item.maximum);

  return { normalizedCat: Number(normalizedCat.toFixed(4)), overall, grade: rule?.grade ?? 'F' };
}
