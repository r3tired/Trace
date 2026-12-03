import { z } from 'zod';

export const DEFAULT_INVESTIGATION_LIMITS = {
  maxDepth: 2,
  maxEntities: 100,
} as const;

export const InvestigationLimitsSchema = z
  .object({
    maxDepth: z.number().int().min(1).max(4),
    maxEntities: z.number().int().min(50).max(1000),
  })
  .strict();

export type InvestigationLimits = z.infer<typeof InvestigationLimitsSchema>;
