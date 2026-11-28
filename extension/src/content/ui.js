(function (global) {
  'use strict';

  const CSS = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
  font-size: 13px;
  line-height: 1.35;
  color: #111827;
}
*, *::before, *::after { box-sizing: border-box; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.st-badge {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 9px; border-radius: 6px;
  color: #fff; font-size: 12px; font-weight: 600; line-height: 1.2;
  box-shadow: 0 1px 4px rgba(0,0,0,.28); white-space: nowrap;
}
.st-badge:disabled { opacity: .65; cursor: default; }
.st-popover {
  position: fixed; background: #fff; border-radius: 10px;
  box-shadow: 0 10px 30px rgba(0,0,0,.2); padding: 12px;
  z-index: 2147483647;
}
.st-panel {
  background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;
  box-shadow: 0 10px 30px rgba(0,0,0,.2); padding: 12px;
}
.st-panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.st-panel-title { font-size: 13px; font-weight: 700; }
.st-editor { display: flex; flex-direction: column; gap: 10px; }
.st-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.st-title { font-size: 15px; font-weight: 700; }
.st-meta { font-size: 11px; color: #6b7280; margin-top: 2px; }
.st-x {
  width: 24px; height: 24px; border-radius: 6px; color: #6b7280;
  font-size: 18px; line-height: 1; display: flex; align-items: center; justify-content: center;
}
.st-x:hover { background: #f3f4f6; color: #111827; }
.st-statuses { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.st-status {
  display: flex; align-items: center; gap: 6px;
  padding: 6px 8px; border: 1px solid #d1d5db; border-radius: 6px;
  background: #fff; font-size: 12px; font-weight: 600; text-align: left;
}
.st-status::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--c); flex: 0 0 auto; }
.st-status:hover { border-color: var(--c); }
.st-status.active { background: var(--c); border-color: var(--c); color: #fff; }
.st-status.active::before { background: #fff; }
.st-status:disabled { opacity: .6; cursor: default; }
.st-comment {
  width: 100%; min-height: 64px; resize: vertical;
  border: 1px solid #d1d5db; border-radius: 6px; padding: 8px;
  font: inherit; color: #111827; background: #fff;
}
.st-comment:focus { outline: 2px solid #93c5fd; border-color: #93c5fd; }
.st-message { font-size: 12px; color: #6b7280; }
.st-message.st-ok { color: #15803d; }
.st-message.st-warn { color: #b45309; }
.st-message.st-err { color: #b91c1c; }
.st-message.st-info { color: #1d4ed8; }
.st-actions { display: flex; justify-content: flex-end; gap: 8px; }
.st-primary { padding: 6px 12px; border-radius: 6px; background: #2563eb; color: #fff; font-weight: 600; }
.st-primary:hover { background: #1d4ed8; }
.st-primary:disabled { opacity: .6; cursor: default; }
.st-secondary { padding: 6px 12px; border-radius: 6px; background: #f3f4f6; color: #111827; font-weight: 600; }
.st-secondary:hover { background: #e5e7eb; }
.st-bar {
  background: #fff; border: 1px solid #e5e7eb; border-radius: 10px;
  box-shadow: 0 8px 24px rgba(0,0,0,.16); padding: 8px;
  display: flex; flex-direction: column; gap: 6px;
}
.st-bar-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.st-chip {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 999px;
  background: #fff; font-size: 11px; font-weight: 600; color: #111827;
}
.st-chip .st-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
.st-chip.off { opacity: .38; }
.st-chip:hover { border-color: #9ca3af; }
.st-chip.st-only { border-radius: 6px; padding: 4px 10px; }
.st-chip.st-only.active { background: #2563eb; border-color: #2563eb; color: #fff; }
.st-mini {
  padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 6px;
  background: #fff; font-size: 11px; font-weight: 600; color: #374151;
}
.st-mini:hover { background: #f3f4f6; }
.st-sync { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: #6b7280; margin-left: auto; }
.st-sync-dot { width: 8px; height: 8px; border-radius: 50%; background: #9ca3af; }
.st-queued { color: #b45309; }
.st-hidden { font-size: 11px; color: #6b7280; }
.st-toasts {
  position: fixed; top: 16px; right: 16px;
  display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
  pointer-events: none;
}
.st-toast {
  background: #111827; color: #fff; border-radius: 8px; padding: 8px 12px;
  font-size: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.25); max-width: 320px;
}
.st-toast.st-warn { background: #b45309; }
.st-toast.st-err { background: #b91c1c; }
`;

  function div(className, text) {
    const element = document.createElement('div');
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function span(className, text) {
    const element = document.createElement('span');
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function buttonEl(className, text, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    if (className) button.className = className;
    if (text !== undefined) button.textContent = text;
    if (onClick) button.addEventListener('click', onClick);
    return button;
  }

  function makeHost(cssText, parent) {
    const host = document.createElement('div');
    host.setAttribute('data-sharetabs-ui', '');
    host.style.cssText = cssText;
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);
    if (parent) parent.append(host);
    return { host, root };
  }

  function formatTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return date.toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return date.toISOString();
    }
  }

  function ensureBadge(card, onClick) {
    let host = Array.from(card.children).find((child) =>
      child.hasAttribute('data-sharetabs-badge'),
    );
    if (host) return host;

    const position = getComputedStyle(card).position;
    if (!position || position === 'static') card.style.position = 'relative';

    host = document.createElement('div');
    host.setAttribute('data-sharetabs-badge', '');
    host.style.cssText =
      'position:absolute;left:8px;bottom:8px;z-index:2147483000;';

    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'st-badge';
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    root.append(button);

    card.append(host);
    return host;
  }

  function setBadge(host, status, record) {
    host.style.display = '';
    const button = host.shadowRoot.querySelector('button');
    if (!button) return;
    button.textContent = status ? status.label : '';
    button.style.background = status ? status.color : '#6b7280';
    button.disabled = !status;

    if (record) {
      const when = formatTime(record.updated_at);
      let title = 'изменил: ' + (record.author || '—') + (when ? ' · ' + when : '');
      if (record.comment) title += '\n' + record.comment;
      button.title = title;
    } else {
      button.title = 'Новое объявление — ещё не разобрано';
    }
  }

  function hideBadge(host) {
    host.style.display = 'none';
  }

  function removeBadge(host) {
    host.remove();
  }

  function buildEditor({ record, onSave, onClose, hideCancel, note }) {
    const wrap = div('st-editor');

    const head = div('st-head');
    const info = div('st-info');
    const title = div('st-title');
    const meta = div('st-meta');
    info.append(title, meta);
    head.append(info);
    if (onClose) {
      head.append(buttonEl('st-x', '×', onClose));
    }
    wrap.append(head);

    const statuses = div('st-statuses');
    const buttons = new Map();
    let selected =
      record && STStatuses.isValidStoredStatus(record.status) ? record.status : 'seen';

    for (const status of STStatuses.STATUSES) {
      const button = buttonEl('st-status', status.label, () => {
        selected = status.value;
        paintSelected();
      });
      button.style.setProperty('--c', status.color);
      buttons.set(status.value, button);
      statuses.append(button);
    }
    wrap.append(statuses);

    const comment = document.createElement('textarea');
    comment.className = 'st-comment';
    comment.maxLength = 500;
    comment.placeholder = 'Комментарий (необязательно)';
    comment.value = (record && record.comment) || '';
    wrap.append(comment);

    const message = div('st-message');
    wrap.append(message);

    const actions = div('st-actions');
    const save = buttonEl('st-primary', 'Сохранить');
    actions.append(save);
    if (!hideCancel) {
      actions.append(buttonEl('st-secondary', 'Отмена', () => onClose && onClose()));
    }
    wrap.append(actions);

    let current = record || null;

    function paintSelected() {
      for (const [value, button] of buttons) {
        button.classList.toggle('active', value === selected);
      }
    }

    function paintRecord() {
      if (current && STStatuses.isValidStoredStatus(current.status)) {
        title.textContent = STStatuses.getStatus(current.status).label;
        const when = formatTime(current.updated_at);
        meta.textContent =
          'изменил ' + (current.author || '—') + (when ? ' · ' + when : '');
        selected = current.status;
      } else {
        title.textContent = 'Новое';
        meta.textContent = 'ещё не разобрано';
      }
      paintSelected();
    }

    function setMessage(text, type) {
      message.textContent = text || '';
      message.className = 'st-message' + (type ? ' st-' + type : '');
    }

    function setBusy(busy) {
      save.disabled = busy;
      comment.disabled = busy;
      for (const button of buttons.values()) button.disabled = busy;
    }

    save.addEventListener('click', async () => {
      setBusy(true);
      setMessage('Сохраняем…', 'info');
      let result;
      try {
        result = await onSave({
          status: selected,
          comment: comment.value.trim() || null,
        });
      } catch {
        result = { error: 'Не удалось сохранить' };
      }
      setBusy(false);

      if (result && result.ok) {
        if (result.listing) {
          current = result.listing;
          comment.value = current.comment || '';
          paintRecord();
        }
        setMessage('Сохранено', 'ok');
        if (onClose) onClose();
        return;
      }

      if (result && result.conflict) {
        if (result.listing) {
          current = result.listing;
          comment.value = current.comment || '';
          paintRecord();
        }
        setMessage(
          'Уже изменил ' +
            ((result.listing && result.listing.author) || 'другой участник') +
            ' — данные обновлены',
          'warn',
        );
        return;
      }

      if (result && result.queued) {
        setMessage('Сохранено локально — отправим при связи', 'warn');
        if (onClose) onClose();
        return;
      }

      setMessage(
        (result && (result.message || result.error)) || 'Не удалось сохранить',
        'err',
      );
    });

    function setRecord(next) {
      current = next || null;
      if (next && STStatuses.isValidStoredStatus(next.status)) selected = next.status;
      comment.value = (next && next.comment) || '';
      paintRecord();
    }

    if (note) setMessage(note.text, note.type);
    paintRecord();

    return { el: wrap, setRecord, setMessage, focus: () => comment.focus() };
  }

  let overlay = null;
  let popoverState = null;

  function getOverlay() {
    if (!overlay) {
      const created = makeHost(
        'position:fixed;inset:0;pointer-events:none;z-index:2147483647;',
        document.documentElement,
      );
      const toasts = div('st-toasts');
      created.root.append(toasts);
      overlay = { ...created, toasts };
    }
    return overlay;
  }

  function openPopover(rect, record, onSave) {
    closePopover();
    const { root } = getOverlay();

    const popover = div('st-popover');
    popover.style.pointerEvents = 'auto';

    const editor = buildEditor({
      record,
      onSave,
      onClose: () => closePopover(),
    });
    popover.append(editor.el);
    root.append(popover);

    const width = Math.min(340, window.innerWidth - 16);
    popover.style.width = width + 'px';

    const height = popover.getBoundingClientRect().height;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    let top = rect.bottom + 8;
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 8);
    }
    popover.style.left = left + 'px';
    popover.style.top = top + 'px';

    function onPointerDown(event) {
      if (!event.composedPath().includes(popover)) closePopover();
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') closePopover();
    }

    setTimeout(() => {
      document.addEventListener('mousedown', onPointerDown, true);
    }, 0);
    document.addEventListener('keydown', onKeyDown, true);

    popoverState = { popover, onPointerDown, onKeyDown };
    editor.focus();
  }

  function closePopover() {
    if (!popoverState) return;
    document.removeEventListener('mousedown', popoverState.onPointerDown, true);
    document.removeEventListener('keydown', popoverState.onKeyDown, true);
    popoverState.popover.remove();
    popoverState = null;
  }

  function toast(text, type) {
    const { toasts } = getOverlay();
    const element = div('st-toast' + (type ? ' st-' + type : ''), text);
    toasts.append(element);
    setTimeout(() => element.remove(), 4000);
  }

  function createDetailPanel({ record, onSave, onDestroy }) {
    const { host, root } = makeHost(
      'position:fixed;right:16px;bottom:16px;z-index:2147483646;pointer-events:auto;width:360px;max-width:calc(100vw - 32px);',
      document.documentElement,
    );

    const panel = div('st-panel');
    const head = div('st-panel-head');
    head.append(div('st-panel-title', 'Статус объявления'));

    let destroyed = false;
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      host.remove();
      if (onDestroy) onDestroy();
    }

    head.append(buttonEl('st-x', '×', destroy));
    panel.append(head);

    const editor = buildEditor({ record, onSave, hideCancel: true });
    panel.append(editor.el);
    root.append(panel);

    return {
      host,
      destroy,
      setRecord: editor.setRecord,
      setMessage: editor.setMessage,
    };
  }

  function createFilterBar({ filters, onChange, onRefresh, onOpenOptions }) {
    const { host, root } = makeHost(
      'position:fixed;left:16px;bottom:16px;z-index:2147483646;pointer-events:auto;max-width:calc(100vw - 32px);',
      document.documentElement,
    );

    const state = {
      hidden: new Set((filters && filters.hidden) || []),
      onlyInteresting: Boolean(filters && filters.onlyInteresting),
    };

    const bar = div('st-bar');
    const row1 = div('st-bar-row');
    const row2 = div('st-bar-row');

    const chipEls = new Map();
    for (const status of STStatuses.ALL) {
      const chip = buttonEl('st-chip', undefined, () => {
        if (state.hidden.has(status.value)) state.hidden.delete(status.value);
        else state.hidden.add(status.value);
        paint();
        emit();
      });
      chip.style.setProperty('--c', status.color);
      chip.append(span('st-dot'), span('', status.label));

      const dot = chip.querySelector('.st-dot');
      dot.style.background = status.color;

      chipEls.set(status.value, chip);
      row1.append(chip);
    }

    const only = buttonEl('st-chip st-only', 'Только Интересно', () => {
      state.onlyInteresting = !state.onlyInteresting;
      paint();
      emit();
    });

    const refresh = buttonEl('st-mini', 'Обновить', onRefresh);
    const settings = buttonEl('st-mini', 'Настройки', onOpenOptions);
    const reset = buttonEl('st-mini', 'Показать все', () => {
      state.hidden.clear();
      state.onlyInteresting = false;
      paint();
      emit();
    });

    const sync = div('st-sync');
    const syncDot = span('st-sync-dot');
    const syncText = span('st-sync-text', '—');
    const queued = span('st-queued', '');
    sync.append(syncDot, syncText, queued);

    const hiddenText = span('st-hidden', '');

    row2.append(only, refresh, settings, reset, sync, hiddenText);
    bar.append(row1, row2);
    root.append(bar);

    function paint() {
      for (const [value, chip] of chipEls) {
        chip.classList.toggle('off', state.hidden.has(value));
      }
      only.classList.toggle('active', state.onlyInteresting);
    }

    function emit() {
      onChange({
        hidden: [...state.hidden],
        onlyInteresting: state.onlyInteresting,
      });
    }

    const SYNC = {
      ok: ['Синхронизировано', '#16a34a'],
      loading: ['Обновление…', '#9ca3af'],
      offline: ['Офлайн', '#f59e0b'],
      error: ['Ошибка', '#dc2626'],
      idle: ['—', '#9ca3af'],
    };

    function setSync(stateName, queueCount) {
      const [label, color] = SYNC[stateName] || SYNC.idle;
      syncDot.style.background = color;
      syncText.textContent = label;
      queued.textContent = queueCount > 0 ? ' · в очереди: ' + queueCount : '';
    }

    function setHidden(count) {
      hiddenText.textContent = count > 0 ? 'Скрыто: ' + count : '';
    }

    paint();
    return { host, setSync, setHidden };
  }

  global.STUI = {
    ensureBadge,
    setBadge,
    hideBadge,
    removeBadge,
    openPopover,
    closePopover,
    createDetailPanel,
    createFilterBar,
    toast,
    formatTime,
  };
})(globalThis);
