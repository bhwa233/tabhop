import {
  memo,
  useEffect,
  useSyncExternalStore,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  ArrowUpRight,
  Copy,
  AppWindow,
  CornerDownLeft,
  Link2,
  Moon,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Hourglass,
  Unlink2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuLabel,
} from '@/components/ui/context-menu';

import { cn } from '@/lib/utils';
import { keys, previewable } from './shared';
import {
  data,
  t,
  favicon,
  previewFor,
  watchPreview,
  subscribePreviews,
  host,
  picker,
  type Item,
  type Run,
} from './model';

export function Icon({ row, large = false }: { row: Item; large?: boolean }) {
  return (
    <img
      className={cn(
        'shrink-0 rounded-sm object-contain',
        large ? 'size-8' : 'size-4',
      )}
      draggable={false}
      alt=""
      src={favicon(row.url)}
    />
  );
}
export type Edit = { type: 'alias' | 'save' | 'forget'; row: Item };
export function EditDialog({
  edit,
  close,
  run,
}: {
  edit: Edit;
  close: () => void;
  run: Run;
}) {
  const { type, row } = edit;
  const [alias, setAlias] = useState(row.alias);
  const title =
    type === 'alias'
      ? t('renameTab')
      : type === 'save'
        ? t('saveUrlToSlot')
        : t('removeSavedBinding');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-all">
            {type === 'alias' ? t('aliasHint') : row.url}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(type, row.id, {
              tabId: type === 'forget' ? undefined : row.id,
              key: row.key,
              value: type === 'alias' ? alias : row.url,
            });
            close();
          }}
        >
          {type === 'alias' && (
            <Field>
              <FieldLabel htmlFor="alias">{t('displayName')}</FieldLabel>
              <Input
                autoFocus
                id="alias"
                value={alias}
                placeholder={row.name}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setAlias(e.target.value)}
              />
            </Field>
          )}
          {type === 'save' && (
            <p className="text-muted-foreground text-sm">{t('saveWarning')}</p>
          )}
          <DialogFooter className="flex-row justify-end">
            <Button type="button" variant="outline" onClick={close}>
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              variant={type === 'forget' ? 'destructive' : 'default'}
            >
              {type === 'forget' ? t('remove') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function dropSlot(key: string, run: Run) {
  return {
    onDragOver(e: DragEvent) {
      if (e.dataTransfer.types.includes('application/x-quicktab')) {
        e.preventDefault();
        e.currentTarget.classList.add('dropping');
      }
    },
    onDragLeave(e: DragEvent) {
      e.currentTarget.classList.remove('dropping');
    },
    onDrop(e: DragEvent) {
      e.preventDefault();
      e.currentTarget.classList.remove('dropping');
      const from = e.dataTransfer.getData('application/x-quicktab');
      if (keys.includes(from) && from !== key)
        void run('swap', undefined, { key: from, to: key });
    },
  };
}
type RowProps = {
  action?: 'playing' | 'pinned';
  shortcut?: string;
  point?: (index: number) => void;
  index: number;
  row: Item;
  cursor: boolean;
  layout: string;
  run: Run;
  jump: (row: Item) => void;
  edit: (edit: Edit) => void;
  unbind: (row: Item) => void;
  fail: (message: string) => void;
};
function Status({ row }: { row: Item }) {
  const { tab } = row;
  return (
    <span className="status">
      {row.saved && <Link2 aria-label={t('saved')} />}
      {row.sessionId ? (
        <RotateCcw aria-label={t('restoreTab')} />
      ) : (
        !tab && t('closed')
      )}
      {row.other && <ArrowUpRight aria-label={t('otherWindow')} />}
      {tab && data.prefs.status && (
        <>
          {tab.pinned && <Pin aria-label={t('pinned')} />}
          {tab.mutedInfo?.muted ? (
            <VolumeX aria-label={t('muted')} />
          ) : tab.audible ? (
            <Volume2 aria-label={t('playing')} />
          ) : null}
          {tab.discarded && <Moon aria-label={t('sleeping')} />}
          {tab.status === 'loading' && <Hourglass />}
        </>
      )}
    </span>
  );
}

export function usePreview(row?: Item) {
  const id =
    row &&
    data.prefs.capture &&
    (row.key || data.prefs.allTabs) &&
    !row.hidden &&
    previewable(row.tab)
      ? row.id
      : undefined;
  useEffect(() => {
    if (id !== undefined) return watchPreview(id);
  }, [id]);
  return useSyncExternalStore(subscribePreviews, () => previewFor(id));
}

export function Visual({ row }: { row: Item }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setNear(entry.isIntersecting),
      { rootMargin: '160px' },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const preview = usePreview(near ? row : undefined);
  return (
    <span ref={ref} className="visual">
      {preview ? (
        <img className="thumbnail" alt="" src={preview} draggable={false} />
      ) : (
        <>
          <Icon row={row} large />
          {data.prefs.domain && (
            <small className="max-w-[90%] truncate">{host(row.url)}</small>
          )}
        </>
      )}
    </span>
  );
}
export const TabRow = memo(function TabRow({
  action,
  row,
  index,
  point,
  cursor,
  layout,
  run,
  shortcut,
  jump: onJump,
  edit,
  unbind: onUnbind,
  fail,
}: RowProps) {
  const { key, id, tab, name, url, saved } = row;
  const jump = () => onJump(row);
  const unbind = () => onUnbind(row);
  const selected = id !== undefined && id === data.current?.id;
  const cards = layout === 'cards',
    icons = layout === 'icons';
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const muted = tab?.mutedInfo?.muted;
  const apply = (job: Promise<unknown>) => job.catch((e) => fail(e.message));
  const title = name + '\n' + url;
  const item = (
    <div
      id={'row-' + index}
      onPointerMove={point ? () => point(index) : undefined}
      data-slot={key || undefined}
      className={cn('row', selected && 'current', cursor && 'cursor')}
      draggable={!!key && !picker}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-quicktab', key);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() =>
        document
          .querySelectorAll('.dropping')
          .forEach((el) => el.classList.remove('dropping'))
      }
      {...(key && !picker ? dropSlot(key, run) : {})}
    >
      <button
        className="jump"
        type="button"
        title={point ? undefined : title}
        aria-label={name}
        aria-current={selected ? 'page' : undefined}
        onClick={(e) => {
          if (
            !row.sessionId &&
            !picker &&
            (e.target as Element).closest('.name') &&
            e.detail
          ) {
            // 标题支持双击改名，只有点标题文字需要区分单击与双击。
            clearTimeout(timer.current);
            if (e.detail === 1) timer.current = setTimeout(jump, 300);
            else edit({ type: 'alias', row });
          } else jump();
        }}
      >
        {key && (
          <span className="slot-key">
            <Kbd>{key}</Kbd>
          </span>
        )}
        {cards && <Visual row={row} />}
        <span className="caption">
          <Icon row={row} large={icons} />
          {!icons && (
            <span className="flex min-w-0 flex-col gap-0.5">
              <strong className="name truncate">{name}</strong>
              {!cards && data.prefs.domain && (
                <small className="truncate text-muted-foreground">
                  {url.replace(/^https?:\/\//, '')}
                </small>
              )}
            </span>
          )}
        </span>
        <Status row={row} />
        {picker &&
          layout === 'list' &&
          (cursor ? (
            <CornerDownLeft className="size-4 text-muted-foreground" />
          ) : (
            shortcut && <Kbd>{shortcut}</Kbd>
          ))}
      </button>
      {action && id !== undefined && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="quick-action"
          title={
            action === 'pinned' ? t('unpin') : muted ? t('unmute') : t('mute')
          }
          onClick={() =>
            void apply(
              chrome.tabs.update(
                id,
                action === 'pinned' ? { pinned: false } : { muted: !muted },
              ),
            )
          }
        >
          {action === 'pinned' ? <PinOff /> : muted ? <Volume2 /> : <VolumeX />}
        </Button>
      )}
      {!picker && key && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="remove"
          title={t('unassignKeepTabOpen')}
          onClick={unbind}
        >
          <X />
        </Button>
      )}
    </div>
  );

  if (row.sessionId) return item;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{item}</ContextMenuTrigger>
      <ContextMenuContent className="w-60">
        <ContextMenuGroup>
          <ContextMenuItem onSelect={jump}>
            <CornerDownLeft />
            {t('switchToTab')}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => edit({ type: 'alias', row })}>
            <Pencil />
            {t('rename')}
          </ContextMenuItem>
          <ContextMenuLabel>
            {key ? t('moveOrSwap') : t('assignNumber')}
          </ContextMenuLabel>
          <div className="flex justify-between">
            {keys.map((n) => (
              <ContextMenuItem
                className="justify-center"
                key={n}
                disabled={n === key}
                onSelect={() => {
                  void (key
                    ? run('swap', id, { key, to: n })
                    : run('set' + n, id));
                }}
              >
                {n}
              </ContextMenuItem>
            ))}
          </div>
          {saved && tab && (
            <ContextMenuItem
              onSelect={() => {
                void run('forget', id, { key });
              }}
            >
              <Unlink2 />
              {t('makeTemporary')}
            </ContextMenuItem>
          )}
          {key &&
            !saved &&
            tab &&
            !tab.incognito &&
            /^https?:\/\//.test(url) && (
              <ContextMenuItem onSelect={() => edit({ type: 'save', row })}>
                <Link2 />
                {t('saveUrlToSlot')}
              </ContextMenuItem>
            )}
          {previewable(tab) &&
            data.prefs.capture &&
            (key || data.prefs.allTabs) && (
              <ContextMenuItem
                onSelect={() =>
                  void run('toggle-preview', id, {
                    value: row.hidden ? 'show' : 'hide',
                  })
                }
              >
                {row.hidden ? t('allowPreviews') : t('hidePreview')}
              </ContextMenuItem>
            )}
          {key && (
            <ContextMenuItem onSelect={unbind}>
              <X />
              {t('unassign')}
            </ContextMenuItem>
          )}
        </ContextMenuGroup>
        {url && (
          <ContextMenuGroup>
            <ContextMenuItem
              onSelect={() => void apply(navigator.clipboard.writeText(url))}
            >
              <Copy />
              {t('copyUrl')}
            </ContextMenuItem>
          </ContextMenuGroup>
        )}
        {id !== undefined && tab && (
          <>
            <ContextMenuSeparator />
            <ContextMenuGroup>
              <ContextMenuItem
                onSelect={() => {
                  void apply(chrome.tabs.update(id, { pinned: !tab.pinned }));
                }}
              >
                <Pin />
                {tab.pinned ? t('unpin') : t('pin')}
              </ContextMenuItem>
              <ContextMenuItem
                onSelect={() => {
                  void apply(chrome.tabs.update(id, { muted: !muted }));
                }}
              >
                {muted ? <Volume2 /> : <VolumeX />}
                {muted ? t('unmute') : t('mute')}
              </ContextMenuItem>
              {[
                ...new Set(
                  data.items
                    .filter(
                      (r) =>
                        r.tab?.windowId !== tab.windowId &&
                        r.tab?.incognito === tab.incognito,
                    )
                    .map((r) => r.tab!.windowId),
                ),
              ].map((windowId) => (
                <ContextMenuItem
                  key={windowId}
                  className="max-w-full"
                  onSelect={() =>
                    void apply(chrome.tabs.move(id, { windowId, index: -1 }))
                  }
                >
                  <AppWindow />
                  <span className="truncate">
                    {t('moveToPrefix')}
                    {data.items.find(
                      (r) => r.tab?.windowId === windowId && r.tab.active,
                    )?.name || windowId}
                  </span>
                </ContextMenuItem>
              ))}
              <ContextMenuItem
                variant="destructive"
                onSelect={() => {
                  void apply(chrome.tabs.remove(id));
                }}
              >
                <X />
                {t('closeTab')}
              </ContextMenuItem>
            </ContextMenuGroup>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
});
