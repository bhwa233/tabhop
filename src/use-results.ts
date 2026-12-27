import { useEffect, useState } from 'react';
import { data, t, type Item } from './model';
import {
  bookmarkRows,
  closedRows,
  running,
  searchRows,
  type Scope,
} from './results';

export function useResults(
  mode: string,
  scope: Scope,
  q: string,
  expanded: Set<string>,
) {
  const [closed, setClosed] = useState<Item[]>([]);
  const [found, setFound] = useState<{ query: string; rows: Item[] }>();
  const { bookmarks, slots } = data;
  const needClosed =
    data.sessions &&
    (q ? scope === 'any' || scope === 'closed' : mode === 'closed');
  const query = bookmarks && (scope === 'any' || scope === 'bookmark') ? q : '';
  useEffect(() => {
    if (!needClosed) {
      setClosed([]);
      return;
    }
    const api = chrome.sessions;
    if (!api) return;
    const changes = api.onChanged;
    let revision = 0;
    async function load() {
      const token = ++revision;
      const sessions = await api.getRecentlyClosed().catch(() => []);
      if (token === revision)
        setClosed(closedRows(sessions, chrome.runtime.getURL('')));
    }
    void load();
    changes.addListener(load);
    return () => {
      revision++;
      changes.removeListener(load);
    };
  }, [needClosed]);
  useEffect(() => {
    setFound(undefined);
    if (!query) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const nodes = await chrome.bookmarks.search(query);
        if (!stale) setFound({ query, rows: bookmarkRows(nodes) });
      } catch {
        if (!stale) setFound({ query, rows: [] });
      }
    }, 100);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);
  if (q)
    return searchRows(
      data,
      q,
      scope,
      query && found?.query === query ? found.rows : [],
      needClosed ? closed : [],
    );
  if (mode === 'numbered') return slots;
  if (mode === 'opened') return data.opened;
  if (mode === 'running') return running(data);
  if (!needClosed) return [];
  return closed.flatMap((row) => {
    if (!row.children) return [row];
    const count = row.children.length;
    const header = {
      ...row,
      name: t('窗口 · ' + count + ' 个标签页', 'Window · ' + count + ' tabs'),
    };
    return expanded.has(row.sessionId!) ? [header, ...row.children] : [header];
  });
}
