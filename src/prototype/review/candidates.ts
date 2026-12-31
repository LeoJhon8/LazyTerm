import type { Candidate } from './workspace';

const agent: Candidate = {
  id: 'REQ-0002',
  revision: 'r4-p2',
  title: ['Agent 会话恢复与命令识别', 'Agent recovery and command recognition'],
  scenarios: ['SC-08–17 · 普通 SSH、后台会话、命令与回滚', 'SC-08–17 · SSH, sessions, commands and scrollback'],
  limits: ['桌面及 Android。仅在内存中演示，不执行命令或安装程序。', 'Desktop and Android. In memory only. No commands or installations run.'],
  async activate({ platform }) {
    if (platform === 'desktop') agent.Control = (await import('./agent/AgentReview')).AgentReview;
  },
  async mountDevice(frame, environment) {
    const { startDevice } = await import('./edge/frame');
    await startDevice(frame, environment);
    if (frame.dataset.lazyDevice === 'android') {
      const { mountAndroidReview } = await import('./agent/AgentReview');
      mountAndroidReview();
    }
  },
};

export const candidates: readonly Candidate[] = [agent];
