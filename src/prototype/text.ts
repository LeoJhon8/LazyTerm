import { useI18n } from '@/i18n';

const messages = {
  memoryNotice: ['原型 · 数据仅保存在内存', 'Prototype · data stays in memory'],
  note: ['仅操作虚拟文件，不读取或写入电脑文件。上传将添加 sample-upload.txt。', 'Virtual files only. No computer files are read or written. Upload adds sample-upload.txt.'],
  up: ['上级目录', 'Parent directory'],
  startUpload: ['上传示例文件', 'Upload sample file'],
  startDownload: ['模拟下载所选文件', 'Simulate selected download'],
  cancel: ['取消传输', 'Cancel transfer'],
  transferCancelled: ['模拟传输已取消', 'Simulated transfer cancelled'],
  transferComplete: ['模拟传输完成（未写入电脑）', 'Simulated transfer complete (nothing written to computer)'],
  transferProgress: ['模拟传输中', 'Simulated transfer in progress'],
  empty: ['目录为空', 'Empty directory'],
  unavailable: ['此演示场景无法认证，请选择其他服务器。', 'This scenario rejects authentication. Choose another server.'],
} as const;

export function usePrototypeText() {
  const { locale } = useI18n();
  return (key: keyof typeof messages) => messages[key][locale === 'zh-CN' ? 0 : 1];
}
