import { useClosedTabs } from './use-closed-tabs';
import { loadPinyin, running, searchRows } from './results';
import {
  Fragment,
  startTransition,
  useCallback,
  lazy,
  Suspense,
  useMemo,
  useLayoutEffect,
  useState,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  AppWindow,
  Hash,
  History,
  Pin,
  Volume2,
  Sun,
  Moon,
  ArrowDownUp,
  ArrowLeft,
  Check,
  CircleAlert,
  Grid2X2,
  LayoutGrid,
  List,
  Plus,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupButton,
} from '@/components/ui/input-group';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuGroup,
} from '@/components/ui/dropdown-menu';

import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Empty,
  EmptyTitle,
  EmptyHeader,
  EmptyMedia,
  EmptyDescription,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';
import { keys } from './shared';
import {
  data,
  subscribe,
  t,
  shortcuts,
  host,
  panel,
  picker,
  assigning,
  switching,
  closePanel,
  type Item,
  type Run,
} from './model';
import {
  Visual,
  usePreview,
  Icon,
  TabRow,
  dropSlot,
  EditDialog,
  type Edit,
} from './tab-row';
const Settings = lazy(async () => ({
  default: (await import('./settings')).Settings,
}));

declare global {
  interface Window {
    tabHopStartup?: AbortController;
    tabHopDigit?: { digit: string; shiftKey: boolean };
  }
}

