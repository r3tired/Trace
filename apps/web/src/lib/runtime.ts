import { createInvestigationService } from '@trace/app';
import {
  CasesRepository,
  GraphRepository,
  TraceDatabase,
} from '@trace/storage';

export const database = new TraceDatabase();
export const casesRepository = new CasesRepository(database);
export const graphRepository = new GraphRepository(database);
export const investigationService = createInvestigationService({ database });
