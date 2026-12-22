import { useLayoutEffect, type RefObject } from 'react';
import { client } from './api';
import { getVisitorId } from './visitor';

export function useRecordBridge(frame: RefObject<HTMLIFrameElement>, projectId: number) {
  useLayoutEffect(() => {
    let active = true;
    async function receive(event: MessageEvent) {
      const port = event.ports[0];
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== 'null' || !port || event.data?.type !== 'demo:records') return;
      const { action, collection, id, values } = event.data;
      try {
        if (!['list', 'create', 'update', 'remove'].includes(action) || !Number.isSafeInteger(projectId) || projectId <= 0) throw Error();
        const response = await client.apiCall.invoke({
          url: '/api/v1/app-records/run', method: 'POST',
          data: { project_id: projectId, visitor_id: getVisitorId(), action, collection, id, values },
          options: { timeout: 20000 },
        }) as { data?: { result?: unknown }; result?: unknown };
        const result = response?.data?.result ?? response?.result;
        if (result == null) throw Error();
        if (active) port.postMessage({ result });
      } catch {
        if (active) port.postMessage({ error: '后台读写失败，请刷新数据后重试。' });
      } finally { port.close(); }
    }
    window.addEventListener('message', receive);
    return () => { active = false; window.removeEventListener('message', receive); };
  }, [frame, projectId]);
}
