import { useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Keyboard,
  MousePointer2,
  SlidersHorizontal,
  Shield,
  Trash2,
  X,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { data, permission, t, shortcuts, type Run } from './model';
import { defaults, type Prefs } from './shared';

export function Settings({
  prefs,
  run,
  back,
}: {
  prefs: Prefs;
  run: Run;
  back: () => void;
}) {
  const [cleared, setCleared] = useState(false);
  const update = (options: Partial<Prefs>) =>
    run('preferences', undefined, { options });
  function toggle(key: keyof Prefs, label: string) {
    return (
      <Field orientation="horizontal">
        <FieldLabel htmlFor={key}>{label}</FieldLabel>
        <Switch
          id={key}
          name={key}
          checked={!!prefs[key]}
          onCheckedChange={(value) => update({ [key]: value })}
        />
      </Field>
    );
  }
  function options(
    key: keyof Prefs,
    label: string,
    choices: Record<string, string>,
  ) {
    return (
      <Field>
        <FieldLabel id={key + '-title'}>{label}</FieldLabel>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          className="w-full"
          aria-labelledby={key + '-title'}
          value={String(prefs[key])}
          onValueChange={(value) => {
            if (value) void update({ [key]: value });
          }}
        >
          {Object.entries(choices).map(([value, name]) => (
            <ToggleGroupItem className="flex-1" key={value} value={value}>
              {name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
    );
  }
  const commands = [
    ['assign-number', t('设置当前页编号', 'Assign number')],
    ['switch-number', t('切换标签页', 'Switch tabs')],
    ['previous-tab', t('上一页签', 'Previous tab')],
    ['open-side-panel', t('开关侧边栏', 'Toggle side panel')],
  ];
  return (
    <section id="prefs" className="mx-auto w-full max-w-lg">
      <header className="bar">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('返回', 'Back')}
          onClick={back}
        >
          <ArrowLeft />
        </Button>
        <h1>{t('设置', 'Settings')}</h1>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('关闭设置', 'Close settings')}
          onClick={back}
        >
          <X />
        </Button>
      </header>
      <div className="p-4 flex flex-col gap-5">
        <FieldSet>
          <FieldLegend>
            <Keyboard />
            {t('快捷键', 'Shortcuts')}
          </FieldLegend>
          <div className="flex flex-col gap-2.5">
            {commands.map(([key, label]) => (
              <div className="flex items-center justify-between" key={key}>
                {label}
                <Kbd>{shortcuts[key] || t('未绑定', 'Not set')}</Kbd>
              </div>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              chrome.tabs.create({
                url: navigator.userAgent.includes('Edg/')
                  ? 'edge://extensions/shortcuts'
                  : 'chrome://extensions/shortcuts',
              })
            }
          >
            {t('自定义快捷键', 'Edit shortcuts')}
            <ArrowUpRight data-icon="inline-end" />
          </Button>
        </FieldSet>
        <Separator />
        <FieldSet>
          <FieldLegend>
            <MousePointer2 />
            {t('行为设置', 'Behavior')}
          </FieldLegend>
          <FieldGroup className="gap-3">
            {toggle(
              'toggle',
              t('再次按快捷键收起侧边栏', 'Toggle panel with shortcut'),
            )}
            {toggle(
              'closeAfter',
              t('切换后收起侧边栏', 'Close panel after switching'),
            )}
            {toggle(
              'notify',
              t('编号成功通知', 'Show assignment notifications'),
            )}
            {toggle('rememberSize', t('记住小窗大小', 'Remember window sizes'))}
            {toggle(
              'rememberPosition',
              t('记住小窗位置', 'Remember window positions'),
            )}
            <Button
              variant="outline"
              onClick={() =>
                chrome.storage.local.remove(['bounds:assign', 'bounds:switch'])
              }
            >
              {t('重置小窗大小和位置', 'Reset window bounds')}
            </Button>
          </FieldGroup>
        </FieldSet>
        <Separator />
        <FieldSet>
          <FieldLegend>
            <SlidersHorizontal />
            {t('外观与布局', 'Appearance & layout')}
          </FieldLegend>
          <FieldGroup className="gap-4">
            {options('theme', t('外观', 'Appearance'), {
              auto: t('跟随系统', 'System'),
              light: t('浅色', 'Light'),
              dark: t('深色', 'Dark'),
            })}
            {options('language', t('界面语言', 'Language'), {
              auto: t('跟随浏览器', 'Auto'),
              zh: '简体中文',
              en: 'English',
            })}
            {options('layout', t('视图模式', 'View mode'), {
              list: t('列表', 'List'),
              cards: t('网格', 'Grid'),
              icons: t('图标', 'Icons'),
            })}
            <p className="text-muted-foreground text-xs">
              {t(
                '应用于侧边栏和切换小窗的所有分类及搜索结果。',
                'Applies to all sections and searches in the side panel and switcher.',
              )}
            </p>
            {prefs.layout === 'list' && (
              <>
                {toggle(
                  'widePreview',
                  t('宽窗口显示预览', 'Preview in wide windows'),
                )}
                <p className="text-muted-foreground text-xs">
                  {t(
                    '切换小窗内容宽度达到 720 像素时，在右侧显示所选页面。',
                    'Show the selected page on the right when the switcher is at least 720 px wide.',
                  )}
                </p>
              </>
            )}
            {prefs.layout === 'cards' &&
              options('size', t('卡片大小', 'Card size'), {
                small: t('紧凑', 'Small'),
                medium: t('标准', 'Medium'),
                large: t('宽松', 'Large'),
              })}
            {toggle('domain', t('显示网站域名', 'Show domains'))}
            {toggle('status', t('显示标签页状态', 'Show tab status'))}
          </FieldGroup>
        </FieldSet>
        <Separator />
        <FieldSet>
          <FieldLegend>
            <Shield />
            {t('可选权限', 'Optional permissions')}
          </FieldLegend>
          <FieldGroup className="gap-4">
            {(['sessions', 'bookmarks', 'search'] as const).map((key) => {
              const [label, hint] = {
                sessions: [
                  t('最近关闭', 'Recently closed'),
                  t(
                    '查询和恢复最近关闭的标签页和窗口。关闭后立即停止读取。',
                    'List and restore closed tabs and windows. Turning off stops access.',
                  ),
                ],
                bookmarks: [
                  t('搜索浏览器书签', 'Search bookmarks'),
                  t(
                    '浏览器授予读写权限，TabHop 只搜索，不修改书签。',
                    'The browser grants read/write access. TabHop only searches bookmarks.',
                  ),
                ],
                search: [
                  t('外部搜索', 'Web search'),
                  t(
                    '仅在你主动点击外部搜索时，才将关键词交给默认搜索引擎。',
                    'Send keywords to your default search engine only when you choose web search.',
                  ),
                ],
              }[key];
              return (
                <div key={key} className="space-y-1">
                  <Field orientation="horizontal">
                    <FieldLabel htmlFor={key}>{label}</FieldLabel>
                    <Switch
                      id={key}
                      aria-describedby={key + '-hint'}
                      checked={data[key]}
                      onCheckedChange={(v) => void permission(key, v)}
                    />
                  </Field>
                  <p
                    id={key + '-hint'}
                    className="text-xs leading-relaxed text-muted-foreground"
                  >
                    {hint}
                  </p>
                </div>
              );
            })}
          </FieldGroup>
        </FieldSet>
        <Separator />
        <FieldSet>
          <FieldLegend>
            <Shield />
            {t('隐私', 'Privacy')}
          </FieldLegend>
          {toggle('capture', t('自动截图', 'Automatic previews'))}
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              '只在浏览器会话内缓存已编号页面的缩略图。关闭后清空缓存。',
              'Previews of numbered tabs stay in this session. Turning this off clears them.',
            )}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (await run('purge')) setCleared(true);
            }}
          >
            {cleared ? (
              <Check data-icon="inline-start" />
            ) : (
              <Trash2 data-icon="inline-start" />
            )}
            {cleared
              ? t('已清除，再次清除', 'Cleared · Clear again')
              : t('清除缩略图缓存', 'Clear previews')}
          </Button>
        </FieldSet>
        <Separator />
        <div className="flex justify-between items-center text-muted-foreground text-xs">
          TabHop v{chrome.runtime.getManifest().version}
          <Button size="xs" variant="ghost" onClick={() => update(defaults)}>
            {t('恢复默认设置', 'Reset settings')}
          </Button>
        </div>
      </div>
    </section>
  );
}
