import {
  initial,
  type PreviewIndex,
  previewable,
  previewIndex,
  evictPreviews,
  previewPermission,
  pickerBounds,
  type Bounds,
  defaults,
  preferences,
  numberOf,
  keys,
  usable,
  resolveLocale,
  loadMessages,
  byRecency,
  type Session,
  type Local,
  type Bindings,
  type Prefs,
} from './shared.js';

type State = Session & Local;
type Input = {
  command: string;
  tabId?: number;
  key?: string;
  to?: string;
  value?: string;
  options?: Partial<Prefs>;
  focusedWindow?: number;
};
let pending = Promise.resolve();
let notificationTimer: ReturnType<typeof setTimeout>;

// 编号、拖动和还原都通过同一队列，避免并发读写覆盖另一条命令。
function serial(run: (s: State) => Promise<void>) {
  const task = pending.then(async () => {
    const [session, local] = await Promise.all([
      chrome.storage.session.get<Session>(initial),
      chrome.storage.local.get<Local>({ saved: {}, prefs: defaults }),
    ]);
    const s = { ...session, ...local, prefs: preferences(local.prefs) };
    await run(s);
  });
  pending = task.catch((error) => console.debug(error.message));
  return task;
}

// 截图独立于命令队列。任务标识也用于作废正在编码的旧图。
let captureQueue = Promise.resolve();
const previews = new Map<number, ReturnType<typeof setTimeout>>();
function cancelPreview(id: number) {
  clearTimeout(previews.get(id));
  previews.delete(id);
}
function schedulePreview(
  id: number,
  onlyMissing = false,
  delay = 0,
  retry = true,
) {
  if (onlyMissing && previews.has(id)) return;
  cancelPreview(id);
  const task = setTimeout(() => {
    const valid = () => previews.get(id) === task;
    captureQueue = captureQueue
      .then(() =>
        valid() ? snapshot(id, onlyMissing, valid, retry) : undefined,
      )
      .catch((error) => console.debug(error))
      .finally(() => {
        if (valid()) previews.delete(id);
      });
  }, delay);
  previews.set(id, task);
}

async function snapshot(
  tabId: number,
  onlyMissing: boolean,
  valid: () => boolean,
  retry: boolean,
) {
  const key = 'preview:' + tabId;
  const hidden = 'hidden:' + tabId;
  const { previewIndex: index, [hidden]: isHidden } =
    await chrome.storage.session.get({ previewIndex: {}, [hidden]: false });
  const previous = (index as PreviewIndex)[tabId];
  if (
    isHidden ||
    (previous && (onlyMissing || Date.now() - previous.time < 30000))
  )
    return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (
      !valid() ||
      !previewable(tab) ||
      !tab.active ||
      tab.discarded ||
      tab.status !== 'complete'
    )
      return;
    const data = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'jpeg',
    });
    const after = await chrome.tabs.get(tabId);
    if (
      !valid() ||
      !after.active ||
      after.windowId !== tab.windowId ||
      after.url !== tab.url
    )
      return;

    const response = await fetch(data);
    const bitmap = await createImageBitmap(await response.blob());
    // 会话内只保留卡片尺寸的 WebP，避免缓存整张高分辨率截图。
    const scale = Math.min(1, 480 / bitmap.width, 320 / bitmap.height);
    const canvas = new OffscreenCanvas(
      Math.round(bitmap.width * scale),
      Math.round(bitmap.height * scale),
    );
    canvas
      .getContext('2d')!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await canvas.convertToBlob({
      type: 'image/webp',
      quality: 0.65,
    });
    const image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    if (!valid()) return;
    // 仅最终索引更新串行化，截图和编码不会阻塞快捷键。
    await serial(async (s) => {
      if (!valid() || !canPreview(s, tabId)) return;
      const current = await previewIndex();
      current[tabId] = { bytes: image.length, time: Date.now() };
      const removed = evictPreviews(current);
      if (!current[tabId]) return;
      if (removed.length)
        await chrome.storage.session.remove(
          removed.map((id) => 'preview:' + id),
        );
      await chrome.storage.session.set({ [key]: image, previewIndex: current });
    });
  } catch (error) {
    // 限流时只补试一次，不阻塞切换。重新检查任务、权限和活动页，避免串图。
    if (
      retry &&
      error instanceof Error &&
      /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/.test(error.message)
    ) {
      if (valid()) schedulePreview(tabId, false, 1100, false);
    }
    // 没有临时授权、受限页面或 Chrome 截图限流时，编号和切换仍然可用。
    console.debug(
      '标签页缩略图未更新',
      tabId,
      error instanceof Error ? error.message : error,
    );
  }
}

