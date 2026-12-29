import { seedDailyProfiles } from '../storage';

export const environments = ['ENV-01', 'ENV-02'] as const;
export type Environment = typeof environments[number] | 'ENV-03';
type Localized = readonly [zh: string, en: string];

export interface Candidate {
  id: `REQ-${number}`;
  revision: string;
  title: Localized;
  scenarios: Localized;
  limits: Localized;
  extraEnvironment?: 'ENV-03';
  activate?: (environment: Environment) => Promise<void>;
}

export interface Workspace {
  preview: Candidate | null;
  environment: Environment;
}

const initial: Workspace = { preview: null, environment: 'ENV-02' };
export const identity = (candidate: Candidate) => candidate.id + ' · ' + candidate.revision;

// Only the local prototype server can resolve the review manifest. Keep
// candidate modules lazy so browsing the list never activates their changes.
export async function readCatalog() {
  if (!import.meta.env.PROTOTYPE_REVIEW) return { candidates: [], unavailable: false };
  try {
    const { candidates } = await import('./candidates');
    const available = candidates.filter(item => /^REQ-\d{4}$/.test(item.id) && item.revision.trim() &&
      candidates.filter(other => identity(other) === identity(item)).length === 1);
    return { candidates: available, unavailable: available.length !== candidates.length };
  } catch {
    return { candidates: [], unavailable: true };
  }
}

export type Catalog = Awaited<ReturnType<typeof readCatalog>>;

// Carry only a revision and environment across one deliberate reload.
// Consume before importing any stores, including on unavailable revisions.
export function consumePreset(catalog: Catalog): Workspace | null {
  const preset = history.state?.prototypePreset;
  if (preset === undefined) return initial;
  const state = { ...history.state };
  delete state.prototypePreset;
  history.replaceState(state, '');
  if (!preset?.environment) return null;
  const preview = catalog.candidates.find(item => identity(item) === preset.revision);
  if (!environments.includes(preset.environment) && preset.environment !== preview?.extraEnvironment) return null;
  if (preset.revision !== null && !preview) return null;
  return { preview: preview ?? null, environment: preset.environment };
}

export function loadWorkspace(target: Workspace) {
  const prototypePreset = {
    revision: target.preview ? identity(target.preview) : null,
    environment: target.environment,
  };
  history.replaceState({ ...history.state, prototypePreset }, '');
  window.location.reload();
}

export async function prepareWorkspace({ environment, preview }: Workspace) {
  // On an empty profile SessionEntryDialogs creates the normal localized root.
  if (environment !== 'ENV-01') seedDailyProfiles();
  await preview?.activate?.(environment);
}
