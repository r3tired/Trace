import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Entity, EntityType } from '@trace/shared';
import { ENTITY_TYPES } from '@trace/shared';
import type { CaseRecord } from '@trace/storage';
import { useEffect, useState, type FormEvent } from 'react';
import { EntityDetails } from './components/EntityDetails.js';
import { ProgressFeed } from './components/ProgressFeed.js';
import { ResultsTable } from './components/ResultsTable.js';
import {
  casesRepository,
  graphRepository,
  investigationService,
} from './lib/runtime.js';
import { createSeedEntity } from './lib/targets.js';
import { useWorkspaceStore } from './store/useWorkspaceStore.js';

const typeLabels: Record<EntityType, string> = {
  domain: 'Domain',
  ip: 'IP address',
  email: 'Email',
  username: 'Username',
  url: 'URL',
  org: 'Organization',
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function formatUpdatedAt(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
  }).format(timestamp);
}

export function App(): React.JSX.Element {
  const queryClient = useQueryClient();
  const selectedCaseId = useWorkspaceStore((state) => state.selectedCaseId);
  const selectedEntityId = useWorkspaceStore((state) => state.selectedEntityId);
  const progress = useWorkspaceStore((state) => state.progress);
  const isInvestigating = useWorkspaceStore((state) => state.isInvestigating);
  const selectCase = useWorkspaceStore((state) => state.selectCase);
  const selectEntity = useWorkspaceStore((state) => state.selectEntity);
  const clearProgress = useWorkspaceStore((state) => state.clearProgress);
  const addProgress = useWorkspaceStore((state) => state.addProgress);
  const setIsInvestigating = useWorkspaceStore(
    (state) => state.setIsInvestigating,
  );
  const [targetValue, setTargetValue] = useState('');
  const [targetType, setTargetType] = useState<EntityType>('domain');
  const [caseName, setCaseName] = useState('');
  const [showCaseForm, setShowCaseForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const casesQuery = useQuery({
    queryKey: ['cases'],
    queryFn: () => casesRepository.list(),
  });
  const graphQuery = useQuery({
    queryKey: ['graph', selectedCaseId],
    queryFn: () =>
      selectedCaseId === null
        ? Promise.resolve({ entities: [], relations: [] })
        : graphRepository.get(selectedCaseId),
    enabled: selectedCaseId !== null,
  });
  const createCaseMutation = useMutation({
    mutationFn: (name: string) => casesRepository.create(name),
    onSuccess: async (createdCase) => {
      selectCase(createdCase.id);
      setShowCaseForm(false);
      setCaseName('');
      await queryClient.invalidateQueries({ queryKey: ['cases'] });
    },
  });

  const cases = casesQuery.data ?? [];
  const selectedCase = cases.find((item) => item.id === selectedCaseId);
  const entities = graphQuery.data?.entities ?? [];
  const relations = graphQuery.data?.relations ?? [];
  const selectedEntity = entities.find(
    (entity) => entity.id === selectedEntityId,
  );

  useEffect(() => {
    if (selectedCaseId === null && cases.length > 0) {
      selectCase(cases[0]?.id ?? null);
    }
  }, [cases, selectedCaseId, selectCase]);

  async function handleCreateCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await createCaseMutation.mutateAsync(caseName);
    } catch (error) {
      setFormError(errorText(error));
    }
  }

  async function handleInvestigation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    let seed: Entity;
    try {
      seed = createSeedEntity(targetType, targetValue);
    } catch (error) {
      setFormError(errorText(error));
      return;
    }

    setIsInvestigating(true);
    clearProgress();
    try {
      let caseId = selectedCaseId;
      if (caseId === null) {
        const createdCase = await casesRepository.create(
          `Investigation: ${seed.value}`,
        );
        caseId = createdCase.id;
        selectCase(caseId);
        await queryClient.invalidateQueries({ queryKey: ['cases'] });
      }

      const existing = (await graphRepository.get(caseId)).entities.find(
        (entity) => entity.type === seed.type && entity.value === seed.value,
      );
      if (existing !== undefined) {
        seed = existing;
      }
      selectEntity(seed.id);

      await investigationService.runInvestigation(caseId, seed, {
        onProgress: addProgress,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['graph', caseId] }),
        queryClient.invalidateQueries({ queryKey: ['cases'] }),
      ]);
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setIsInvestigating(false);
    }
  }

  function chooseCase(caseRecord: CaseRecord) {
    selectCase(caseRecord.id);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">T</div>
          <div>
            <h1>Trace</h1>
            <span>PASSIVE RESEARCH</span>
          </div>
        </div>

        <div className="case-section-heading">
          <div>
            <p className="eyebrow">Workspace</p>
            <h2>Cases</h2>
          </div>
          <button
            aria-label="Create case"
            className="icon-button"
            onClick={() => {
              setShowCaseForm((current) => !current);
              setFormError(null);
            }}
            type="button"
          >
            +
          </button>
        </div>

        {showCaseForm ? (
          <form
            className="new-case-form"
            onSubmit={(event) => void handleCreateCase(event)}
          >
            <label className="sr-only" htmlFor="case-name">
              Case name
            </label>
            <input
              autoFocus
              id="case-name"
              onChange={(event) => setCaseName(event.target.value)}
              placeholder="Case name"
              value={caseName}
            />
            <button
              className="button button-small"
              disabled={createCaseMutation.isPending}
              type="submit"
            >
              Create
            </button>
          </form>
        ) : null}

        <nav aria-label="Cases" className="case-list">
          {casesQuery.isPending ? (
            <p className="muted-copy">Loading cases…</p>
          ) : casesQuery.isError ? (
            <p className="error-copy">{errorText(casesQuery.error)}</p>
          ) : cases.length === 0 ? (
            <div className="sidebar-empty">
              <span className="empty-icon">⌂</span>
              <p>No cases yet</p>
              <span>Start with a target or create a case.</span>
            </div>
          ) : (
            cases.map((caseRecord) => (
              <button
                aria-current={
                  caseRecord.id === selectedCaseId ? 'page' : undefined
                }
                className={`case-item ${
                  caseRecord.id === selectedCaseId ? 'active' : ''
                }`}
                key={caseRecord.id}
                onClick={() => chooseCase(caseRecord)}
                type="button"
              >
                <span className="case-icon">⌕</span>
                <span className="case-item-copy">
                  <strong>{caseRecord.name}</strong>
                  <small>Updated {formatUpdatedAt(caseRecord.updatedAt)}</small>
                </span>
                {caseRecord.id === selectedCaseId ? (
                  <span className="case-active-dot" />
                ) : null}
              </button>
            ))
          )}
        </nav>

        <div className="sidebar-footer">
          <span className="status-dot" />
          <span>Stored locally in this browser</span>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">Passive intelligence workspace</p>
            <h2>{selectedCase?.name ?? 'New investigation'}</h2>
          </div>
          <span className="privacy-badge">
            <span className="status-dot" />
            Client-side only
          </span>
        </header>

        <section className="search-panel panel">
          <div className="search-intro">
            <div>
              <p className="eyebrow">Start an investigation</p>
              <h2>What would you like to explore?</h2>
              <p className="muted-copy">
                Trace uses public sources and passive requests only.
              </p>
            </div>
            <span className="search-symbol">⌕</span>
          </div>
          <form
            className="search-form"
            onSubmit={(event) => void handleInvestigation(event)}
          >
            <label className="sr-only" htmlFor="target-type">
              Target type
            </label>
            <select
              id="target-type"
              onChange={(event) =>
                setTargetType(event.target.value as EntityType)
              }
              value={targetType}
            >
              {ENTITY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {typeLabels[type]}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="target-value">
              Target value
            </label>
            <input
              autoComplete="off"
              id="target-value"
              onChange={(event) => setTargetValue(event.target.value)}
              placeholder="Enter a domain, IP, email, or other public identifier"
              value={targetValue}
            />
            <button
              className="button search-button"
              disabled={isInvestigating || targetValue.trim().length === 0}
              type="submit"
            >
              {isInvestigating ? (
                <>
                  <span className="spinner" />
                  Investigating
                </>
              ) : (
                <>
                  Investigate
                  <span aria-hidden="true">→</span>
                </>
              )}
            </button>
          </form>
          {formError ? (
            <p className="error-copy form-error" role="alert">
              {formError}
            </p>
          ) : null}
        </section>

        <ProgressFeed events={progress} isInvestigating={isInvestigating} />

        <div className="workspace-grid">
          <section className="panel results-panel">
            <div className="section-heading results-heading">
              <div>
                <p className="eyebrow">Collected evidence</p>
                <h2>Entities</h2>
              </div>
              <span className="count-pill">{entities.length} found</span>
            </div>
            {graphQuery.isError ? (
              <p className="error-copy">{errorText(graphQuery.error)}</p>
            ) : graphQuery.isPending && selectedCaseId !== null ? (
              <p className="muted-copy">Loading graph…</p>
            ) : (
              <ResultsTable
                entities={entities}
                onSelect={(entity) => selectEntity(entity.id)}
                selectedEntityId={selectedEntityId}
              />
            )}
          </section>

          <EntityDetails
            entities={entities}
            entity={selectedEntity}
            onSelectEntity={selectEntity}
            relations={relations}
          />
        </div>

        <footer className="main-footer">
          <span>Trace · Passive public-source research</span>
          <span>Respect source terms, privacy, and applicable laws.</span>
        </footer>
      </main>
    </div>
  );
}