function notify(message: string) {
  chrome.notifications.create(
    'setTab',
    {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icon.png'),
      title: 'TabHop',
      message,
      silent: true,
    },
    (id) => {
      clearTimeout(notificationTimer);
      notificationTimer = setTimeout(
        () => chrome.notifications.clear(id),
        3000,
      );
    },
  );
}

async function badge(id: number, text: string) {
  try {
    await chrome.action.setBadgeText({ tabId: id, text });
  } catch (error) {
    if ((await chrome.tabs.query({})).some((t) => t.id === id)) throw error;
  }
}

async function commit(s: State, before: Bindings, save = false) {
  if (save) await chrome.storage.local.set({ saved: s.saved });
  await chrome.storage.session.set({
    bindings: s.bindings,
    aliases: s.aliases,
  });
  const ids = new Set([...Object.values(before), ...Object.values(s.bindings)]);
  for (const id of ids) {
    if (id === undefined) continue;
    const key = numberOf(s.bindings, id);
    if (numberOf(before, id) === key) continue;
    if (!key && !s.prefs.allTabs) await dropPreview(id, true);
    await badge(id, key ?? '');
  }
}
function swap<T>(table: Record<string, T>, a: string, b: string) {
  const left = table[a],
    right = table[b];
  if (right === undefined) delete table[a];
  else table[a] = right;
  if (left === undefined) delete table[b];
  else table[b] = left;
}
function canPreview(s: State, id: number) {
  return s.prefs.capture && (s.prefs.allTabs || !!numberOf(s.bindings, id));
}

// 仅在命令队列中调用，防止清除后旧图写回。
async function dropPreview(id: number, forget = false) {
  cancelPreview(id);
  const index = await previewIndex();
  await chrome.storage.session.remove(
    forget ? ['preview:' + id, 'hidden:' + id] : 'preview:' + id,
  );
  if (index[id]) {
    delete index[id];
    await chrome.storage.session.set({ previewIndex: index });
  }
}

async function clearPreviews() {
  for (const id of previews.keys()) cancelPreview(id);
  const session = chrome.storage.session;
  const keys = session.getKeys
    ? await session.getKeys()
    : Object.keys(await session.get(null));
  const images = keys.filter((key) => key.startsWith('preview:'));
  if (images.length) await session.remove(images);
  await chrome.storage.session.set({ previewIndex: {} });
}

async function disableAllTabs(s: State) {
  await chrome.storage.local.set({ prefs: { ...s.prefs, allTabs: false } });
  await clearPreviews();
}

chrome.permissions.onRemoved.addListener(() =>
  serial(async (s) => {
    if (
      s.prefs.allTabs &&
      !(await chrome.permissions.contains(previewPermission))
    )
      await disableAllTabs(s);
  }),
);

// 只在网址完全相同时恢复。浏览器启动时不主动开页，按编号访问时才按需创建。
async function restore(s: State, tabs: chrome.tabs.Tab[]) {
  const before = { ...s.bindings };
  for (const [key, item] of Object.entries(s.saved)) {
    if (s.bindings[key] !== undefined) continue;
    const tab = tabs.find(
      (t) =>
        !t.incognito &&
        t.id !== undefined &&
        (t.pendingUrl || t.url) === item.url &&
        !numberOf(s.bindings, t.id),
    );
    if (tab?.id === undefined) continue;
    s.bindings[key] = tab.id;
    if (item.alias) s.aliases[tab.id] = item.alias;
  }
  if (keys.some((k) => before[k] !== s.bindings[k])) await commit(s, before);
}

async function activate(s: State, id: number, focusedWindow?: number) {
  const tab = await chrome.tabs
    .update(id, { active: true })
    .catch(async (error) => {
      if ((await chrome.tabs.query({})).some((t) => t.id === id)) throw error;
      await forgetClosed(s, id);
    });
  if (tab && tab.windowId !== focusedWindow)
    await chrome.windows.update(tab.windowId, { focused: true });
}
async function visit(
  s: State,
  key: string,
  from?: number,
  focusedWindow?: number,
) {
  const saved = s.saved[key];
  if (saved && s.bindings[key] === undefined) {
    await restore(s, await chrome.tabs.query({}));
    if (s.bindings[key] === undefined) {
      const tab = await chrome.tabs.create({
        url: saved.url,
        active: false,
        windowId:
          from === undefined
            ? undefined
            : (await chrome.tabs.get(from)).windowId,
      });
      const before = { ...s.bindings };
      s.bindings[key] = tab.id!;
      if (saved.alias) s.aliases[tab.id!] = saved.alias;
      await commit(s, before);
    }
  }
  const id = s.bindings[key];
  if (id !== undefined) await activate(s, id, focusedWindow);
}

