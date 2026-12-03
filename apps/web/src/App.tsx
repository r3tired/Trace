import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InvestigationTruncation } from '@trace/core';
import {
  DEFAULT_INVESTIGATION_LIMITS,
  InvestigationLimitsSchema,
  ENTITY_TYPES,
  type Entity,
  type EntityType,
  type InvestigationLimits,
} from '@trace/shared';
import type { CaseRecord } from '@trace/storage';
import {
  Activity,
  Building2,
  ClipboardList,
  FolderKanban,
  Globe2,
  Link2,
  Mail,
  Network,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEventHandler,
} from 'react';
import { flushSync } from 'react-dom';
import { CaseCard } from './components/CaseCard.js';
import { EntityDetails } from './components/EntityDetails.js';
import { GraphView } from './components/GraphView.js';
import { ProgressFeed } from './components/ProgressFeed.js';
import { ResultsTable } from './components/ResultsTable.js';
import { WorkspacePlaceholder } from './components/WorkspacePlaceholder.js';
import { Badge, Button, Card, Input } from './components/ui.js';
import {
  casesRepository,
  graphRepository,
  investigationService,
  settingsRepository,
} from './lib/runtime.js';
import { createSeedEntity } from './lib/targets.js';
import {
  getEntityVisualType,
  type EntityVisualType,
} from './lib/entity-view.js';
import { useWorkspaceStore } from './store/useWorkspaceStore.js';

type AppScreen = 'home' | 'investigation' | 'sources' | 'audit' | 'settings';
type InvestigationTab = 'graph' | 'table' | 'report';
type EntityFilter = 'all' | EntityVisualType;
const INVESTIGATION_LIMITS_KEY = 'investigation-limits';

const typeLabels: Record<EntityType, string> = {
  domain: 'Domain',
  ip: 'IP address',
  email: 'Email',
  username: 'Username',
  url: 'URL',
  org: 'Organization',
};

const typeIcons: Record<EntityType, LucideIcon> = {
  domain: Globe2,
  ip: Network,
  email: Mail,
  username: UserRound,
  url: Link2,
  org: Building2,
};

const homeTypeChips: EntityType[] = ['domain', 'ip', 'email', 'username'];

const navItems: Array<{
  readonly id: AppScreen;
  readonly label: string;
  readonly icon: LucideIcon;
}> = [
  { id: 'home', label: 'Cases', icon: FolderKanban },
  { id: 'sources', label: 'Sources', icon: Globe2 },
  { id: 'audit', label: 'Audit log', icon: ClipboardList },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const entityFilters: Array<{
  readonly id: EntityFilter;
  readonly label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'domain', label: 'Domain' },
  { id: 'ip', label: 'IP' },
  { id: 'nameserver', label: 'Nameserver' },
];

interface SearchFormProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly type: EntityType;
  readonly onTypeChange: (type: EntityType) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly isInvestigating: boolean;
  readonly isSettingsReady: boolean;
}

