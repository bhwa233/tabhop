// 小窗加载时只暂存首个数字快捷键，避免把搜索词中的数字当作编号。
if (location.pathname === '/picker.html') {
  window.tabHopStartup = new AbortController();
  window.addEventListener(
    'keydown',
    function firstKey(event) {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
      window.removeEventListener('keydown', firstKey);
      if (
        !event.repeat &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        event.key !== 'Process' &&
        /^(Digit|Numpad)[1-9]$/.test(event.code)
      )
        window.tabHopDigit = event;
    },
    { signal: window.tabHopStartup.signal },
  );
}