function perform({
  command,
  tabId: id,
  key: slot,
  to,
  value,
  options,
  focusedWindow,
}: Input) {
  return serial(async (s) => {
    const { bindings, saved, aliases, prefs } = s;
    const messages = () => loadMessages(resolveLocale(prefs.language));
    if (command === 'preferences' && options) {
      const next = preferences({ ...prefs, ...options });
      if (!next.capture) next.allTabs = false;
      if (
        next.allTabs &&
        !(await chrome.permissions.contains(previewPermission))
      ) {
        throw Error((await messages()).permissionDenied);
      }
      await chrome.storage.local.set({ prefs: next });
      if (next.language !== prefs.language) await syncMenus(next.language);
      if (prefs.capture !== next.capture || prefs.allTabs !== next.allTabs) {
        if (!next.capture || prefs.allTabs) await clearPreviews();
        if (prefs.allTabs && !next.allTabs)
          await chrome.permissions.remove(previewPermission);
        if (next.capture) {
          const [active] = await chrome.tabs.query({
            active: true,
            lastFocusedWindow: true,
          });
          if (
            active?.active &&
            active.id &&
            (next.allTabs || numberOf(bindings, active.id))
          )
            schedulePreview(active.id, false, 1000);
        }
      }
      return;
    }
    if (command === 'purge') return clearPreviews();
    if (command === 'previous-tab') {
      const previous = s.recent.find((candidate) => candidate !== id);
      if (previous !== undefined) {
        const tab = await chrome.tabs.get(previous).catch(() => undefined);
        if (tab && usable(tab)) return activate(s, previous, focusedWindow);
      }
      const tabs = byRecency(
        (await chrome.tabs.query({})).filter(usable),
        s.recent,
      );
      const last = tabs.find((t) => t.id !== id);
      if (last?.id !== undefined) await activate(s, last.id, focusedWindow);
      return;
    }
    if (command === 'activate' && id !== undefined)
      return activate(s, id, focusedWindow);
    if (/^switch[1-9]$/.test(command))
      return visit(s, command.slice(-1), id, focusedWindow);
    const before = { ...bindings };
    if (
      command === 'swap' &&
      slot &&
      to &&
      keys.includes(slot) &&
      keys.includes(to)
    ) {
      swap(bindings, slot, to);
      swap(saved, slot, to);
      return commit(s, before, true);
    }
    if (command === 'forget' && slot) {
      delete saved[slot];
      if (id === undefined) delete bindings[slot];
      return commit(s, before, true);
    }
    if (command === 'alias' && slot && saved[slot] && id === undefined) {
      saved[slot].alias = value?.trim() || undefined;
      return commit(s, before, true);
    }
    if (id === undefined) return;
    const old = numberOf(bindings, id);
    if (command === 'toggle-preview') {
      const key = 'hidden:' + id;
      if (value === 'hide') {
        await chrome.storage.session.set({ [key]: true });
        await dropPreview(id);
      } else {
        await chrome.storage.session.remove(key);
        if (canPreview(s, id)) schedulePreview(id);
      }
      return;
    }
    if (command === 'preview') {
      if (canPreview(s, id)) schedulePreview(id, true, old ? 0 : 1000);
      return;
    }
    if (command === 'alias') {
      const name = value?.trim();
      if (name) aliases[id] = name;
      else delete aliases[id];
      if (old && saved[old]) saved[old].alias = name;
      return commit(s, before, !!old && !!saved[old]);
    }
    if (command === 'save' && old) {
      const tab = await chrome.tabs.get(id);
      const url = tab.url;
      if (
        !url ||
        !/^https?:\/\//.test(url) ||
        tab.incognito ||
        new URL(url).username ||
        new URL(url).password ||
        url !== value
      )
        throw Error((await messages()).invalidUrl);
      if (Object.values(saved).some((item) => item.url === url))
        throw Error((await messages()).duplicateUrl);
      saved[old] = { url, alias: aliases[id] };
      return commit(s, before, true);
    }
    if (command === 'clear') {
      if (!old) return;
      delete bindings[old];
      delete saved[old];
      return commit(s, before, true);
    }
    if (!/^set[1-9]$/.test(command)) return;
    const key = command.slice(-1);
    if (key !== old && saved[key])
      throw Error((await messages()).protectedSlot);
    if (old && old !== key) {
      delete bindings[old];
      if (saved[old]) swap(saved, old, key);
    }
    bindings[key] = id;
    await commit(s, before, !!saved[key]);
    if (prefs.notify) notify((await messages()).assigned.replace('{n}', key));
    if (prefs.capture) schedulePreview(id);
  });
}

