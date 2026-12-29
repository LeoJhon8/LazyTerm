import type { Candidate } from './workspace';

export const candidates: readonly Candidate[] = [{
  id: 'REQ-0001', revision: 'B3 p1',
  title: ['运维与数据', 'Operations & data'],
  scenarios: ['SSH 登录与代理、后台会话、并行传输、保险库与 Git。建议选 ENV-03。',
    'SSH, proxies, background sessions, transfers, vault and Git. Choose ENV-03 for a prepared workspace.'],
  limits: ['仅用内存样例。请勿输入真实凭据。', 'In-memory samples only. Never enter real credentials.'],
  extraEnvironment: 'ENV-03',
  activate: async environment => (await import('./b3')).activate(environment),
}];
