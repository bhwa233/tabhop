import { useRef, useState, type DragEvent } from 'react';
import {
  ArrowUpRight,
  Star,
  ChevronRight,
  ChevronDown,
  Copy,
  AppWindow,
  CornerDownLeft,
  Link2,
  Moon,
  Pencil,
  Pin,
  RotateCw,
  Volume2,
  VolumeX,
  X,
  LoaderCircle,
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
import { keys, webUrl } from './shared';
import {
  data,
  t,
  favicon,
  host,
  picker,
  shortcuts,
  type Item,
  type Run,
} from './model';

export function Icon({ row, large = false }: { row: Item; large?: boolean }) {
  if (row.children)
    return <AppWindow className={large ? 'size-8' : 'size-4'} />;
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
      ? t('修改别名', 'Rename tab')
      : type === 'save'
        ? t('永久绑定网址', 'Save URL to slot')
        : t('移除永久绑定？', 'Remove saved binding?');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-all">
            {type === 'alias'
              ? t(
                  '留空恢复原标题，网页本身不会被修改。',
                  'Leave blank to use the original title.',
                )
              : row.url}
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
              <FieldLabel htmlFor="alias">
                {t('显示名称', 'Display name')}
              </FieldLabel>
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
            <p className="text-muted-foreground text-sm">
              {t(
                '完整网址（含查询参数）将保存在本机，请勿保存敏感链接。',
                'The entire URL including query parameters will be stored locally. Avoid sensitive links.',
              )}
            </p>
          )}
          <DialogFooter className="flex-row justify-end">
            <Button type="button" variant="outline" onClick={close}>
              {t('取消', 'Cancel')}
            </Button>
            <Button
              type="submit"
              variant={type === 'forget' ? 'destructive' : 'default'}
            >
              {type === 'forget' ? t('移除', 'Remove') : t('保存', 'Save')}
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
  point?: () => void;
  expanded: boolean;
  expand: () => void;
  index: number;
  row: Item;
  cursor: boolean;
  layout: string;
  run: Run;
  jump: () => void;
  edit: (edit: Edit) => void;
  unbind: () => void;
  fail: (message: string) => void;
};
function Status({ row }: { row: Item }) {
  const { tab } = row;
  return (
    <span className="status">
      {row.saved && <Link2 aria-label={t('永久绑定', 'Saved')} />}
      {row.bookmarked && <Star aria-label={t('书签', 'Bookmark')} />}
      {row.timestamp && (
        <time title={new Date(row.timestamp).toLocaleString()}>
          {new Date(row.timestamp).toLocaleString(data.en ? 'en' : 'zh-CN', {
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </time>
      )}
      {!tab && !row.kind && t('未打开', 'Closed')}
      {row.other && <ArrowUpRight aria-label={t('其他窗口', 'Other window')} />}
      {tab && data.prefs.status && (
        <>
          {tab.pinned && <Pin aria-label={t('固定', 'Pinned')} />}
          {tab.mutedInfo?.muted ? (
            <VolumeX aria-label={t('静音', 'Muted')} />
          ) : tab.audible ? (
            <Volume2 aria-label={t('播放中', 'Playing')} />
          ) : null}
          {tab.discarded && <Moon aria-label={t('休眠', 'Sleeping')} />}
          {tab.status === 'loading' && (
            <LoaderCircle className="animate-spin" />
          )}
        </>
      )}
    </span>
  );
}

export function Visual({ row }: { row: Item }) {
  return (
    <span className="visual">
      {row.preview ? (
        <img className="thumbnail" alt="" src={row.preview} draggable={false} />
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
export function TabRow({
  row,
  index,
  point,
  expanded,
  expand,
  cursor,
  layout,
  run,
  jump,
  edit,
  unbind,
  fail,
}: RowProps) {
  const { key, id, tab, name, url, saved } = row;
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
      onPointerMove={point}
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
      {row.children && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-expanded={expanded}
          title={t('展开窗口', 'Expand window')}
          onClick={expand}
        >
          {expanded ? <ChevronDown /> : <ChevronRight />}
        </Button>
      )}
      <button
        onAuxClick={(e) => {
          if (e.button === 1 && webUrl(url)) {
            e.preventDefault();
            void run('new-tab', undefined, { value: url });
          }
        }}
        className="jump"
        type="button"
        title={point ? undefined : title}
        aria-label={name}
        aria-current={selected ? 'page' : undefined}
        onClick={(e) => {
          if (
            !row.kind &&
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
            shortcuts['switch' + key] && <Kbd>{shortcuts['switch' + key]}</Kbd>
          ))}
      </button>
      {!picker && key && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="remove"
          title={t('解除编号，保留网页', 'Unassign, keep tab open')}
          onClick={unbind}
        >
          <X />
        </Button>
      )}
    </div>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{item}</ContextMenuTrigger>
      <ContextMenuContent className="w-60">
        {row.kind ? (
          <ContextMenuGroup>
            <ContextMenuItem onSelect={jump}>
              {row.sessionId ? t('恢复', 'Restore') : t('打开', 'Open')}
            </ContextMenuItem>
          </ContextMenuGroup>
        ) : (
          <ContextMenuGroup>
            <ContextMenuItem onSelect={jump}>
              <CornerDownLeft />
              {t('切换到此页', 'Switch to tab')}
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => edit({ type: 'alias', row })}>
              <Pencil />
              {t('修改别名', 'Rename')}
            </ContextMenuItem>
            <ContextMenuLabel>
              {key
                ? t('移动 / 交换编号', 'Move or swap')
                : t('设置编号', 'Assign number')}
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
                {t('改为临时绑定', 'Make temporary')}
              </ContextMenuItem>
            )}
            {key &&
              !saved &&
              tab &&
              !tab.incognito &&
              /^https?:\/\//.test(url) && (
                <ContextMenuItem onSelect={() => edit({ type: 'save', row })}>
                  <Link2 />
                  {t('永久绑定网址', 'Save URL to slot')}
                </ContextMenuItem>
              )}
            {key && tab && data.prefs.capture && (
              <ContextMenuItem
                onSelect={() =>
                  void run('toggle-preview', id, {
                    value: row.hidden ? 'show' : 'hide',
                  })
                }
              >
                {row.hidden
                  ? t('允许此页截图', 'Allow previews')
                  : t('隐藏此页截图', 'Hide preview')}
              </ContextMenuItem>
            )}
            {key && (
              <ContextMenuItem onSelect={unbind}>
                <X />
                {t('解除编号', 'Unassign')}
              </ContextMenuItem>
            )}
          </ContextMenuGroup>
        )}
        {url && (
          <ContextMenuGroup>
            <ContextMenuItem
              onSelect={() => void apply(navigator.clipboard.writeText(url))}
            >
              <Copy />
              {t('复制网址', 'Copy URL')}
            </ContextMenuItem>
            {webUrl(url) && (
              <ContextMenuItem
                onSelect={() => void run('new-tab', undefined, { value: url })}
              >
                <ArrowUpRight />
                {t('在新标签页打开', 'Open in new tab')}
              </ContextMenuItem>
            )}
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
                {tab.pinned ? t('取消固定', 'Unpin') : t('固定标签页', 'Pin')}
              </ContextMenuItem>
              <ContextMenuItem
                onSelect={() => {
                  void apply(chrome.tabs.update(id, { muted: !muted }));
                }}
              >
                {muted ? <Volume2 /> : <VolumeX />}
                {muted ? t('取消静音', 'Unmute') : t('静音', 'Mute')}
              </ContextMenuItem>
              <ContextMenuItem
                onSelect={() => {
                  void apply(chrome.tabs.reload(id));
                }}
              >
                <RotateCw />
                {t('重新加载', 'Reload')}
              </ContextMenuItem>
              <ContextMenuItem
                onSelect={() => void apply(chrome.tabs.duplicate(id))}
              >
                <Copy />
                {t('复制标签页', 'Duplicate tab')}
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
                    {t('移到窗口 · ', 'Move to · ')}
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
                {t('关闭标签页', 'Close tab')}
              </ContextMenuItem>
            </ContextMenuGroup>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
