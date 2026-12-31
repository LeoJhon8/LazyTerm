import { useI18n } from '@/i18n';

const messages = {
  memoryNotice: ['原型 · 数据仅保存在内存', 'Prototype · data stays in memory'],
  up: ['上级目录', 'Parent directory'],
  empty: ['目录为空', 'Empty directory'],
  invalidRoute: ['代理路径不可用，请检查代理或跳板配置并重新打开。', 'Route unavailable. Check the proxy or jump host and reopen the panel.'],
  unavailable: ['此演示场景无法认证，请选择其他服务器。', 'This scenario rejects authentication. Choose another server.'],
} as const;

export function usePrototypeText() {
  const { locale } = useI18n();
  return (key: keyof typeof messages) => messages[key][locale === 'zh-CN' ? 0 : 1];
}