async function forgetClosed(s: State, id: number, replacement?: number) {
  const key = numberOf(s.bindings, id);
  await dropPreview(id, true);
  if (key) {
    if (replacement === undefined) delete s.bindings[key];
    else {
      s.bindings[key] = replacement;
      await badge(replacement, key);
    }
  }
  if (replacement !== undefined && s.aliases[id])
    s.aliases[replacement] = s.aliases[id];
  delete s.aliases[id];
  const replaceId = (ids: number[]) =>
    ids.flatMap((v) =>
      v !== id ? [v] : replacement === undefined ? [] : [replacement],
    );
  s.recent = replaceId(s.recent);
  s.opened = replaceId(s.opened);
  await chrome.storage.session.set({
    bindings: s.bindings,
    aliases: s.aliases,
    recent: s.recent,
    opened: s.opened,
  });
}

async function record(s: State, tab: chrome.tabs.Tab) {
  if (!usable(tab)) return;
  const id = tab.id!;
  if (s.recent[0] !== id) {
    s.recent = [id, ...s.recent.filter((t) => t !== id)];
    await chrome.storage.session.set({ recent: s.recent });
  }
  if (canPreview(s, id)) schedulePreview(id, false, 1000);
}

// 记录创建顺序，激活、导航和跨窗口移动不改变顺序。
chrome.tabs.onCreated.addListener((tab) => {
  if (!usable(tab)) return;
  const id = tab.id!;
  return serial(async (s) => {
    await chrome.storage.session.set({
      opened: [id, ...s.opened.filter((v) => v !== id)],
    });
  });
});
chrome.tabs.onRemoved.addListener((id) => serial((s) => forgetClosed(s, id)));
chrome.tabs.onReplaced.addListener((next, old) =>
  serial((s) => forgetClosed(s, old, next)),
);
chrome.tabs.onActivated.addListener(({ tabId, windowId }) =>
  serial(async (s) => {
    if (windowId !== undefined && !(await chrome.windows.get(windowId)).focused)
      return;
    const tab = await chrome.tabs.get(tabId);
    if (tab.active) await record(s, tab);
  }),
);
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId < 0) return;
  return serial(async (s) => {
    const [tab] = await chrome.tabs.query({ windowId, active: true });
    if (tab) await record(s, tab);
  });
});
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (!change.url && !change.status) return;
  if (!change.url && change.status === 'complete' && tab && !tab.active) return;
  return serial(async (s) => {
    let key = numberOf(s.bindings, id);
    if (change.url) {
      if (key || s.prefs.allTabs) await dropPreview(id);
      if (key) {
        if (s.saved[key] && s.saved[key].url !== change.url) {
          const before = { ...s.bindings };
          delete s.bindings[key];
          delete s.aliases[id];
          await commit(s, before);
        }
      }
      if (tab) await restore(s, [tab]);
      key = numberOf(s.bindings, id);
    }
    if (key && change.status === 'loading') await badge(id, key);
    if (
      canPreview(s, id) &&
      (change.status === 'complete' ||
        (change.url && tab?.status === 'complete'))
    )
      schedulePreview(id, false, 1000);
  });
});

async function initialize() {
  return serial(async (s) => {
    if (
      s.prefs.allTabs &&
      !(await chrome.permissions.contains(previewPermission))
    ) {
      await disableAllTabs(s);
      s.prefs.allTabs = false;
    }
    await syncMenus(s.prefs.language);
    const tabs = (await chrome.tabs.query({})).filter(usable);
    await restore(s, tabs);
    if (!s.recent.length) {
      const [current] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      if (current) await record(s, current);
    }
  });
}
chrome.runtime.onStartup.addListener(initialize);

