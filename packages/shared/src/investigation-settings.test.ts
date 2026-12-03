import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INVESTIGATION_LIMITS,
  InvestigationLimitsSchema,
} from './investigation-settings.js';

describe('investigation limits', () => {
  it('accepts defaults and both supported range boundaries', () => {
    expect(
      InvestigationLimitsSchema.parse(DEFAULT_INVESTIGATION_LIMITS),
    ).toEqual({ maxDepth: 2, maxEntities: 100 });
    expect(
      InvestigationLimitsSchema.parse({ maxDepth: 1, maxEntities: 50 }),
    ).toEqual({ maxDepth: 1, maxEntities: 50 });
    expect(
      InvestigationLimitsSchema.parse({ maxDepth: 4, maxEntities: 1000 }),
    ).toEqual({ maxDepth: 4, maxEntities: 1000 });
  });

  it('rejects values outside the supported ranges and non-integers', () => {
    for (const value of [
      { maxDepth: 0, maxEntities: 100 },
      { maxDepth: 5, maxEntities: 100 },
      { maxDepth: 2.5, maxEntities: 100 },
      { maxDepth: 2, maxEntities: 49 },
      { maxDepth: 2, maxEntities: 1001 },
      { maxDepth: 2, maxEntities: 100.5 },
    ]) {
      expect(InvestigationLimitsSchema.safeParse(value).success).toBe(false);
    }
  });
});
