import { create } from 'zustand';
import type { ProgressEvent } from '@trace/core';

interface WorkspaceState {
  readonly selectedCaseId: string | null;
  readonly selectedEntityId: string | null;
  readonly progress: ProgressEvent[];
  readonly isInvestigating: boolean;
  readonly selectCase: (caseId: string | null) => void;
  readonly selectEntity: (entityId: string | null) => void;
  readonly clearProgress: () => void;
  readonly addProgress: (event: ProgressEvent) => void;
  readonly setIsInvestigating: (isInvestigating: boolean) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  selectedCaseId: null,
  selectedEntityId: null,
  progress: [],
  isInvestigating: false,
  selectCase: (selectedCaseId) =>
    set({ selectedCaseId, selectedEntityId: null }),
  selectEntity: (selectedEntityId) => set({ selectedEntityId }),
  clearProgress: () => set({ progress: [] }),
  addProgress: (event) =>
    set((state) => ({ progress: [...state.progress, event] })),
  setIsInvestigating: (isInvestigating) => set({ isInvestigating }),
}));
