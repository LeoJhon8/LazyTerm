import { APP_DISPLAY_NAME } from '@/lib/platform';
import { createRoot } from 'react-dom/client';
import { consumePreset, loadWorkspace, prepareWorkspace, readCatalog, type Workspace } from './review/workspace';
import './review/review.css';

async function startPrototype() {
  document.title = APP_DISPLAY_NAME;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const controls = createRoot(host);
  let current: Workspace | null = null;
  try {
    const catalog = await readCatalog();
    current = consumePreset(catalog);
    if (!current) throw new Error('Unavailable preset');
    await prepareWorkspace(current);
    const { ReviewBar } = await import('./review/ReviewBar');
    await import('../main');
    controls.render(<ReviewBar current={current} catalog={catalog} />);
  } catch {
    const retryTarget = current;
    const zh = navigator.language.startsWith('zh');
    controls.render(
      <main role="alert" className="prototype-recovery">
        <strong>{APP_DISPLAY_NAME}</strong>
        <p>{retryTarget
          ? (zh ? '工作区加载失败。' : 'The workspace failed to load. ')
          : (zh ? '该评审版本或环境不可用。' : 'This review version or environment is unavailable. ')}
          {zh ? '上次的临时数据已清空。' : 'Previous temporary data was cleared.'}</p>
        <div>
          {retryTarget && <button onClick={() => loadWorkspace(retryTarget)}>{zh ? '重试' : 'Retry'}</button>}
          <button onClick={() => window.location.reload()}>{zh ? '返回产品演示' : 'Back to product demo'}</button>
        </div>
      </main>
    );
  }
}

void startPrototype();
