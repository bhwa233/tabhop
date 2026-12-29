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
import type { Run } from './model';
import {
  languages,
  previewPermission,
  defaults,
  type Prefs,
  type Messages,
} from './shared';

export function Settings({
  prefs,
  run,
  back,
  t,
  shortcuts,
  quick = false,
}: {
  prefs: Prefs;
  run: Run;
  back?: () => void;
  quick?: boolean;
  t: (key: keyof Messages) => string;
  shortcuts: Record<string, string | undefined>;
}) {
  const [cleared, setCleared] = useState(false);
  const update = (options: Partial<Prefs>) =>
    run('preferences', undefined, { options });
  const [denied, setDenied] = useState(false);
  async function changeScope(scope: string) {
    setDenied(false);
    setCleared(false);
    if (
      scope === 'all' &&
      !(await chrome.permissions.request(previewPermission).catch(() => false))
    ) {
      setDenied(true);
      return;
    }
    await update({ capture: scope !== 'off', allTabs: scope === 'all' });
  }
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
    ['assign-number', t('assignCurrent')],
    ['switch-number', t('switchTabs')],
    ['previous-tab', t('previousTab')],
    ['open-side-panel', t('toggleSidePanel')],
  ];
  return (
    <section
      id="prefs"
      className={back ? 'mx-auto w-full max-w-lg' : 'options-page'}
    >
      <header className="bar">
        {back ? (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('back')}
              onClick={back}
            >
              <ArrowLeft />
            </Button>
            <h1>{quick ? t('quickSettings') : t('settings')}</h1>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('closeSettings')}
              onClick={back}
            >
              <X />
            </Button>
          </>
        ) : (
          <>
            <img className="brand" src="icon32.png" alt="" />
            <h1>TabHop · {t('settings')}</h1>
            <span className="text-xs text-muted-foreground">
              v{chrome.runtime.getManifest().version}
            </span>
          </>
        )}
      </header>
      <div className="p-4 flex flex-col gap-5">
        {!quick && (
          <>
            <Field>
              <FieldLabel htmlFor="language">{t('language')}</FieldLabel>
              <select
                id="language"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={prefs.language}
                onChange={(event) =>
                  void update({ language: event.target.value })
                }
              >
                <option value="auto">{t('auto')}</option>
                {Object.entries(languages).map(([code, label]) => (
                  <option key={code} lang={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <FieldSet>
              <FieldLegend>
                <Keyboard />
                {t('shortcuts')}
              </FieldLegend>
              <div className="flex flex-col gap-2.5">
                {commands.map(([key, label]) => (
                  <div className="flex items-center justify-between" key={key}>
                    {label}
                    <Kbd>{shortcuts[key] || t('notSet')}</Kbd>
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
                {t('editShortcuts')}
                <ArrowUpRight data-icon="inline-end" />
              </Button>
            </FieldSet>
            <Separator />
            <FieldSet>
              <FieldLegend>
                <MousePointer2 />
                {t('behavior')}
              </FieldLegend>
              <FieldGroup className="gap-3">
                {toggle('closeAfter', t('closePanelAfterSwitching'))}
                {toggle('notify', t('showAssignmentNotifications'))}
                {toggle('rememberSize', t('rememberWindowSizes'))}
                {toggle('rememberPosition', t('rememberWindowPositions'))}
                <Button
                  variant="outline"
                  onClick={() =>
                    chrome.storage.local.remove([
                      'bounds:assign',
                      'bounds:switch',
                    ])
                  }
                >
                  {t('resetWindowBounds')}
                </Button>
              </FieldGroup>
            </FieldSet>
            <Separator />
          </>
        )}
        <FieldSet>
          <FieldLegend>
            <SlidersHorizontal />
            {t('appearanceLayout')}
          </FieldLegend>
          <FieldGroup className="gap-4">
            {options('theme', t('appearance'), {
              auto: t('system'),
              light: t('light'),
              dark: t('dark'),
            })}
            {options('layout', t('viewMode'), {
              list: t('list'),
              cards: t('grid'),
              icons: t('icons'),
            })}
            {!quick && (
              <p className="text-muted-foreground text-xs">{t('layoutHint')}</p>
            )}
            {prefs.layout === 'list' && (
              <>
                {toggle('widePreview', t('previewInWideWindows'))}
                {!quick && (
                  <p className="text-muted-foreground text-xs">
                    {t('wideHint')}
                  </p>
                )}
              </>
            )}
            {prefs.layout === 'cards' &&
              options('size', t('cardSize'), {
                small: t('small'),
                medium: t('medium'),
                large: t('large'),
              })}
            {toggle('domain', t('showDomains'))}
            {toggle('status', t('showTabStatus'))}
          </FieldGroup>
        </FieldSet>
        <Separator />
        {quick ? (
          <Button
            id="more-settings"
            variant="outline"
            onClick={() => chrome.runtime.openOptionsPage()}
          >
            {t('moreSettings')}
            <ArrowUpRight data-icon="inline-end" />
          </Button>
        ) : (
          <>
            <FieldSet>
              <FieldLegend>
                <Shield />
                {t('privacy')}
              </FieldLegend>
              <Field>
                <FieldLabel htmlFor="capture">
                  {t('automaticPreviews')}
                </FieldLabel>
                <select
                  id="capture"
                  aria-describedby="capture-info"
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  value={
                    !prefs.capture ? 'off' : prefs.allTabs ? 'all' : 'numbered'
                  }
                  onChange={(e) => void changeScope(e.target.value)}
                >
                  <option value="off">{t('previewOff')}</option>
                  <option value="numbered">{t('numberedOnly')}</option>
                  <option value="all">{t('allTabs')}</option>
                </select>
              </Field>
              {denied && (
                <p role="alert" className="text-destructive">
                  {t('permissionDenied')}
                </p>
              )}
              <div
                id="capture-info"
                className="space-y-1 text-xs leading-relaxed text-muted-foreground"
              >
                <p>{t('capturePurpose')}</p>
                <p className="text-foreground" aria-live="polite">
                  {t(
                    !prefs.capture
                      ? 'captureOff'
                      : prefs.allTabs
                        ? 'captureAll'
                        : 'captureNumbered',
                  )}
                </p>
                {prefs.capture && <p>{t('privacyHint')}</p>}
              </div>
              {prefs.capture && (
                <Button
                  className="h-auto whitespace-normal"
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
                  {cleared ? t('clearedClearAgain') : t('clearPreviews')}
                </Button>
              )}
            </FieldSet>
            <Separator />
            <div className="flex justify-between items-center text-muted-foreground text-xs">
              {back && (
                <span>TabHop v{chrome.runtime.getManifest().version}</span>
              )}
              <Button
                className="ml-auto"
                size="xs"
                variant="ghost"
                onClick={() => update(defaults)}
              >
                {t('resetSettings')}
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
