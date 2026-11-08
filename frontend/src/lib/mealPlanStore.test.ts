import { describe, it, expect, beforeEach } from 'vitest';
import { localDateStr, addToMealPlan, getMealPlan, removeFromMealPlan } from './mealPlanStore';

beforeEach(() => {
  localStorage.clear();
});

describe('localDateStr', () => {
  it('formats using local date parts, zero padded', () => {
    expect(localDateStr(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDateStr(new Date(2026, 10, 8, 0, 1))).toBe('2026-11-08');
  });
});

describe('meal plan', () => {
  it('adds entries to the same day and removes by index', () => {
    addToMealPlan('2026-11-08', { recipeId: 'a', recipeName: 'A', meal: 'dinner' });
    addToMealPlan('2026-11-08', { recipeId: 'b', recipeName: 'B', meal: 'lunch' });
    expect(getMealPlan()).toHaveLength(1);
    expect(getMealPlan()[0].entries).toHaveLength(2);

    removeFromMealPlan('2026-11-08', 0);
    expect(getMealPlan()[0].entries.map(e => e.recipeId)).toEqual(['b']);

    removeFromMealPlan('2026-11-08', 0);
    expect(getMealPlan()).toHaveLength(0);
  });
});