function SearchForm({
  value,
  onValueChange,
  type,
  onTypeChange,
  onSubmit,
  isInvestigating,
  isSettingsReady,
}: SearchFormProps): React.JSX.Element {
  return (
    <form className="search-form" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor="target-type">
        Target type
      </label>
      <select
        className="search-type"
        id="target-type"
        onChange={(event) => {
          const nextType = ENTITY_TYPES.find(
            (entityType) => entityType === event.target.value,
          );
          if (nextType !== undefined) {
            onTypeChange(nextType);
          }
        }}
        value={type}
      >
        {ENTITY_TYPES.map((entityType) => (
          <option key={entityType} value={entityType}>
            {typeLabels[entityType]}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="target-value">
        Target
      </label>
      <Input
        autoComplete="off"
        id="target-value"
        onChange={(event) => onValueChange(event.target.value)}
        placeholder="example.com"
        value={value}
      />
      <Button
        disabled={
          isInvestigating || !isSettingsReady || value.trim().length === 0
        }
        type="submit"
      >
        {isInvestigating ? (
          <span className="search-pending" aria-label="Investigating">
            <Activity aria-hidden="true" className="spin" size={16} />
          </span>
        ) : (
          <Search aria-hidden="true" size={16} />
        )}
        {isInvestigating ? 'Investigating' : 'Investigate'}
      </Button>
    </form>
  );
}

interface InvestigationLimitsControlProps {
  readonly depth: string;
  readonly maxEntities: string;
  readonly error: string | null;
  readonly isDisabled: boolean;
  readonly isSaving: boolean;
  readonly onDepthChange: (value: string) => void;
  readonly onMaxEntitiesChange: (value: string) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

function InvestigationLimitsControl({
  depth,
  maxEntities,
  error,
  isDisabled,
  isSaving,
  onDepthChange,
  onMaxEntitiesChange,
  onSubmit,
}: InvestigationLimitsControlProps): React.JSX.Element {
  return (
    <div className="investigation-limits">
      <details>
        <summary>
          <Settings aria-hidden="true" size={14} />
          Limits · depth {depth} · {maxEntities} entities
        </summary>
        <form className="investigation-limits-form" onSubmit={onSubmit}>
          <label className="investigation-limit-field" htmlFor="max-depth">
            <span>Depth</span>
            <select
              disabled={isDisabled}
              id="max-depth"
              onChange={(event) => onDepthChange(event.target.value)}
              value={depth}
            >
              {[1, 2, 3, 4].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="investigation-limit-field" htmlFor="max-entities">
            <span>Max entities</span>
            <Input
              disabled={isDisabled}
              id="max-entities"
              max={1000}
              min={50}
              onChange={(event) => onMaxEntitiesChange(event.target.value)}
              step={1}
              type="number"
              value={maxEntities}
            />
          </label>
          <Button
            disabled={isDisabled || isSaving}
            type="submit"
            variant="outline"
          >
            {isSaving ? 'Saving' : 'Save limits'}
          </Button>
        </form>
      </details>
      {error ? (
        <p className="investigation-limits-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function TraceMark({ size }: { readonly size: number }): React.JSX.Element {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
    >
      <path
        d="M5 5h4v4H5zM15 3h4v4h-4zM15 17h4v4h-4z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M9 7h2.5a3.5 3.5 0 0 1 3.5 3.5V17M9 7l4 4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function Logo({
  onClick,
}: {
  readonly onClick: MouseEventHandler<HTMLAnchorElement>;
}): React.JSX.Element {
  return (
    <a className="brand-link" href="#home" onClick={onClick}>
      <span className="brand-symbol">
        <TraceMark size={19} />
      </span>
      <span className="brand-name">Trace</span>
    </a>
  );
}

function errorText(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The operation could not be completed.';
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
  const [screen, setScreen] = useState<AppScreen>('home');
  const [activeTab, setActiveTab] = useState<InvestigationTab>('graph');
  const [entityFilter, setEntityFilter] = useState<EntityFilter>('all');
  const [targetValue, setTargetValue] = useState('');
  const [targetType, setTargetType] = useState<EntityType>('domain');
  const [investigationTarget, setInvestigationTarget] = useState('');
  const [caseName, setCaseName] = useState('');
  const [showCaseForm, setShowCaseForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [investigationLimits, setInvestigationLimits] =
    useState<InvestigationLimits>(DEFAULT_INVESTIGATION_LIMITS);
  const [depthDraft, setDepthDraft] = useState(
    String(DEFAULT_INVESTIGATION_LIMITS.maxDepth),
  );
  const [maxEntitiesDraft, setMaxEntitiesDraft] = useState(
    String(DEFAULT_INVESTIGATION_LIMITS.maxEntities),
  );
  const [areLimitsLoaded, setAreLimitsLoaded] = useState(false);
  const [limitsError, setLimitsError] = useState<string | null>(null);
  const [isSavingLimits, setIsSavingLimits] = useState(false);
  const [truncation, setTruncation] = useState<InvestigationTruncation | null>(
    null,
  );
  const [truncationLimits, setTruncationLimits] =
    useState<InvestigationLimits | null>(null);
  const investigationController = useRef<AbortController | null>(null);

  const casesQuery = useQuery({
    queryKey: ['cases'],
    queryFn: () => casesRepository.list(),
  });
  const graphQuery = useQuery({
    queryKey: ['graph', selectedCaseId],
    queryFn: () => {
      if (selectedCaseId === null) {
        return Promise.resolve({ entities: [], relations: [] });
      }
      return graphRepository.get(selectedCaseId);
    },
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
  const filteredEntities =
    entityFilter === 'all'
      ? entities
      : entities.filter(
          (entity) => getEntityVisualType(entity, relations) === entityFilter,
        );
  const typeCounts: Record<EntityVisualType, number> = {
    domain: 0,
    ip: 0,
    nameserver: 0,
    other: 0,
  };
  for (const entity of entities) {
    typeCounts[getEntityVisualType(entity, relations)] += 1;
  }
  const targetForProgress =
    investigationTarget ||
    entities.find((entity) => entity.type === 'domain')?.value ||
    selectedCase?.name ||
    '';

  function transitionToScreen(target: AppScreen): void {
    if (typeof document.startViewTransition === 'function') {
      document.startViewTransition(() => {
        flushSync(() => setScreen(target));
      });
      return;
    }
    setScreen(target);
  }

  useEffect(() => {
    if (selectedCaseId === null && cases.length > 0) {
      selectCase(cases[0]?.id ?? null);
    }
  }, [cases, selectedCaseId, selectCase]);

  useEffect(() => {
    let active = true;
    const loadInvestigationLimits = async (): Promise<void> => {
      try {
        const setting = await settingsRepository.get(INVESTIGATION_LIMITS_KEY);
        if (!active || setting === undefined) {
          if (active) {
            setAreLimitsLoaded(true);
          }
          return;
        }
        const parsed = InvestigationLimitsSchema.safeParse(setting.value);
        if (!parsed.success) {
          setLimitsError(
            'Saved limits are invalid; default limits are active. Save valid limits to replace them.',
          );
          setAreLimitsLoaded(true);
          return;
        }
        setInvestigationLimits(parsed.data);
        setDepthDraft(String(parsed.data.maxDepth));
        setMaxEntitiesDraft(String(parsed.data.maxEntities));
        setAreLimitsLoaded(true);
      } catch (error) {
        if (active) {
          setLimitsError(`Could not load saved limits: ${errorText(error)}`);
          setAreLimitsLoaded(true);
        }
      }
    };
    void loadInvestigationLimits();
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    try {
      await createCaseMutation.mutateAsync(caseName);
    } catch (error) {
      setFormError(errorText(error));
    }
  }

  async function handleSaveInvestigationLimits(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const parsed = InvestigationLimitsSchema.safeParse({
      maxDepth: Number(depthDraft),
      maxEntities: Number(maxEntitiesDraft),
    });
    if (!parsed.success) {
      setLimitsError('Depth must be 1–4 and max entities must be 50–1000.');
      return;
    }

    setIsSavingLimits(true);
    try {
      await settingsRepository.set(INVESTIGATION_LIMITS_KEY, parsed.data);
      setInvestigationLimits(parsed.data);
      setDepthDraft(String(parsed.data.maxDepth));
      setMaxEntitiesDraft(String(parsed.data.maxEntities));
      setLimitsError(null);
    } catch (error) {
      setLimitsError(`Could not save limits: ${errorText(error)}`);
    } finally {
      setIsSavingLimits(false);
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

    const controller = new AbortController();
    investigationController.current = controller;
    setIsInvestigating(true);
    clearProgress();
    setTruncation(null);
    setTruncationLimits(null);
    setInvestigationTarget(seed.value);
    let graphRefreshTimer: ReturnType<typeof setTimeout> | undefined;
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
      transitionToScreen('investigation');
      setActiveTab('graph');

      let lastGraphRefresh = 0;
      const refreshGraph = (): void => {
        const now = Date.now();
        const elapsed = now - lastGraphRefresh;
        if (elapsed >= 200) {
          lastGraphRefresh = now;
          void queryClient.invalidateQueries({ queryKey: ['graph', caseId] });
          return;
        }
        if (graphRefreshTimer !== undefined) {
          return;
        }
        graphRefreshTimer = setTimeout(() => {
          graphRefreshTimer = undefined;
          lastGraphRefresh = Date.now();
          void queryClient.invalidateQueries({ queryKey: ['graph', caseId] });
        }, 200 - elapsed);
      };

      const result = await investigationService.runInvestigation(caseId, seed, {
        signal: controller.signal,
        limits: investigationLimits,
        onProgress: addProgress,
        onSnapshot: refreshGraph,
      });
      setTruncation(result.truncated ?? null);
      setTruncationLimits(result.truncated ? investigationLimits : null);
      if (graphRefreshTimer !== undefined) {
        clearTimeout(graphRefreshTimer);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['graph', caseId] }),
        queryClient.invalidateQueries({ queryKey: ['cases'] }),
      ]);
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      if (graphRefreshTimer !== undefined) {
        clearTimeout(graphRefreshTimer);
      }
      if (investigationController.current === controller) {
        investigationController.current = null;
      }
      setIsInvestigating(false);
    }
  }

  function navigateTo(target: AppScreen) {
    return (event: React.MouseEvent<HTMLAnchorElement>): void => {
      event.preventDefault();
      transitionToScreen(target);
      setFormError(null);
    };
  }

  function openCase(caseRecord: CaseRecord) {
    selectCase(caseRecord.id);
    setInvestigationTarget('');
    setActiveTab('graph');
    setEntityFilter('all');
    setTruncation(null);
    setTruncationLimits(null);
    transitionToScreen('investigation');
  }

  function toggleCaseForm() {
    setFormError(null);
    setShowCaseForm((current) => !current);
  }

  if (screen === 'sources') {
    return (
      <WorkspacePlaceholder
        description="Collector information will be available here in a later update."
        icon={Globe2}
        onBack={() => transitionToScreen('home')}
        title="Sources"
      />
    );
  }
  if (screen === 'audit') {
    return (
      <WorkspacePlaceholder
        description="Audit entries are stored locally; the audit browser is not available yet."
        icon={ClipboardList}
        onBack={() => transitionToScreen('home')}
        title="Audit log"
      />
    );
  }
  if (screen === 'settings') {
    return (
      <WorkspacePlaceholder
        description="Local settings and encrypted credential controls will be available here later."
        icon={Settings}
        onBack={() => transitionToScreen('home')}
        title="Settings"
      />
    );
  }

  if (screen === 'investigation') {
    const filterOptions = [
      ...entityFilters,
      ...(typeCounts.other > 0
        ? [{ id: 'other' as const, label: 'Other' }]
        : []),
    ];

    return (
      <div className="investigation-layout">
        <aside
          aria-label="Workspace navigation"
          className="investigation-sidebar"
        >
          <Logo onClick={navigateTo('home')} />
          <nav aria-label="Main navigation" className="side-nav">
            {navItems.map(({ id, label, icon: Icon }) => (
              <a
                aria-current={id === 'home' ? 'page' : undefined}
                className={`side-nav-link ${
                  id === 'home' ? 'side-nav-link--active' : ''
                }`}
                href={`#${id}`}
                key={id}
                onClick={navigateTo(id)}
              >
                <Icon aria-hidden="true" size={17} strokeWidth={1.8} />
                {label}
              </a>
            ))}
          </nav>

          <div className="sidebar-section-heading">
            <span>Recent cases</span>
            <button
              aria-label="Create case"
              className="icon-button"
              onClick={toggleCaseForm}
              type="button"
            >
              <Plus aria-hidden="true" size={16} />
            </button>
          </div>
          {showCaseForm ? (
            <form
              className="sidebar-case-form"
              onSubmit={(event) => void handleCreateCase(event)}
            >
              <label className="sr-only" htmlFor="case-name">
                Case name
              </label>
              <Input
                autoFocus
                id="case-name"
                onChange={(event) => setCaseName(event.target.value)}
                placeholder="Case name"
                value={caseName}
              />
              <Button
                className="sidebar-create-button"
                disabled={createCaseMutation.isPending}
                type="submit"
              >
                Create
              </Button>
            </form>
          ) : null}
          <nav aria-label="Recent cases" className="sidebar-case-list">
            {casesQuery.isPending ? (
              <div
                aria-label="Loading cases"
                className="sidebar-skeleton-list"
                role="status"
              >
                <span />
                <span />
                <span />
              </div>
            ) : casesQuery.isError ? (
              <p className="sidebar-error">{errorText(casesQuery.error)}</p>
            ) : cases.slice(0, 3).length === 0 ? (
              <p className="sidebar-muted">No cases yet</p>
            ) : (
              cases.slice(0, 3).map((caseRecord) => (
                <a
                  aria-current={
                    caseRecord.id === selectedCaseId ? 'page' : undefined
                  }
                  className={`recent-case-link ${
                    caseRecord.id === selectedCaseId
                      ? 'recent-case-link--active'
                      : ''
                  }`}
                  href={`#case-${caseRecord.id}`}
                  key={caseRecord.id}
                  onClick={(event) => {
                    event.preventDefault();
                    openCase(caseRecord);
                  }}
                >
                  <span className="entity-shape entity-shape--domain" />
                  <span>{caseRecord.name}</span>
                </a>
              ))
            )}
          </nav>

          <Badge className="passive-mode-badge">
            <ShieldCheck aria-hidden="true" size={15} />
            Passive mode
          </Badge>
        </aside>

        <main className="investigation-main">
          <div className="investigation-search">
            <SearchForm
              isInvestigating={isInvestigating}
              isSettingsReady={areLimitsLoaded}
              onSubmit={(event) => void handleInvestigation(event)}
              onTypeChange={setTargetType}
              onValueChange={setTargetValue}
              type={targetType}
              value={targetValue}
            />
            {formError ? (
              <p className="form-error" role="alert">
                {formError}
              </p>
            ) : null}
            <InvestigationLimitsControl
              depth={depthDraft}
              error={limitsError}
              isDisabled={isInvestigating || isSavingLimits}
              isSaving={isSavingLimits}
              maxEntities={maxEntitiesDraft}
              onDepthChange={setDepthDraft}
              onMaxEntitiesChange={setMaxEntitiesDraft}
              onSubmit={(event) => void handleSaveInvestigationLimits(event)}
            />
          </div>

          <ProgressFeed
            events={progress}
            isInvestigating={isInvestigating}
            onCancel={() => investigationController.current?.abort()}
            target={targetForProgress}
          />
          {truncation ? (
            <p className="truncation-notice" role="status">
              {truncation.reason === 'maxEntities'
                ? `Stopped at ${truncationLimits?.maxEntities ?? DEFAULT_INVESTIGATION_LIMITS.maxEntities} entities. Raise the limit to see more.`
                : `Stopped at depth ${truncationLimits?.maxDepth ?? DEFAULT_INVESTIGATION_LIMITS.maxDepth}. Increase depth to expand more entities.`}
            </p>
          ) : null}

          <div className="view-toolbar">
            <nav aria-label="Investigation views" className="view-tabs">
              {(['graph', 'table', 'report'] as const).map((tab) => (
                <button
                  aria-current={activeTab === tab ? 'page' : undefined}
                  className={`view-tab ${
                    activeTab === tab ? 'view-tab--active' : ''
                  }`}
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  type="button"
                >
                  {tab === 'graph'
                    ? 'Graph'
                    : tab === 'table'
                      ? 'Table'
                      : 'Report'}
                </button>
              ))}
            </nav>
            <div
              aria-label="Filter entities by type"
              className="entity-filters"
            >
              {filterOptions.map(({ id, label }) => (
                <button
                  aria-pressed={entityFilter === id}
                  className={`filter-chip ${
                    entityFilter === id ? 'filter-chip--active' : ''
                  } ${id === 'all' ? '' : `filter-chip--${id}`}`}
                  key={id}
                  onClick={() => setEntityFilter(id)}
                  type="button"
                >
                  {label}
                  <span>{id === 'all' ? entities.length : typeCounts[id]}</span>
                </button>
              ))}
            </div>
          </div>

          <Card className="visualization-card">
            {graphQuery.isError ? (
              <div className="panel-message panel-message--error" role="alert">
                {errorText(graphQuery.error)}
              </div>
            ) : graphQuery.isPending && selectedCaseId !== null ? (
              <div className="panel-message">Loading case data…</div>
            ) : activeTab === 'graph' ? (
              <>
                <GraphView
                  entities={filteredEntities}
                  onSelect={selectEntity}
                  relations={relations}
                  selectedEntityId={selectedEntityId}
                />
                <div aria-label="Entity type legend" className="graph-legend">
                  {(
                    [
                      ['domain', 'Domain'],
                      ['ip', 'IP address'],
                      ['nameserver', 'Nameserver'],
                    ] as const
                  ).map(([type, label]) => (
                    <Badge key={type} variant={type}>
                      <span className={`entity-shape entity-shape--${type}`} />
                      {label}
                    </Badge>
                  ))}
                </div>
              </>
            ) : activeTab === 'table' ? (
              <div className="table-view">
                <ResultsTable
                  entities={filteredEntities}
                  onSelect={(entity) => selectEntity(entity.id)}
                  relations={relations}
                  selectedEntityId={selectedEntityId}
                />
              </div>
            ) : (
              <div className="report-placeholder">
                <ClipboardList aria-hidden="true" size={26} />
                <h2>Report view is not available yet</h2>
                <p>
                  Collected entities and relations remain available in the
                  table.
                </p>
              </div>
            )}
          </Card>
          <div className="investigation-footer">
            <span>{selectedCase?.name ?? 'Select a case to investigate'}</span>
            <span>Evidence is stored locally in this browser.</span>
          </div>
        </main>

        <aside aria-label="Selected entity details" className="details-column">
          <EntityDetails
            entities={entities}
            entity={selectedEntity}
            onSelectEntity={selectEntity}
            relations={relations}
          />
        </aside>
      </div>
    );
  }

  return (
    <div className="home-screen">
      <header className="home-header">
        <Logo onClick={navigateTo('home')} />
        <nav aria-label="Home navigation" className="home-nav">
          <a href="#sources" onClick={navigateTo('sources')}>
            Sources
          </a>
          <a href="#settings" onClick={navigateTo('settings')}>
            Settings
          </a>
          <Badge className="home-passive-badge">
            <ShieldCheck aria-hidden="true" size={14} />
            Passive mode
          </Badge>
        </nav>
      </header>

      <main>
        <section className="home-hero">
          <div className="hero-symbol">
            <TraceMark size={28} />
          </div>
          <p className="eyebrow">Public-source investigation</p>
          <h1>Investigate public data</h1>
          <p className="hero-subtitle">
            Passive source checks run in this browser; results stay here.
          </p>
          <SearchForm
            isInvestigating={isInvestigating}
            isSettingsReady={areLimitsLoaded}
            onSubmit={(event) => void handleInvestigation(event)}
            onTypeChange={setTargetType}
            onValueChange={setTargetValue}
            type={targetType}
            value={targetValue}
          />
          {formError ? (
            <p className="form-error" role="alert">
              {formError}
            </p>
          ) : null}
          <InvestigationLimitsControl
            depth={depthDraft}
            error={limitsError}
            isDisabled={isInvestigating || isSavingLimits}
            isSaving={isSavingLimits}
            maxEntities={maxEntitiesDraft}
            onDepthChange={setDepthDraft}
            onMaxEntitiesChange={setMaxEntitiesDraft}
            onSubmit={(event) => void handleSaveInvestigationLimits(event)}
          />
          <div aria-label="Common target types" className="home-type-chips">
            {homeTypeChips.map((type) => {
              const Icon = typeIcons[type];
              return (
                <button
                  aria-pressed={targetType === type}
                  className={`home-type-chip ${
                    targetType === type ? 'home-type-chip--active' : ''
                  }`}
                  key={type}
                  onClick={() => setTargetType(type)}
                  type="button"
                >
                  <Icon aria-hidden="true" size={14} />
                  {typeLabels[type]}
                </button>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="recent-cases-title" className="recent-cases">
          <div className="recent-cases-heading">
            <div>
              <p className="eyebrow">Workspace</p>
              <h2 id="recent-cases-title">Recent cases</h2>
            </div>
            <Button onClick={toggleCaseForm} variant="outline">
              <Plus aria-hidden="true" size={16} />
              New case
            </Button>
          </div>
          {showCaseForm ? (
            <form
              className="home-case-form"
              onSubmit={(event) => void handleCreateCase(event)}
            >
              <label className="sr-only" htmlFor="home-case-name">
                Case name
              </label>
              <Input
                autoFocus
                id="home-case-name"
                onChange={(event) => setCaseName(event.target.value)}
                placeholder="Case name"
                value={caseName}
              />
              <Button disabled={createCaseMutation.isPending} type="submit">
                Create case
              </Button>
            </form>
          ) : null}
          {casesQuery.isError ? (
            <p className="form-error" role="alert">
              {errorText(casesQuery.error)}
            </p>
          ) : casesQuery.isPending ? (
            <div
              aria-label="Loading recent cases"
              className="case-skeleton-list"
              role="status"
            >
              {Array.from({ length: 3 }, (_, index) => (
                <div className="case-skeleton-row" key={index}>
                  <span className="case-skeleton-block case-skeleton-block--long" />
                  <span className="case-skeleton-block case-skeleton-block--short" />
                  <span className="case-skeleton-block case-skeleton-block--medium" />
                  <span className="case-skeleton-block case-skeleton-block--short" />
                </div>
              ))}
            </div>
          ) : cases.length === 0 ? (
            <Card className="home-empty-state">
              <FolderKanban aria-hidden="true" size={24} />
              <p>No cases yet</p>
              <span>
                Investigate a public target or create a case to begin.
              </span>
            </Card>
          ) : (
            <div className="case-grid">
              {cases.slice(0, 6).map((caseRecord) => (
                <CaseCard
                  caseRecord={caseRecord}
                  key={caseRecord.id}
                  onOpen={openCase}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="acceptable-use">
        <ShieldCheck aria-hidden="true" size={17} />
        <p>
          <strong>Acceptable use</strong>
          <span>
            For lawful security research, journalism, and fact-checking. Do not
            use Trace to stalk or target private individuals, harvest
            credentials, or exploit systems.
          </span>
        </p>
      </footer>
    </div>
  );
}
