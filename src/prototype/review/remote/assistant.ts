import { getCurrentLocale } from '@/i18n';
import { getSftpPanelSide } from '@/config/default-slot-config';
import { AI_MODULE_ID, createAiEntityId, useAiConfigStore, useAiConversationStore } from '@/store/ai';
import { useCredentialsStore } from '@/store/credentials';
import { useSettingsStore } from '@/store/settings';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { useSlotConfigStore } from '@/store/slot-config';
import { endpoint, reply } from '../../assistant';

let loading: Promise<void> | undefined;
export function loadAssistant(history: boolean) {
  loading ??= seedAssistant(history).finally(() => { loading = undefined; });
  return loading;
}

async function seedAssistant(history: boolean) {
  const credentialId = await useCredentialsStore.getState().addCredential({
    name: 'Demo · AI', type: 'api-key', apiKey: 'prototype-only',
  });
  const config = useAiConfigStore.getState();
  for (const model of ['guide', 'quick', 'offline']) {
    config.saveConfiguration({ baseUrl: endpoint, name: 'Demo', model, credentialId });
  }
  if (!history) return;
  const topicId = createAiEntityId('topic');
  const chat = useAiConversationStore.getState();
  const now = Date.now();
  const zh = getCurrentLocale() === 'zh-CN';
  chat.addMessage({ topicId, id: createAiEntityId('message'), role: 'user', status: 'complete',
    content: zh ? '我在哪台主机上？如何核对用户和目录？' : 'Which host am I on? How can I check the user and directory?', createdAt: now - 4000 });
  chat.addMessage({ topicId, id: createAiEntityId('message'), role: 'assistant', status: 'complete',
    content: reply(false), createdAt: now - 1000 });
  chat.setCurrentTopicId(topicId);
}

export function showAssistant() {
  const slots = useSlotConfigStore.getState();
  const side = slots.currentConfig.left.modules.includes(AI_MODULE_ID) ? 'left' : 'right';
  useSettingsStore.getState().setSettings({ viewMode: 'normal' });
  if (getSftpPanelSide(slots.currentConfig) === side) useSftpPanelStore.getState().setVisibility('inactive');
  if (!slots.currentConfig[side].modules.includes(AI_MODULE_ID)) slots.addModuleToSlot(side, AI_MODULE_ID);
  slots.setActiveAndExpand(side, AI_MODULE_ID);
}
