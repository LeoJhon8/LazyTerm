import type { ComponentType } from 'react';
import { seedDailyProfiles } from '../storage';

export type Environment = `ENV-${number}`;
type Localized = readonly [zh: string, en: string];

interface Preset {
  id: Environment;
  name: Localized;
  detail: Localized;
}

const defaults: Preset[] = [
  { id: 'ENV-01', name: ['全新安装', 'Fresh install'],
    detail: ['欢迎页与空会话树。', 'Welcome screen and an empty session tree.'] },
  { id: 'ENV-02', name: ['日常开发', 'Daily development'],
    detail: ['三台模拟主机、代理和样例凭据，按需连接。', 'Three hosts, proxies and sample credentials. Connect on demand.'] },
  { id: 'ENV-03', name: ['运维工作台', 'Operations desk'],
    detail: ['两台 SSH 分屏、日志、代理、凭据与 SFTP。', 'Two SSH panes, logs, proxies, credentials and SFTP.'] },
  { id: 'ENV-04', name: ['远程办公', 'Remote office'],
    detail: ['RDP、VNC 和 SSH 标签，切换体验键鼠与断线恢复。', 'Switch between RDP, VNC and SSH. Try input and recovery.'] },
  { id: 'ENV-05', name: ['大规模管理', 'Large fleet'],
    detail: ['多级目录、长标签、分屏日志与通知积压。', 'Nested folders, long tabs, live logs and queued notifications.'] },
  { id: 'ENV-06', name: ['AI 辅助开发', 'AI development'],
    detail: ['双终端、示例模型和历史话题，体验插入与接管。', 'Two terminals, model presets and history. Try insertion and takeover.'] },
  { id: 'ENV-07', name: ['异常环境', 'Failure cases'],
    detail: ['连接超时、传输中断、保险库锁定。示例主密码 demo。', 'Timeout, interrupted transfer and locked vault. Sample password is demo.'] },
];

export type Platform = 'desktop' | 'android' | 'ios';
export type DeviceSize = 'portrait' | 'landscape' | 'tablet';

export type SetupSelection = Partial<Pick<Workspace, 'platform' | 'environment'>>;

export interface Candidate {
  id: `REQ-${number}`;
  revision: string;
  title: Localized;
  scenarios: Localized;
  limits: Localized;
  environments?: readonly Preset[];
  mountDevice?: (frame: HTMLIFrameElement, environment: Environment) => Promise<void>;
  activate?: (workspace: Workspace) => Promise<void>;
  Control?: ComponentType;
}

export interface Workspace {
  preview: Candidate | null;
  environment: Environment;
  platform: Platform;
  size: DeviceSize;
}

const initial: Workspace = { platform: 'desktop', size: 'portrait', preview: null, environment: 'ENV-02' };
export const identity = (candidate: Candidate) => candidate.id + ' · ' + candidate.revision;

// Only the local prototype server can resolve the review manifest. Keep
// candidate modules lazy so browsing the list never activates their changes.
export async function readCatalog() {
  if (!import.meta.env.PROTOTYPE_REVIEW) return { candidates: [], unavailable: false };
  try {
    const { candidates } = await import('./candidates');
    const available = candidates.filter(item => /^REQ-\d{4}$/.test(item.id) && item.revision.trim() &&
      environments(item).every(env => /^ENV-\d{2}$/.test(env.id)) &&
      new Set(environments(item).map(env => env.id)).size === environments(item).length &&
      candidates.filter(other => identity(other) === identity(item)).length === 1);
    return { candidates: available, unavailable: available.length !== candidates.length };
  } catch {
    return { candidates: [], unavailable: true };
  }
}

export type Catalog = Awaited<ReturnType<typeof readCatalog>>;

export function supportsDevices(preview?: Candidate | null) {
  return !preview || !!preview.mountDevice;
}

export function environments(preview?: Candidate | null, platform: Platform = 'desktop'): readonly Preset[] {
  if (platform !== 'desktop') {
    return supportsDevices(preview) ? defaults.filter(item => item.id === 'ENV-01' || item.id === 'ENV-02') : [];
  }
  return preview?.environments ? [...preview.environments, ...defaults].sort((a, b) => a.id.localeCompare(b.id)) : defaults;
}

export async function mountDevice(frame: HTMLIFrameElement) {
  const { revision, lazyDevice: platform, environment } = frame.dataset;
  if (platform !== 'android' && platform !== 'ios') throw new Error('Unavailable device');
  const preset = environments(null, platform).find(item => item.id === environment);
  if (!preset) throw new Error('Unsupported mobile environment');

  if (revision !== undefined) {
    const { candidates } = await readCatalog();
    const candidate = candidates.find(item => identity(item) === revision);
    if (!candidate?.mountDevice) throw new Error('Unavailable review device');
    return candidate.mountDevice(frame, preset.id);
  }
  const { startDevice } = await import('./edge/frame');
  return startDevice(frame, preset.id);
}

// Carry only the selected preset across one deliberate reload.
// Consume before importing any stores, including on unavailable revisions.
export function consumePreset(catalog: Catalog): Workspace | null {
  const preset = history.state?.prototypePreset;
  if (preset === undefined) return initial;
  const state = { ...history.state };
  delete state.prototypePreset;
  history.replaceState(state, '');
  const preview = catalog.candidates.find(item => identity(item) === preset?.revision);
  if (!preset || (preset.revision !== null && !preview)) return null;
  const { platform, size, environment } = preset;
  if (!['desktop', 'android', 'ios'].includes(platform) || !['portrait', 'landscape', 'tablet'].includes(size) ||
      !environments(preview, platform).some(env => env.id === environment)) return null;
  return { preview: preview ?? null, environment, platform, size };
}

export function loadWorkspace(target: Workspace) {
  const prototypePreset = {
    revision: target.preview ? identity(target.preview) : null,
    environment: target.environment, platform: target.platform, size: target.size,
  };
  history.replaceState({ ...history.state, prototypePreset }, '');
  window.location.reload();
}

export async function prepareWorkspace(current: Workspace) {
  // A mobile device owns its stores in its own viewport. Do not hydrate twice.
  const sessionId = current.platform === 'desktop' ? await prepareStores(current.environment) : undefined;
  await current.preview?.activate?.(current);
  return sessionId;
}

export async function prepareStores(environment: Environment) {
  // On an empty profile SessionEntryDialogs creates the normal localized root.
  if (environment !== 'ENV-01') {
    seedDailyProfiles();
    // Import stores only after the profile storage is ready for hydration.
    const { prepareEnvironment } = await import('../environment');
    return prepareEnvironment(environment);
  }
}
