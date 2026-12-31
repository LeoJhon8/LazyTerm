import { Columns3, Smartphone, Unplug } from 'lucide-react';
import type { Workspace } from '../workspace';
import { pauseLogs } from './dense';
import { releaseFaults } from './failures';

export const pages = [
  { id: 'SC-20', icon: Smartphone, title: ['移动预览', 'Mobile preview'] },
  { id: 'SC-21', icon: Unplug, title: ['组合异常', 'Failure cases'] },
  { id: 'SC-22', icon: Columns3, title: ['密集工作区', 'Dense workspace'] },
] as const;

type Page = typeof pages[number];
export interface EdgeScene {
  edge: true;
  scene: Page['id'];
  title: Page['title'];
  sessionId?: string;
}

export function scene(page: Page, sessionId?: string): EdgeScene {
  return { edge: true, scene: page.id, title: page.title, sessionId };
}

export function initialEdgeScene(current: Workspace, sessionId?: string) {
  if (current.platform !== 'desktop') return scene(pages[0]);
  if (current.environment === 'ENV-07') return scene(pages[1], sessionId);
  if (current.environment === 'ENV-05') return scene(pages[2], sessionId);
  return null;
}

export function leaveEdgeScene(active: EdgeScene) {
  if (active.scene === 'SC-22') pauseLogs();
  if (active.scene === 'SC-21') releaseFaults();
}
