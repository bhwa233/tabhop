// 在首次绘制前选定主题，完整偏好加载后由界面接管。
const params = new URLSearchParams(location.search);
const theme = params.get('theme');
const dark =
  theme === 'dark' ||
  (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.classList.toggle('dark', dark);

if (location.pathname === '/picker.html') {
  const controller = new AbortController();
  window.tabHopStartup = controller;
  const options = { signal: controller.signal };
  let input;
  if (params.get('mode') === 'switch') {
    document.addEventListener(
      'readystatechange',
      () => {
        if (document.readyState !== 'interactive') return;
        input = document.getElementById('early-search');
        input.hidden = false;
        input.addEventListener(
          'click',
          () => {
            input.dataset.explicit = 'true';
          },
          options,
        );
        input.addEventListener(
          'compositionstart',
          () => {
            input.dataset.composing = 'true';
          },
          options,
        );
        input.addEventListener(
          'compositionend',
          () => {
            delete input.dataset.composing;
          },
          options,
        );
        input.focus();
      },
      options,
    );
  }
  window.addEventListener(
    'keydown',
    (event) => {
      if (
        event.isComposing ||
        input?.dataset.composing ||
        event.keyCode === 229 ||
        event.key === 'Process' ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return;
      if (event.key === 'Escape') {
        if (input && (input.value || input.dataset.explicit)) {
          input.value = '';
          delete input.dataset.explicit;
        } else window.close();
        return;
      }
      if (input?.value || input?.dataset.explicit) return;
      if (input && event.key === '/') {
        event.preventDefault();
        input.dataset.explicit = 'true';
      } else if (/^(Digit|Numpad)[1-9]$/.test(event.code)) {
        event.preventDefault();
        if (!event.repeat)
          window.tabHopDigit ??= {
            digit: event.code.slice(-1),
            shiftKey: event.shiftKey,
          };
      }
    },
    options,
  );
}
