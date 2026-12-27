import { sources, type Scope } from './results';
import { useResults } from './use-results';
import { permission } from './model';
import { webUrl } from './shared';
import {
  Fragment,
  useState,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  AppWindow,
  ListFilter,
  Sun,
  Moon,
  ArrowDownUp,
  Undo2,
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
  Icon,
  TabRow,
  dropSlot,
  EditDialog,
  type Edit,
} from './tab-row';
import { Settings } from './settings';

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
const getData = () => data;
function App() {
  const { prefs, slots, items, current, en } = useSyncExternalStore(
    subscribe,
    getData,
  );
  const [mode, setMode] = useState(
    switching && !slots.length ? 'running' : 'numbered',
  );
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(-1);
  const [settings, setSettings] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState('');
  const positions = useRef<Record<string, number>>({});
  const section = settings ? 'settings' : query.trim() ? 'search' : mode;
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
  const [searchFocused, setSearchFocused] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  const currentId = current?.id;
  const [scope, setScope] = useState<Scope>('any');
  const [expanded, setExpanded] = useState(new Set<string>());
  const labels = {
    any: t('全部来源', 'All sources'),
    numbered: t('已编号', 'Numbered'),
    running: t('运行中', 'Open tabs'),
    opened: t('最近打开', 'Recently opened'),
    bookmark: t('浏览器书签', 'Bookmarks'),
    closed: t('最近关闭', 'Recently closed'),
  };
  const q = query.trim().toLowerCase();
  const layout = prefs.layout;
  const results = useResults(mode, scope, q, expanded);
  const wide = useSyncExternalStore(watchWidth, () => wideWindow.matches);
  const split =
    switching &&
    wide &&
    layout === 'list' &&
    prefs.widePreview &&
    results.length > 0;
  const selected = results[cursor] ?? results[0];
  const searching = searchFocused || !!query;

  const windows = [...new Set(items.map((r) => r.tab!.windowId))];
  function heading(row: Item) {
    if (row.group && scope !== 'any') return '';
    if (row.group) return labels[row.group as Scope];
    if (mode === 'running' && row.tab)
      return row.other
        ? t('窗口 ', 'Window ') + (windows.indexOf(row.tab.windowId) + 1)
        : t('当前窗口', 'Current window');
    return '';
  }
  const title = assigning
    ? t('分配标签页编号', 'Assign tab number')
    : switching
      ? t('切换标签页', 'Switch tabs')
      : 'TabHop';
  const unbound = [
    'assign-number',
    'switch-number',
    'previous-tab',
    'open-side-panel',
  ].some((k) => !shortcuts[k]);
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN';
    document.title = panel ? title : title + ' · TabHop';
  }, [title, en]);
  useEffect(() => setError(''), [currentId]);
  useEffect(() => {
    if (settings) setSearchFocused(false);
  }, [settings]);
  const run: Run = async (command, tabId = currentId, extra = {}) => {
    setError('');
    const reply = await chrome.runtime.sendMessage({
      command,
      tabId,
      source: currentId,
      ...extra,
    });
    if (reply.error) {
      setError(reply.error);
      return false;
    }
    const jumped =
      ['restore', 'open', 'new-tab', 'new-window', 'web-search'].includes(
        command,
      ) ||
      command === 'activate' ||
      command === 'previous-tab' ||
      command.startsWith('switch');
    if (picker && (jumped || command.startsWith('set'))) window.close();
    else if (jumped && panel && prefs.closeAfter) await closePanel();
    return true;
  };
  function unbind(row: Item) {
    if (row.saved) setEdit({ type: 'forget', row });
    else void run('clear', row.id);
  }
  function assign(key: string) {
    if (!current) {
      if (picker) window.close();
      return;
    }
    if (current.key === key && !picker) unbind(current);
    else void run('set' + key);
  }
  function jump(row: Item) {
    if (row.sessionId) void run('restore', undefined, { value: row.sessionId });
    else if (row.kind) void run('open', undefined, { value: row.url });
    else if (row.key) void run('switch' + row.key);
    else void run('activate', row.id);
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.altKey ||
        (e.ctrlKey && e.key !== 'Enter') ||
        edit ||
        document.querySelector('[role=menu]')
      )
        return;
      const typing = document.activeElement === search.current;
      // 组合输入的候选键交给输入法。首次 Process 事件到达时先建立输入焦点。
      if (e.isComposing || e.keyCode === 229 || e.key === 'Process') {
        if (switching && !settings && !typing) search.current?.focus();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (settings) setSettings(false);
        else if (typing || query || scope !== 'any') {
          setQuery('');
          setScope('any');
          setError('');
          setCursor(-1);
          search.current?.blur();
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
        const modes = ['numbered', 'running', 'opened', 'closed'];
        setMode(
          modes[
            (modes.indexOf(mode) +
              (e.key === 'ArrowRight' ? 1 : modes.length - 1)) %
              modes.length
          ],
        );
        setCursor(-1);
        return;
      }
      if (e.key === '/' && !typing && !assigning) {
        e.preventDefault();
        search.current?.focus();
        return;
      }
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      if (digit && !typing && !query && !e.repeat) {
        e.preventDefault();
        if (assigning) assign(digit);
        else if (e.shiftKey && currentId !== undefined) void run('set' + digit);
        else if (slots.some((row) => row.key === digit))
          void run('switch' + digit);
        else setError(t('此编号尚未设置', 'Unassigned number'));
        return;
      }
      if (switching && !typing && e.key.length === 1 && e.key !== ' ') {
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
        (cursor >= 0 || typing || document.activeElement === document.body)
      ) {
        e.preventDefault();
        if (assigning) {
          if (cursor >= 0) assign(keys[cursor]);
          else if (current?.key) window.close();
        } else if (selected) {
          const row = selected;
          if (e.ctrlKey || e.shiftKey)
            void run(e.shiftKey ? 'new-window' : 'new-tab', undefined, {
              value: row.url,
            });
          else jump(row);
        }
      }
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  const controls = (
    <div className="flex items-center gap-1">
      {panel && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              title={t('外观', 'Appearance')}
            >
              {prefs.theme === 'dark' ? <Moon /> : <Sun />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {Object.entries({
              auto: t('跟随系统', 'System'),
              light: t('浅色', 'Light'),
              dark: t('深色', 'Dark'),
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
        title={t('设置', 'Settings')}
        onClick={() => setSettings(true)}
      >
        <Settings2 />
      </Button>
      {picker && (
        <Button
          variant="ghost"
          size="icon-sm"
          title={t('关闭', 'Close')}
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
      {t('上一页签', 'Previous')}
      {shortcuts['previous-tab'] && <Kbd>{shortcuts['previous-tab']}</Kbd>}
    </Button>
  );
  const currentNumber = current?.key && (
    <Badge variant="secondary">
      {t('已编号 ', 'No. ')}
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
        <small>{t('请先选择网页', 'Select a web page first')}</small>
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
                ? t('解除编号', 'Unassign')
                : row
                  ? t('替换 ', 'Replace ') + row.name
                  : t('设为 ', 'Assign ') + key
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
        onFocus={() => setSearchFocused(true)}
        onBlur={() => setSearchFocused(false)}
        value={query}
        autoComplete="off"
        spellCheck={false}
        placeholder={t('搜索标题、网址或别名', 'Search tabs, URLs or aliases')}
        aria-label={t('搜索标签页', 'Search tabs')}
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(e.target.value ? 0 : -1);
          setError('');
        }}
      />
      <InputGroupAddon align="inline-end">
        {query ? (
          <InputGroupButton
            size="icon-xs"
            aria-label={t('清空搜索', 'Clear')}
            onClick={() => {
              setQuery('');
              setCursor(-1);
              search.current?.focus();
            }}
          >
            <X />
          </InputGroupButton>
        ) : (
          <Kbd>/</Kbd>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <InputGroupButton
              id="scope"
              aria-label={t('搜索范围', 'Search scope')}
              title={labels[scope]}
              size="xs"
            >
              <ListFilter />
              {scope !== 'any' && labels[scope]}
            </InputGroupButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              search.current?.focus();
            }}
          >
            {sources.map((key) => (
              <DropdownMenuItem
                key={key}
                data-scope={key}
                onSelect={() => {
                  setScope(key);
                  setCursor(q ? 0 : -1);
                }}
              >
                {labels[key]}
                {scope === key && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </InputGroupAddon>
    </InputGroup>
  );
  const modes = (
    <Tabs
      value={mode}
      onValueChange={(value) => {
        setMode(value);
        setScope('any');
        setCursor(-1);
        setQuery('');
      }}
    >
      <TabsList id="modes">
        <TabsTrigger value="numbered" data-mode="numbered">
          {t('已编号', 'Numbered')} {slots.length}
        </TabsTrigger>
        <TabsTrigger value="running" data-mode="running">
          {labels.running}
        </TabsTrigger>
        <TabsTrigger value="opened" data-mode="opened">
          {labels.opened}
        </TabsTrigger>
        <TabsTrigger value="closed" data-mode="closed">
          {labels.closed}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
  const layouts = [
    { name: 'list', label: t('列表', 'List'), icon: List },
    { name: 'cards', label: t('网格', 'Grid'), icon: LayoutGrid },
    { name: 'icons', label: t('图标', 'Icons'), icon: Grid2X2 },
  ];
  const LayoutIcon = layouts.find((l) => l.name === layout)!.icon;
  const layoutMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          id="layout"
          aria-label={t('切换视图', 'Change view')}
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
              {t('卡片大小', 'Card size')}
            </p>
            {Object.entries({
              small: t('紧凑', 'Small'),
              medium: t('标准', 'Medium'),
              large: t('宽松', 'Large'),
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

  const requestSessions =
    !assigning &&
    !data.sessions &&
    (q
      ? scope === 'closed'
      : (scope === 'any' && mode === 'closed') || scope === 'closed');
  if (settings)
    return <Settings prefs={prefs} run={run} back={() => setSettings(false)} />;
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
              <h2>{t('当前页编号', 'Number this tab')}</h2>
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
                <h2>{t('切换标签页', 'Switch tabs')}</h2>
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
                    setQuery('');
                    setCursor(-1);
                  }}
                >
                  <ArrowLeft />
                  {t('搜索结果', 'Results')} · {results.length}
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
                        title={t('排序', 'Sort')}
                      >
                        <ArrowDownUp />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {Object.entries({
                        index: t('标签顺序', 'Tab order'),
                        recent: t('最近访问', 'Last accessed'),
                        domain: t('域名', 'Domain'),
                        title: t('标题', 'Title'),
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
                {!q && mode === 'closed' && results.length > 0 && (
                  <Button
                    size="icon-sm"
                    title={t('恢复最近关闭', 'Reopen latest')}
                    variant="ghost"
                    onClick={() => jump(results[0])}
                  >
                    <Undo2 />
                  </Button>
                )}
                {layoutMenu}
              </div>
            </div>
          </section>
        )}
        {requestSessions && (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Undo2 />
              </EmptyMedia>
              <EmptyTitle>{t('最近关闭', 'Recently closed')}</EmptyTitle>
              <EmptyDescription>
                {t(
                  '允许 TabHop 读取并恢复浏览器最近关闭的标签和窗口。你可以随时在设置中撤回授权。',
                  'Allow TabHop to list and restore recently closed tabs and windows. Revoke access anytime in settings.',
                )}
              </EmptyDescription>
            </EmptyHeader>
            <Button
              id="allow-sessions"
              onClick={async () => {
                if (!(await permission('sessions')))
                  setError(
                    t(
                      '未获得权限，其他功能仍可使用。',
                      'Access not granted. Other features remain available.',
                    ),
                  );
                else setError('');
              }}
            >
              {t('启用最近关闭', 'Enable recently closed')}
            </Button>
          </Empty>
        )}
        {scope === 'bookmark' && !data.bookmarks && (
          <Button
            variant="secondary"
            className="mb-3"
            onClick={() => permission('bookmarks')}
          >
            {t('启用浏览器书签搜索', 'Enable bookmark search')}
          </Button>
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
                      t('空闲', 'Available')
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
                    (row.kind || 'saved') +
                      (row.sessionId || row.url || row.key)
                  }
                >
                  {heading(row) &&
                    (i === 0 || heading(row) !== heading(results[i - 1])) && (
                      <h3 className="section-title">{heading(row)}</h3>
                    )}
                  <TabRow
                    expanded={expanded.has(row.sessionId!)}
                    expand={() => {
                      const next = new Set(expanded);
                      if (!next.delete(row.sessionId!))
                        next.add(row.sessionId!);
                      setExpanded(next);
                    }}
                    row={row}
                    point={split ? () => setCursor(i) : undefined}
                    cursor={cursor === i}
                    index={i}
                    layout={layout}
                    run={run}
                    jump={() => jump(row)}
                    edit={setEdit}
                    unbind={() => unbind(row)}
                    fail={setError}
                  />
                </Fragment>
              ))}
              {!requestSessions &&
                !results.length &&
                !(q && scope === 'bookmark' && !data.bookmarks) && (
                  <Empty className="col-span-full border border-dashed">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        {q ? <Search /> : <AppWindow />}
                      </EmptyMedia>
                      <EmptyTitle>
                        {q
                          ? t('没有匹配的页面', 'No matching tabs')
                          : mode === 'closed'
                            ? t('没有最近关闭的页面', 'No recently closed tabs')
                            : mode === 'running' || mode === 'opened'
                              ? t('没有运行中的页面', 'No open tabs')
                              : t('还没有编号的标签页', 'No numbered tabs')}
                      </EmptyTitle>
                      <EmptyDescription>
                        {q
                          ? t(
                              '试试其他标题或网址',
                              'Try a different title or URL',
                            )
                          : mode !== 'numbered'
                            ? null
                            : t(
                                '选择上方的数字，给当前页编号',
                                'Choose a number above to get started',
                              )}
                      </EmptyDescription>
                    </EmptyHeader>
                    {q && (
                      <div className="flex flex-wrap justify-center gap-2">
                        {webUrl(query.trim()) && (
                          <Button
                            onClick={() =>
                              run('new-tab', undefined, { value: query.trim() })
                            }
                          >
                            {t('打开网址', 'Open URL')}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          onClick={async () => {
                            if (await permission('search'))
                              void run('web-search', undefined, {
                                value: query.trim(),
                              });
                          }}
                        >
                          {t('使用默认搜索引擎', 'Search the web')}
                        </Button>
                      </div>
                    )}
                  </Empty>
                )}
            </div>
            {split && selected && (
              <aside
                className="side-preview"
                aria-label={t('网页预览', 'Page preview')}
              >
                <Visual row={selected} />
                <div className="flex items-start gap-2">
                  {selected.key && <Kbd>{selected.key}</Kbd>}
                  <strong className="line-clamp-3 break-all">
                    {selected.name}
                  </strong>
                </div>
                {prefs.domain && selected.preview && (
                  <small className="truncate text-muted-foreground">
                    {host(selected.url)}
                  </small>
                )}
                {selected.id !== undefined && selected.id === currentId && (
                  <Badge variant="secondary">
                    {t('当前标签页', 'Current tab')}
                  </Badge>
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
            {assigning ? t('编号', 'Assign') : t('切换', 'Switch')}
          </span>
        )}
        {picker ? (
          <>
            <span>
              <Kbd>↑ ↓</Kbd>
              {t('选择', 'Select')}
            </span>
            <span>
              <Kbd>Enter</Kbd>
              {t('确认', 'Confirm')}
            </span>
            <span>
              <Kbd>Esc</Kbd>
              {searching ? t('退出搜索', 'Exit search') : t('关闭', 'Close')}
            </span>
          </>
        ) : (
          <span>
            <Kbd>Shift</Kbd> + <Kbd>1–9</Kbd>
            {t('编号', 'Assign')}
          </span>
        )}
      </footer>
      {edit && <EditDialog edit={edit} run={run} close={() => setEdit(null)} />}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
