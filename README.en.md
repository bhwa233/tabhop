# TabHop 2.2.0

[简体中文](README.md) · English

TabHop (formerly quickToggleTab) helps you switch between tabs across Chrome or Microsoft Edge windows. Assign a number to a tab, then press **Alt + Q** followed by that number to return to it. The number appears on the extension icon. Your page titles and tab groups stay unchanged.

## Install

[Chrome Web Store](https://chromewebstore.google.com/detail/switchtab/imlemoadabijcdannogngemddopdecpf) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/quicktoggletab/fgpopcignfobonnfhlfnafdkdmjiemag)

Check the version on the store page. The source tree may be ahead of the published version.

To run a local build, open `chrome://extensions` or `edge://extensions`, enable developer mode and select **Load unpacked**. Choose the built `switchTab/` directory or the extracted folder containing `manifest.json`. Pin the toolbar icon to see the current number.

## Default shortcuts on Windows

| Shortcut | Action |
| --- | --- |
| Ctrl + Q | Pick a number from the 3 × 3 grid for the current tab. |
| Alt + Q | Switch by number, type to search or navigate with the arrow keys. |
| Alt + W | Return to the previous open tab, even if it has no number. |
| Alt + S | Toggle the side panel. |

Press the same shortcut again to close the number picker or tab switcher.

These are suggested bindings. After an upgrade or a conflict, check the actual bindings in Settings. Use `chrome://extensions/shortcuts` or `edge://extensions/shortcuts` to change them or assign direct shortcuts for individual numbers.

## Switch and search

- Right-click the toolbar icon and choose Options, or use the side panel gear to open settings in a tab. The switcher gear opens Quick settings. Choose More settings for the full page.
- Click the toolbar icon or press Alt + S to open or close the side panel in the current window. Use the number buttons at the top to assign or remove a number. Drag a numbered card to swap slots. Right-click a tab to rename, pin, mute, move or close it. Removing a number leaves the page open.
- The switcher focuses search immediately and waits for IME composition to finish before updating results. Press 1–9 to jump directly. Press **/** or click the search field to start a query with a digit. Before typing, Shift + number assigns a slot and the left and right arrows change sections. Esc exits search first, then closes the window.
- Search all open tabs and saved slots by title, alias or URL from any section. Chinese titles and aliases support full pinyin and initials. Numbered tabs appear first. Separate tabs with the same URL remain distinct. Use the up and down arrows to select a result and Enter to switch.
- Open tabs are grouped by window. Sort by tab order, last visit, domain or title.
- Under Recent, recently opened tabs are ordered by creation time in this extension session. Older tabs appear after them in browser order. Recently closed lists up to 20 individually closed tabs. Search within this list and click or press Enter to restore a tab. Closed windows are excluded.
- Pinned groups tabs by window in tab order. Playing lists audible tabs by last visit. Use the buttons to unpin, mute or unmute without switching tabs.
- The switcher and side panel share List, Grid and Icons views. The numbering window always uses a grid. In List view, a switcher at least 720 px wide can show the selected page preview on the right. Settings include system, light and dark themes, a language selector with ten languages and a browser default, and separate window sizes for the two shortcuts.

## Saved slots and privacy

Ordinary numbers are released when the tab closes. Session data, including previews and temporary aliases, is cleared on browser restart or extension reload or update. To keep a slot, right-click a numbered tab and choose **Save URL to slot**. The full HTTP(S) URL, including query parameters and fragments, is stored locally. Avoid saving sensitive URLs. Private tabs and URLs with embedded credentials are excluded. Selecting a saved slot reuses an exact URL match or opens it on demand.

TabHop uses `sessions` only in Recently closed to list and restore tabs. It does not save a separate copy of the list. TabHop uses `tabs` for tab details, `storage` for settings and session data, `favicon` for site icons, `sidePanel` for the native panel, `contextMenus` for right-click actions and `notifications` for assignment notifications. Access to all sites is optional and requested only when you choose All tabs. TabHop injects no scripts into pages.

Under Settings → Privacy → Automatic screenshots, choose Off, Numbered tabs only (default), or All tabs. Numbered tabs use temporary `activeTab` access. Declining the all-sites permission leaves the previous scope unchanged. Leaving All tabs releases that permission and clears the preview cache.

TabHop captures active HTTP(S) pages as you browse, typically after one second, and reuses previews for 30 seconds. It never activates background tabs to capture them. Private tabs, internal pages, local files and URLs containing credentials are excluded. All views share session-only WebP images. Missing previews fall back to site icons. Previews may contain private information. Right-click a tab card to hide its preview, clear the cache in Settings, or select Off to stop capturing and clear the cache.

Search stays local. TabHop does not access browser bookmarks, send queries to a search engine, or navigate to an arbitrary address typed in the search field.

## Build and test

Use Node.js 24 and pnpm 12. The extension uses Manifest V3, TypeScript, React, shadcn/ui and Tailwind CSS. Use a current browser for full side panel controls.

```sh
git clone https://github.com/bhwa233/tabhop.git
cd tabhop
pnpm install --frozen-lockfile
pnpm test
```

`pnpm test` builds the extension and runs the tests. Use `pnpm build` to build alone. The unpacked extension goes into `switchTab/`. The same archive is written to `dist/TabHop-2.2.0.zip` and `switchTab.zip`. The version comes from `public/manifest.json`. Generated packages stay out of Git.
