import { describe, expect, it } from 'vitest';
import { calculateAssessment } from '../src/grade';

describe('GradePilot assessment calculations', () => {
  it('calculates Mode A CAT totals', () => {
    expect(calculateAssessment('MODE_A', 12, 13, 50).normalizedCat).toBe(25);
  });

  it('normalizes Mode B CAT totals', () => {
    expect(calculateAssessment('MODE_B', 24, 26, 50).normalizedCat).toBe(25);
  });

  it('handles minimum marks', () => {
    expect(calculateAssessment('MODE_A', 0, 0, 0)).toEqual({ normalizedCat: 0, overall: 0, grade: 'F' });
  });

  it('handles maximum marks', () => {
    expect(calculateAssessment('MODE_A', 15, 15, 70)).toEqual({ normalizedCat: 30, overall: 100, grade: 'A' });
  });

  it('validates CAT mode A upper limits', () => {
    expect(() => calculateAssessment('MODE_A', 16, 0, 0)).toThrow();
  });

  it('validates CAT mode B upper limits', () => {
    expect(() => calculateAssessment('MODE_B', 31, 0, 0)).toThrow();
  });

  it('rejects negative CAT marks', () => {
    expect(() => calculateAssessment('MODE_A', -1, 0, 0)).toThrow();
  });

  it('rejects examination marks above 70', () => {
    expect(() => calculateAssessment('MODE_A', 15, 15, 71)).toThrow();
  });

  it.each([
    [70, 'A'], [69.99, 'B'], [60, 'B'], [59.99, 'C'],
    [50, 'C'], [49.99, 'D'], [40, 'D'], [39.99, 'F'], [0, 'F']
  ])('assigns the correct boundary grade at %s', (overall, grade) => {
    const result = calculateAssessment('MODE_A', 0, 0, Number(overall));
    expect(result.grade).toBe(grade);
  });
});