// 用侧边栏的连接同步判断各窗口状态。open 必须在用户手势内调用，不能先等存储读取。
const panels = new Map<number, chrome.runtime.Port>();
chrome.runtime.onConnect.addListener((port) => {
  if (
    !port.name.startsWith('panel:') ||
    port.sender?.url !== chrome.runtime.getURL('sidepanel.html')
  )
    return;
  const id = Number(port.name.split(':')[1]);
  panels.set(id, port);
  port.onDisconnect.addListener(() => {
    if (panels.get(id) === port) panels.delete(id);
  });
});

async function picker(tab: chrome.tabs.Tab, mode: string) {
  const url = new URL(chrome.runtime.getURL('picker.html'));
  url.searchParams.set('mode', mode);
  url.searchParams.set('origin', String(tab.id));
  const key = 'bounds:' + mode;
  const [win, local] = await Promise.all([
    chrome.windows.get(tab.windowId),
    chrome.storage.local.get(['prefs', key]),
  ]);
  const prefs = { ...defaults, ...(local.prefs as Partial<Prefs>) };
  url.searchParams.set('theme', prefs.theme);
  url.searchParams.set('locale', resolveLocale(prefs.language));
  const bounds = pickerBounds(mode, win, (local[key] as Bounds) || {}, prefs);
  const create = (size: Bounds) =>
    chrome.windows.create({
      url: url.href,
      type: 'popup',
      focused: true,
      ...size,
    });
  // 屏幕或显示器布局变化后，交给浏览器重新选择可见位置。
  await create(bounds).catch(() => {
    const { width, height } = pickerBounds(mode, win, {}, prefs);
    return create({ width, height });
  });
}

async function togglePanel(tab: chrome.tabs.Tab) {
  const port = panels.get(tab.windowId);
  if (port) {
    port.postMessage('toggle');
    return;
  }
  if (chrome.sidePanel?.open) {
    await chrome.sidePanel.open({ windowId: tab.windowId });
    await perform({ command: 'preview', tabId: tab.id });
  }
}

chrome.action.onClicked.addListener(togglePanel);
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!tab) {
    if (/^switch[1-9]$/.test(command)) return perform({ command });
    return;
  }
  if (command === 'open-side-panel') return togglePanel(tab);
  if (command === 'assign-number' || command === 'switch-number') {
    const mode = command === 'assign-number' ? 'assign' : 'switch';
    if (usable(tab)) return picker(tab, mode);
    const url = tab.url || tab.pendingUrl;
    if (
      tab.id !== undefined &&
      url?.startsWith(chrome.runtime.getURL('picker.html') + '?') &&
      new URL(url).searchParams.get('mode') === mode
    ) {
      await chrome.tabs.remove(tab.id);
    }
    return;
  }
  if (!usable(tab)) return;
  return perform({ command, tabId: tab.id, focusedWindow: tab.windowId }).catch(
    (e) => notify(e.message),
  );
});
chrome.runtime.onMessage.addListener((input: Input, sender, respond) => {
  const path = sender.url?.split('?')[0];
  if (
    !(
      path === chrome.runtime.getURL('options.html') &&
      ['preferences', 'purge'].includes(input.command)
    ) &&
    !['sidepanel', 'picker'].some(
      (name) => path === chrome.runtime.getURL(name + '.html'),
    )
  )
    return;
  perform(input).then(
    () => respond({ ok: true }),
    (error) => respond({ error: error.message }),
  );
  return true;
});

async function syncMenus(language: string) {
  const messages = await loadMessages(resolveLocale(language));
  await chrome.contextMenus.removeAll();
  const contexts: chrome.contextMenus.CreateProperties['contexts'] = [
    'page',
    'action',
  ];
  if (Object.hasOwn(chrome.contextMenus.ContextType, 'TAB'))
    contexts.push('tab');

  chrome.contextMenus.create({
    id: 'number',
    title: messages.assignNumber,
    contexts,
  });
  for (const key of keys)
    chrome.contextMenus.create({
      id: 'set' + key,
      parentId: 'number',
      title: messages.slot.replace('{n}', key),
      contexts,
    });
  chrome.contextMenus.create({
    id: 'clear',
    parentId: 'number',
    title: messages.unassign,
    contexts,
  });
}
chrome.runtime.onInstalled.addListener(initialize);
chrome.contextMenus.onClicked.addListener(({ menuItemId }, tab) =>
  perform({ command: String(menuItemId), tabId: tab?.id }).catch((e) =>
    notify(e.message),
  ),
);
