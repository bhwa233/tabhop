import {
  initial,
  webUrl,
  pickerBounds,
  type Bounds,
  defaults,
  preferences,
  numberOf,
  keys,
  usable,
  english,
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
  source?: number;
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

// captureVisibleTab 只能截取指定窗口的活动页。切页期间丢弃可能属于其他标签的画面。
async function snapshot(tabId: number, onlyMissing = false, retry = true) {
  const key = 'preview:' + tabId;
  const hidden = 'hidden:' + tabId;
  const cached = await chrome.storage.session.get(
    onlyMissing ? [key, hidden] : [hidden],
  );
  if (cached[hidden] || (onlyMissing && cached[key])) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active || tab.status !== 'complete') return;
    const data = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'jpeg',
    });
    const after = await chrome.tabs.get(tabId);
    if (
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
    const blob = await canvas.convertToBlob({ type: 'image/webp' });
    const image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    await chrome.storage.session.set({ [key]: image });
  } catch (error) {
    // 限流时只补试一次，不阻塞切换。重新检查编号、权限和活动页，避免串图。
    if (
      retry &&
      error instanceof Error &&
      /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/.test(error.message)
    ) {
      setTimeout(
        () =>
          void serial(async (state) => {
            if (state.prefs.capture && numberOf(state.bindings, tabId))
              await snapshot(tabId, true, false);
          }),
        1100,
      );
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
    if (!key)
      await chrome.storage.session.remove(['preview:' + id, 'hidden:' + id]);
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
async function clearPreviews() {
  const names = Object.keys(await chrome.storage.session.get(null)).filter(
    (k) => k.startsWith('preview:'),
  );
  if (names.length) await chrome.storage.session.remove(names);
}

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

async function activate(s: State, id: number, from?: number) {
  if (
    from !== undefined &&
    from !== id &&
    s.prefs.capture &&
    numberOf(s.bindings, from)
  )
    await snapshot(from);
  const tab = await chrome.tabs
    .update(id, { active: true })
    .catch(async (error) => {
      if ((await chrome.tabs.query({})).some((t) => t.id === id)) throw error;
      await forgetClosed(s, id);
    });
  if (tab) await chrome.windows.update(tab.windowId, { focused: true });
}
async function visit(s: State, key: string, from?: number) {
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
  if (id !== undefined) await activate(s, id, from);
}

function perform({
  command,
  tabId: id,
  key: slot,
  to,
  value,
  options,
  source,
}: Input) {
  return serial(async (s) => {
    const { bindings, saved, aliases, prefs } = s;
    const say = (zh: string, en: string) => (english(prefs) ? en : zh);
    if (command === 'preferences' && options) {
      const next = { ...prefs, ...options };
      await chrome.storage.local.set({ prefs: next });
      if (!next.capture) await clearPreviews();
      return;
    }
    if (command === 'restore') {
      if (!value) throw Error(say('记录已失效', 'Session expired'));
      if (!(await chrome.permissions.contains({ permissions: ['sessions'] })))
        throw Error(
          say('请先授权最近关闭功能', 'Allow recently closed tabs first'),
        );
      const result = await chrome.sessions.restore(value);
      const tab = result.tab ?? result.window?.tabs?.find((t) => t.active);
      if (tab?.id !== undefined) {
        await activate(s, tab.id);
      } else if (result.window?.id !== undefined)
        await chrome.windows.update(result.window.id, { focused: true });
      return;
    }
    if (['open', 'new-tab', 'new-window', 'web-search'].includes(command)) {
      if (!value || (command !== 'web-search' && !webUrl(value)))
        throw Error(say('仅支持普通网页', 'Only HTTP(S) pages are supported'));
      if (
        command === 'web-search' &&
        !(await chrome.permissions.contains({ permissions: ['search'] }))
      )
        throw Error(say('请先授权外部搜索', 'Allow web search first'));
      const origin =
        source !== undefined
          ? await chrome.tabs.get(source).catch(() => undefined)
          : undefined;
      const incognito = origin?.incognito ?? false;
      if (command === 'new-window') {
        await chrome.windows.create({ url: value, incognito });
        return;
      }
      if (command === 'open') {
        const match = byRecency(
          (await chrome.tabs.query({})).filter(
            (t) =>
              t.incognito === incognito && (t.pendingUrl || t.url) === value,
          ),
          s.recent,
        );
        const found =
          match.find((t) => t.windowId === origin?.windowId) ?? match[0];
        if (found?.id !== undefined) return activate(s, found.id, source);
      }
      const host = (
        await chrome.windows.getAll({ windowTypes: ['normal'] })
      ).filter((w) => w.incognito === incognito);
      const windowId = (host.find((w) => w.id === origin?.windowId) ?? host[0])
        ?.id;
      const url = command === 'web-search' ? 'about:blank' : value;
      const tab =
        windowId === undefined
          ? (await chrome.windows.create({ url, incognito }))?.tabs?.[0]
          : await chrome.tabs.create({ windowId, url, active: false });
      if (tab?.id === undefined)
        throw Error(say('无法打开网页', 'Cannot open page'));
      if (command === 'web-search')
        await chrome.search.query({ text: value, tabId: tab.id });
      return activate(s, tab.id, source);
    }
    if (command === 'purge') return clearPreviews();
    if (command === 'previous-tab') {
      const tabs = byRecency(
        (await chrome.tabs.query({})).filter(usable),
        s.recent,
      );
      const last = tabs.find((t) => t.id !== id);
      if (last?.id !== undefined) await activate(s, last.id, id);
      return;
    }
    if (command === 'activate' && id !== undefined)
      return activate(s, id, source);
    if (/^switch[1-9]$/.test(command)) return visit(s, command.slice(-1), id);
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
    if (command === 'toggle-preview' && old) {
      const key = 'hidden:' + id;
      if (value === 'hide') {
        await chrome.storage.session.set({ [key]: true });
        await chrome.storage.session.remove('preview:' + id);
      } else {
        await chrome.storage.session.remove(key);
        if (prefs.capture) await snapshot(id);
      }
      return;
    }
    if (command === 'preview') {
      if (old && prefs.capture) await snapshot(id, true);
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
        throw Error(
          say(
            '仅可保存普通窗口中未变化的 HTTP(S) 地址',
            'Only unchanged HTTP(S) addresses in normal windows can be saved.',
          ),
        );
      if (Object.values(saved).some((item) => item.url === url))
        throw Error(say('此网址已永久绑定', 'URL already saved'));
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
      throw Error(
        say('请先取消目标编号的永久绑定', 'Remove the saved binding first'),
      );
    if (old && old !== key) {
      delete bindings[old];
      if (saved[old]) swap(saved, old, key);
    }
    bindings[key] = id;
    await commit(s, before, !!saved[key]);
    if (prefs.notify) notify(say('已设为 ' + key + ' 号', 'Assigned ' + key));
    if (prefs.capture) await snapshot(id);
  });
}

async function forgetClosed(s: State, id: number, replacement?: number) {
  const key = numberOf(s.bindings, id);
  if (key) {
    await chrome.storage.session.remove(['preview:' + id, 'hidden:' + id]);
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
  if (s.prefs.capture && numberOf(s.bindings, id)) await snapshot(id, true);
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
  return serial(async (s) => {
    let key = numberOf(s.bindings, id);
    if (change.url) {
      if (key) {
        await chrome.storage.session.remove('preview:' + id);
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
    if (!key) return;
    if (change.status === 'loading') await badge(id, key);
    if (change.status === 'complete' && s.prefs.capture)
      await snapshot(id, true);
  });
});

async function initialize() {
  return serial(async (s) => {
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
  const win = await chrome.windows.get(tab.windowId);
  const url = new URL(chrome.runtime.getURL('picker.html'));
  url.searchParams.set('mode', mode);
  url.searchParams.set('origin', String(tab.id));
  const key = 'bounds:' + mode;
  const local = await chrome.storage.local.get(['prefs', key]);
  const prefs = { ...defaults, ...(local.prefs as Partial<Prefs>) };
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

async function openPanel(tab: chrome.tabs.Tab) {
  if (chrome.sidePanel?.open) {
    await chrome.sidePanel.open({ windowId: tab.windowId });
    await perform({ command: 'preview', tabId: tab.id });
  }
}

chrome.action.onClicked.addListener(openPanel);
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!tab) {
    if (/^switch[1-9]$/.test(command)) return perform({ command });
    return;
  }
  if (command === 'open-side-panel') {
    const windowId = tab.windowId;
    const port = panels.get(windowId);
    if (port) {
      port.postMessage('toggle');
      return;
    }
    return openPanel(tab);
  }
  if (!usable(tab)) return;
  if (command === 'assign-number' || command === 'switch-number') {
    await picker(tab, command === 'assign-number' ? 'assign' : 'switch');
    return;
  }
  return perform({ command, tabId: tab.id }).catch((e) => notify(e.message));
});
chrome.runtime.onMessage.addListener((input: Input, sender, respond) => {
  const path = sender.url?.split('?')[0];
  if (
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

chrome.runtime.onInstalled.addListener(() => {
  const en = !chrome.i18n.getUILanguage().startsWith('zh');
  const contexts: chrome.contextMenus.CreateProperties['contexts'] = [
    'page',
    'action',
  ];
  if (Object.hasOwn(chrome.contextMenus.ContextType, 'TAB'))
    contexts.push('tab');

  chrome.contextMenus.create({
    id: 'number',
    title: en ? 'Assign number' : '设置标签页编号',
    contexts,
  });
  for (const key of keys)
    chrome.contextMenus.create({
      id: 'set' + key,
      parentId: 'number',
      title: en ? 'Slot ' + key : key + ' 号',
      contexts,
    });
  chrome.contextMenus.create({
    id: 'clear',
    parentId: 'number',
    title: en ? 'Remove number' : '取消编号',
    contexts,
  });
  return initialize();
});
chrome.contextMenus.onClicked.addListener(({ menuItemId }, tab) =>
  perform({ command: String(menuItemId), tabId: tab?.id }).catch((e) =>
    notify(e.message),
  ),
);
