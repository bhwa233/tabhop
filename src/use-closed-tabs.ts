import { useEffect, useState } from 'react';
import { closedTabs } from './results';
import type { Item } from './model';

export function useClosedTabs(enabled: boolean) {
  const [rows, setRows] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setRows(null);
      setFailed(false);
      return;
    }
    // 快速连续关闭多个标签时，只接受最后一次查询的结果。
    let generation = 0;
    async function refresh() {
      const request = ++generation;
      try {
        const sessions = await chrome.sessions.getRecentlyClosed();
        if (request !== generation) return;
        setRows(closedTabs(sessions));
        setFailed(false);
      } catch {
        if (request === generation) setFailed(true);
      }
    }
    chrome.sessions.onChanged.addListener(refresh);
    void refresh();
    return () => {
      generation++;
      chrome.sessions.onChanged.removeListener(refresh);
    };
  }, [enabled]);
  return { rows, failed };
}