const theme = matchMedia('(prefers-color-scheme: dark)');
function syncTheme() {
  document.documentElement.classList.toggle(
    'dark',
    data.prefs.theme === 'auto' ? theme.matches : data.prefs.theme === 'dark',
  );
}
syncTheme();
subscribe(syncTheme);
theme.addEventListener('change', syncTheme);
const screen = assigning ? 'assigning' : switching ? 'switching' : 'panel';
const wideWindow = matchMedia('(min-width: 720px)');
function watchWidth(listener: () => void) {
  wideWindow.addEventListener('change', listener);
  return () => wideWindow.removeEventListener('change', listener);
}
const categoryIcons = {
  numbered: Hash,
  running: AppWindow,
  recent: History,
  pinned: Pin,
  playing: Volume2,
};
type Category = keyof typeof categoryIcons;
const categories = Object.keys(categoryIcons) as Category[];
const getData = () => data;
function App({
  initialQuery,
  explicit,
}: {
  initialQuery: string;
  explicit: boolean;
}) {
  const model = useSyncExternalStore(subscribe, getData);
  const { prefs, slots, items, current, locale } = model;
  const [mode, setMode] = useState<Category>(
    switching && !slots.length ? 'running' : 'numbered',
  );
  const [recentMode, setRecentMode] = useState('opened');
  const closed = mode === 'recent' && recentMode === 'closed';
  const { rows: history, failed } = useClosedTabs(closed);
  const [query, setQuery] = useState(initialQuery);
  const [cursor, setCursor] = useState(initialQuery ? 0 : -1);
  const [settings, setSettings] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState('');
  const positions = useRef<Record<string, number>>({});
  const activeSection = mode === 'recent' ? recentMode : mode;
  const section = settings
    ? 'settings'
    : query.trim()
      ? closed
        ? 'closed-search'
        : 'search'
      : activeSection;
  useEffect(() => {
    const list =
      switching && !settings ? document.getElementById('list') : null;
    const area = list ?? window;
    const remember = () => {
      positions.current[section] = list?.scrollTop ?? window.scrollY;
    };
    area.scrollTo(0, positions.current[section] || 0);
    area.addEventListener('scroll', remember);
    return () => area.removeEventListener('scroll', remember);
  }, [section, settings]);
  useEffect(() => {
    if (switching && query) document.getElementById('list')?.scrollTo(0, 0);
  }, [query]);
  const [explicitSearch, setExplicitSearch] = useState(explicit);
  const [draft, setDraft] = useState<string | null>(null);
  const composing = useRef(false);
  function commitSearch(value: string) {
    setDraft(null);
    setQuery(value);
    setCursor(value ? 0 : -1);
    setError('');
  }
  const search = useRef<HTMLInputElement>(null);

  const currentId = current?.id;
  const labels = {
    numbered: t('numbered'),
    running: t('openTabs'),
    recent: t('recent'),
    pinned: t('pinned'),
    playing: t('playing'),
  };
  const pinned = useMemo(
    () =>
      items
        .filter((r) => r.tab?.pinned)
        .sort(
          (a, b) =>
            Number(a.other) - Number(b.other) ||
            a.tab!.windowId - b.tab!.windowId ||
            a.tab!.index - b.tab!.index,
        ),
    [items],
  );
  const playing = useMemo(
    () => model.recent.filter((r) => r.tab?.audible),
    [model.recent],
  );
  const counts: Partial<Record<Category, number>> = {
    numbered: slots.length,
    running: items.length,
    pinned: pinned.length,
    playing: playing.length,
  };
  const q = query.trim().toLowerCase();
  const layout = prefs.layout;
  const [phonetic, setPhonetic] = useState(false);
  const needsPinyin =
    !phonetic &&
    /^[a-z]+$/.test(q) &&
    (closed ? (history ?? []) : [...items, ...slots]).some((row) =>
      /[\u3400-\u9fff]/.test(row.name + (row.tab?.title || '')),
    );
  useEffect(() => {
    if (needsPinyin && !phonetic)
      void loadPinyin().then(() => setPhonetic(true));
  }, [needsPinyin, phonetic]);
  const results = useMemo(() => {
    if (closed)
      return q
        ? searchRows({ recent: history ?? [], slots: [] }, q)
        : (history ?? []);
    if (q) return searchRows(model, q);
    switch (mode) {
      case 'numbered':
        return slots;
      case 'recent':
        return model.opened;
      case 'pinned':
        return pinned;
      case 'playing':
        return playing;
      default:
        return running(model);
    }
  }, [model, mode, q, phonetic, closed, history, pinned, playing]);
  const wide = useSyncExternalStore(watchWidth, () => wideWindow.matches);
  const split =
    switching &&
    wide &&
    layout === 'list' &&
    prefs.widePreview &&
    results.length > 0;
  const selected = results[cursor] ?? results[0];
  const selectedPreview = usePreview(split ? selected : undefined);
  const searching = explicitSearch || !!(draft ?? query);

  const windows = [...new Set(items.map((r) => r.tab!.windowId))];
  function heading(row: Item) {
    if (closed) return '';
    if (q) return row.key ? labels.numbered : labels.running;
    if ((mode === 'running' || mode === 'pinned') && row.tab)
      return row.other
        ? t('windowPrefix') + (windows.indexOf(row.tab.windowId) + 1)
        : t('currentWindow');
    return '';
  }
  function emptyTitle() {
    if (closed && failed) return t('sessionsFailed');
    if (q) return t('noMatchingTabs');
    if (closed) return t('noClosedTabs');
    if (mode === 'pinned') return t('noPinnedTabs');
    if (mode === 'playing') return t('noPlayingTabs');
    if (mode === 'numbered') return t('noNumberedTabs');
    return t('noOpenTabs');
  }
  const title = assigning
    ? t('assignTabNumber')
    : switching
      ? t('switchTabs')
      : 'TabHop';
  const unbound =
    Object.keys(shortcuts).length > 0 &&
    ['assign-number', 'switch-number', 'previous-tab', 'open-side-panel'].some(
      (k) => !shortcuts[k],
    );
  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : locale;
  }, [locale]);
  useEffect(() => setError(''), [currentId]);
  useEffect(() => {
    if (settings) setExplicitSearch(false);
  }, [settings]);
  const run = useCallback<Run>(
    async (command, tabId = currentId, extra = {}) => {
      setError('');
      const reply = await chrome.runtime.sendMessage({
        command,
        tabId,
        focusedWindow: panel ? current?.tab?.windowId : undefined,
        ...extra,
      });
      if (reply.error) {
        setError(reply.error);
        return false;
      }
      const jumped =
        command === 'activate' ||
        command === 'previous-tab' ||
        command.startsWith('switch');
      if (picker && (jumped || command.startsWith('set'))) window.close();
      else if (jumped && panel && prefs.closeAfter) await closePanel();
      return true;
    },
    [currentId, current?.tab?.windowId, prefs.closeAfter],
  );
  const unbind = useCallback(
    (row: Item) => {
      if (row.saved) setEdit({ type: 'forget', row });
      else void run('clear', row.id);
    },
    [run],
  );
  function assign(key: string) {
    if (!current) {
      if (picker) window.close();
      return;
    }
    if (current.key === key && !picker) unbind(current);
    else void run('set' + key);
  }
  const jump = useCallback(
    (row: Item) => {
      if (row.sessionId) {
        setError('');
        void chrome.sessions
          .restore(row.sessionId)
          .then(() => {
            if (picker) window.close();
            else if (panel && prefs.closeAfter) void closePanel();
          })
          .catch(() => setError(t('restoreFailed')));
      } else if (row.key) void run('switch' + row.key);
      else void run('activate', row.id);
    },
    [run, prefs.closeAfter],
  );
  useLayoutEffect(() => {
    function handleDigit(digit: string, shiftKey: boolean) {
      if (assigning) assign(digit);
      else if (shiftKey && currentId !== undefined) void run('set' + digit);
      else if (slots.some((row) => row.key === digit))
        void run('switch' + digit);
      else setError(t('unassignedNumber'));
    }
    function handle(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        (e.shiftKey && e.key === 'Enter') ||
        edit ||
        document.querySelector('[role=menu]')
      )
        return;
      const focused = document.activeElement === search.current;
      const typing = focused && (panel || explicitSearch || !!(draft ?? query));
      // 候选词的数字、空格、方向键和确认键全部交给输入法。
      if (
        composing.current ||
        e.isComposing ||
        e.keyCode === 229 ||
        e.key === 'Process'
      )
        return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (settings) setSettings(false);
        else if (typing || query) {
          commitSearch('');
          setExplicitSearch(false);
          if (panel) search.current?.blur();
          else search.current?.focus();
        } else if (panel) void closePanel();
        else window.close();
        return;
      }
      if (
        settings ||
        (document.activeElement?.closest('[role=tablist]') &&
          ['ArrowLeft', 'ArrowRight'].includes(e.key))
      )
        return;
      if (
        !assigning &&
        !typing &&
        !query &&
        ['ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.key === 'ArrowRight' ? 1 : -1;
        const next =
          (categories.indexOf(mode) + step + categories.length) %
          categories.length;
        setMode(categories[next]);
        setError('');
        setCursor(-1);
        return;
      }
      if (e.key === '/' && !typing && !assigning && !query) {
        setExplicitSearch(true);
        e.preventDefault();
        search.current?.focus();
        return;
      }
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      if (digit && !typing && !query) {
        e.preventDefault();
        if (e.repeat) return;
        handleDigit(digit, e.shiftKey);
        return;
      }
      if (switching && !focused && e.key.length === 1 && e.key !== ' ') {
        // 让浏览器负责本次按键的默认输入，避免重复插入或丢失首字。
        search.current?.focus();
        return;
      }
      const count = assigning ? keys.length : results.length;
      if (!count) return;
      if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp' ||
        (assigning && ['ArrowLeft', 'ArrowRight'].includes(e.key))
      ) {
        e.preventDefault();
        const step =
          assigning && ['ArrowDown', 'ArrowUp'].includes(e.key) ? 3 : 1;
        const down = e.key === 'ArrowDown' || e.key === 'ArrowRight';
        const index =
          cursor < 0
            ? down
              ? 0
              : count - 1
            : (cursor + (down ? step : -step) + count) % count;
        setCursor(index);
        document
          .getElementById('row-' + index)
          ?.scrollIntoView({ block: 'nearest' });
      } else if (
        e.key === 'Enter' &&
        !e.repeat &&
        (cursor >= 0 || focused || document.activeElement === document.body)
      ) {
        e.preventDefault();
        if (assigning) {
          if (cursor >= 0) assign(keys[cursor]);
          else if (current?.key) window.close();
        } else if (selected) {
          jump(selected);
        }
      }
    }
    window.tabHopStartup?.abort();
    delete window.tabHopStartup;
    if (window.tabHopDigit) {
      const digit = window.tabHopDigit;
      delete window.tabHopDigit;
      handleDigit(digit.digit, digit.shiftKey);
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  const controls = (
    <div className="flex items-center gap-1">
      {panel && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" title={t('appearance')}>
              {prefs.theme === 'dark' ? <Moon /> : <Sun />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {Object.entries({
              auto: t('system'),
              light: t('light'),
              dark: t('dark'),
            }).map(([key, label]) => (
              <DropdownMenuItem
                key={key}
                onSelect={() =>
                  void run('preferences', undefined, {
                    options: { theme: key },
                  })
                }
              >
                {label}
                {prefs.theme === key && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Button
        variant="ghost"
        size="icon-sm"
        id="settings"
        className={cn(unbound && 'unbound')}
        title={t('settings')}
        onClick={() => {
          if (panel)
            void chrome.runtime
              .openOptionsPage()
              .catch((error) => setError(error.message));
          else startTransition(() => setSettings(true));
        }}
      >
        <Settings2 />
      </Button>
      {picker && (
        <Button
          variant="ghost"
          size="icon-sm"
          title={t('close')}
          onClick={() => window.close()}
        >
          <X />
        </Button>
      )}
    </div>
  );
  const previous = (
    <Button
      variant="ghost"
      size="sm"
      id="previous"
      disabled={!items.some((r) => r.id !== currentId)}
      onClick={() => run('previous-tab')}
    >
      <ArrowLeft data-icon="inline-start" />
      {t('previous')}
      {shortcuts['previous-tab'] && <Kbd>{shortcuts['previous-tab']}</Kbd>}
    </Button>
  );
  const currentNumber = current?.key && (
    <Badge variant="secondary">
      {t('numberPrefix')}
      {current.key}
    </Badge>
  );
  const currentPage = (
    <div className="page-info">
      {current ? (
        <>
          <Icon row={current} />
          <div className="flex flex-col min-w-0" title={current.url}>
            <strong className="truncate font-medium">{current.name}</strong>
            {assigning && prefs.domain && (
              <small className="text-muted-foreground truncate">
                {host(current.url)}
              </small>
            )}
          </div>
        </>
      ) : (
        <small>{t('selectAWebPageFirst')}</small>
      )}
    </div>
  );
  const numbers = (
    <div id="numbers">
      {keys.map((key) => {
        const row = slots.find((r) => r.key === key);
        const selected = !!row && row.id !== undefined && row.id === currentId;
        return (
          <Button
            size="sm"
            key={key}
            variant={selected ? 'default' : row ? 'secondary' : 'outline'}
            className="min-w-0 px-0"
            aria-pressed={selected}
            disabled={!current}
            title={
              selected
                ? t('unassign')
                : row
                  ? t('replacePrefix') + row.name
                  : t('assignPrefix') + key
            }
            {...dropSlot(key, run)}
            onClick={() => assign(key)}
          >
            {key}
          </Button>
        );
      })}
    </div>
  );
  const searchBox = (
    <InputGroup>
      <InputGroupAddon>
        <Search />
      </InputGroupAddon>
      <InputGroupInput
        id="search"
        ref={search}
        autoFocus={switching}
        onFocus={() => {
          if (panel) setExplicitSearch(true);
        }}
        onClick={() => setExplicitSearch(true)}
        onBlur={() => {
          setExplicitSearch(false);
          if (composing.current) {
            composing.current = false;
            setDraft(null);
          }
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(e) => {
          composing.current = false;
          commitSearch(e.currentTarget.value);
        }}
        value={draft ?? query}
        autoComplete="off"
        spellCheck={false}
        placeholder={
          closed ? t('recentlyClosed') : t('searchTabsUrlsOrAliases')
        }
        aria-label={t('searchTabs')}
        onChange={(e) => {
          if (composing.current) setDraft(e.target.value);
          else commitSearch(e.target.value);
        }}
      />
      <InputGroupAddon align="inline-end">
        {query ? (
          <InputGroupButton
            size="icon-xs"
            aria-label={t('clear')}
            onClick={() => {
              commitSearch('');
              search.current?.focus();
            }}
          >
            <X />
          </InputGroupButton>
        ) : (
          <Kbd>/</Kbd>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
  const modes = (
    <Tabs
      value={mode}
      onValueChange={(value) => {
        setMode(value as Category);
        commitSearch('');
        if (switching) search.current?.focus();
      }}
    >
      <TabsList id="modes">
        {categories.map((value) => {
          const Icon = categoryIcons[value];
          const extra = value === 'pinned' || value === 'playing';
          const label = labels[value];
          const title =
            counts[value] === undefined
              ? label
              : label + ' (' + counts[value] + ')';
          return (
            <TabsTrigger
              key={value}
              value={value}
              data-mode={value}
              title={title}
              aria-label={title}
            >
              <Icon
                className={cn(
                  !extra && 'compact-icon',
                  value === 'playing' && playing.length > 0 && 'text-blue-500',
                )}
              />
              <span className={extra ? 'extra-label' : undefined}>
                {label}
                {value === 'numbered' && ' ' + slots.length}
              </span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
  const layouts = [
    { name: 'list', label: t('list'), icon: List },
    { name: 'cards', label: t('grid'), icon: LayoutGrid },
    { name: 'icons', label: t('icons'), icon: Grid2X2 },
  ];
  const LayoutIcon = layouts.find((l) => l.name === layout)!.icon;
  const layoutMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          id="layout"
          aria-label={t('changeView')}
        >
          <LayoutIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          {layouts.map(({ name, label, icon: Symbol }) => (
            <DropdownMenuItem
              key={name}
              data-layout={name}
              onSelect={() => {
                void run('preferences', undefined, {
                  options: { layout: name },
                });
              }}
            >
              <Symbol />
              {label}
              {layout === name && <Check className="ml-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {layout === 'cards' && (
          <DropdownMenuGroup className="border-t mt-1 pt-1">
            <p className="px-2 py-1 text-xs text-muted-foreground">
              {t('cardSize')}
            </p>
            {Object.entries({
              small: t('small'),
              medium: t('medium'),
              large: t('large'),
            }).map(([size, label]) => (
              <DropdownMenuItem
                key={size}
                onSelect={() =>
                  void run('preferences', undefined, { options: { size } })
                }
              >
                {label}
                {prefs.size === size && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (settings)
    return (
      <Suspense fallback={null}>
        <Settings
          t={t}
          shortcuts={shortcuts}
          quick={switching}
          prefs={prefs}
          run={run}
          back={() => setSettings(false)}
        />
      </Suspense>
    );
  return (
    <div className={cn('shell', screen)}>
      {!switching && (
        <header className="bar">
          <img className="brand" src="icon32.png" alt="TabHop" />
          <h1>{title}</h1>
          {assigning && shortcuts['assign-number'] && (
            <Kbd>{shortcuts['assign-number']}</Kbd>
          )}

          {controls}
        </header>
      )}
      <main>
        {panel && (
          <section className="assign-section">
            <div className="line">
              <h2>{t('numberThisTab')}</h2>
              {currentNumber}
            </div>
            {currentPage}
            {numbers}
          </section>
        )}
        {assigning && (
          <section className="active-summary">
            {currentPage}
            {currentNumber}
          </section>
        )}
        {!assigning && (
          <section className="tools">
            {panel && (
              <div className="line">
                <h2>{t('switchTabs')}</h2>
                {previous}
              </div>
            )}
            <div className="search-line">
              {searchBox}
              {switching && controls}
            </div>
            <div className="line filters">
              {q ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    commitSearch('');
                    if (switching) search.current?.focus();
                  }}
                >
                  <ArrowLeft />
                  {t('results')} · {results.length}
                </Button>
              ) : (
                modes
              )}

              <div className="flex gap-1">
                {!q && mode === 'running' && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        id="sort"
                        size="icon-sm"
                        variant="ghost"
                        title={t('sort')}
                      >
                        <ArrowDownUp />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {Object.entries({
                        index: t('tabOrder'),
                        recent: t('lastAccessed'),
                        domain: t('domain'),
                        title: t('title'),
                      }).map(([sort, label]) => (
                        <DropdownMenuItem
                          key={sort}
                          onSelect={() =>
                            void run('preferences', undefined, {
                              options: { sort },
                            })
                          }
                        >
                          {label}
                          {prefs.sort === sort && <Check className="ml-auto" />}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                {layoutMenu}
              </div>
            </div>
            {mode === 'recent' && (!q || closed) && (
              <Tabs
                value={recentMode}
                onValueChange={(value) => {
                  setRecentMode(value);
                  commitSearch('');
                  if (switching) search.current?.focus();
                }}
              >
                <TabsList variant="line" id="recent-modes">
                  <TabsTrigger value="opened">
                    {t('recentlyOpened')}
                  </TabsTrigger>
                  <TabsTrigger value="closed">
                    {t('recentlyClosed')}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            )}
          </section>
        )}
        {error && (
          <Alert variant="destructive" className="mb-3">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {assigning ? (
          <div id="list" className="pad">
            {keys.map((key, i) => {
              const row = slots.find((r) => r.key === key);
              const selected = key === current?.key;
              return (
                <Button
                  id={'row-' + i}
                  key={key}
                  disabled={!current}
                  variant="outline"
                  className={cn(
                    'row pad-key',
                    !row && 'vacant',
                    selected && 'current',
                    cursor === i && 'cursor',
                  )}
                  data-slot-id={key}
                  title={row?.name}
                  onClick={() => assign(key)}
                >
                  <span className="line">
                    <Kbd>{key}</Kbd>
                    {selected ? (
                      <Check data-icon="inline-end" />
                    ) : !row ? (
                      <Plus data-icon="inline-end" />
                    ) : null}
                  </span>
                  {row && <Visual row={row} />}
                  <span className="pad-name">
                    {row ? (
                      <>
                        <Icon row={row} />
                        <span className="truncate">{row.name}</span>
                      </>
                    ) : (
                      t('available')
                    )}
                  </span>
                </Button>
              );
            })}
          </div>
        ) : (
          <div className={cn('results', split && 'split')}>
            <div id="list" className={cn(layout, prefs.size)}>
              {results.map((row, i) => (
                <Fragment
                  key={
                    row.id ??
                    (row.sessionId
                      ? 'session' + row.sessionId
                      : 'saved' + row.key)
                  }
                >
                  {heading(row) &&
                    (i === 0 || heading(row) !== heading(results[i - 1])) && (
                      <h3 className="section-title">{heading(row)}</h3>
                    )}
                  <TabRow
                    action={
                      !q && (mode === 'playing' || mode === 'pinned')
                        ? mode
                        : undefined
                    }
                    row={row}
                    shortcut={shortcuts['switch' + row.key]}
                    point={split ? setCursor : undefined}
                    cursor={cursor === i}
                    index={i}
                    layout={layout}
                    run={run}
                    jump={jump}
                    edit={setEdit}
                    unbind={unbind}
                    fail={setError}
                  />
                </Fragment>
              ))}
              {!results.length && (!closed || history || failed) && (
                <Empty className="col-span-full border border-dashed">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      {q ? <Search /> : <AppWindow />}
                    </EmptyMedia>
                    <EmptyTitle>{emptyTitle()}</EmptyTitle>
                    <EmptyDescription>
                      {q
                        ? t('searchHint')
                        : mode !== 'numbered'
                          ? null
                          : t('assignHint')}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </div>
            {split && selected && (
              <aside className="side-preview" aria-label={t('pagePreview')}>
                <Visual row={selected} />
                <div className="flex items-start gap-2">
                  {selected.key && <Kbd>{selected.key}</Kbd>}
                  <strong className="line-clamp-3 break-all">
                    {selected.name}
                  </strong>
                </div>
                {prefs.domain && selectedPreview && (
                  <small className="truncate text-muted-foreground">
                    {host(selected.url)}
                  </small>
                )}
                {selected.id !== undefined && selected.id === currentId && (
                  <Badge variant="secondary">{t('currentTab')}</Badge>
                )}
              </aside>
            )}
          </div>
        )}
      </main>
      <footer>
        {!searching && (
          <span>
            <Kbd>1–9</Kbd>
            {assigning ? t('assign') : t('switch')}
          </span>
        )}
        {picker ? (
          <>
            <span>
              <Kbd>↑ ↓</Kbd>
              {t('select')}
            </span>
            <span>
              <Kbd>Enter</Kbd>
              {t('confirm')}
            </span>
            <span>
              <Kbd>Esc</Kbd>
              {searching ? t('exitSearch') : t('close')}
            </span>
          </>
        ) : (
          <span>
            <Kbd>Shift</Kbd> + <Kbd>1–9</Kbd>
            {t('assign')}
          </span>
        )}
      </footer>
      {edit && <EditDialog edit={edit} run={run} close={() => setEdit(null)} />}
    </div>
  );
}
// 不能在输入法组词时替换输入节点，否则第一个候选词会丢失。
function mount() {
  const early = document.querySelector<HTMLInputElement>('#early-search');
  if (early?.dataset.composing) {
    early.addEventListener('compositionend', () => setTimeout(mount, 0), {
      once: true,
    });
    return;
  }
  const root = createRoot(document.getElementById('root')!);
  const app = (
    <App
      initialQuery={early?.value ?? ''}
      explicit={!!early?.dataset.explicit}
    />
  );
  // 读取暂存输入和移交焦点在同一事件循环内完成。
  if (switching) flushSync(() => root.render(app));
  else root.render(app);
}
mount();
