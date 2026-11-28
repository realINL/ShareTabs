(function () {
  'use strict';

  if (window.__sharetabsLoaded) return;
  window.__sharetabsLoaded = true;

  const site = STParse.detectSite(location.hostname);
  if (!site) return;

  const state = {
    settings: null,
    filters: { hidden: [], onlyInteresting: false },
    records: new Map(),
    checked: new Set(),
    recentWrites: new Map(),
    cards: new Map(),
    display: new WeakMap(),
    mode: 'search',
    detail: null,
    detailPanel: null,
    ui: null,
    sync: 'idle',
    queued: 0,
    lastUrl: location.href,
    seenSent: new Set(),
    scanTimer: null,
  };

  function configured() {
    const settings = state.settings;
    return Boolean(settings && settings.nickname && settings.apiBaseUrl && settings.token);
  }

  function send(message) {
    return chrome.runtime.sendMessage(message);
  }

  function keyOf(info) {
    return STParse.listingKey(info.site, info.externalId);
  }

  function toItem(info, record) {
    if (record && record.site && record.external_id) {
      return {
        site: record.site,
        externalId: record.external_id,
        url: record.url || info.url,
        title: record.title || info.title || null,
      };
    }
    return {
      site: info.site,
      externalId: info.externalId,
      url: info.url,
      title: info.title || null,
    };
  }

  function markRecent(key) {
    state.recentWrites.set(key, Date.now() + 20_000);
  }

  function chunks(items, size) {
    const result = [];
    for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
    return result;
  }

  async function init() {
    const snapshot = await send({ type: 'getState' }).catch(() => null);

    if (snapshot && snapshot.ok) {
      state.settings = snapshot.settings;
      state.filters = snapshot.filters || state.filters;
      state.queued = snapshot.queued || 0;
      applyCache(snapshot.cache || {});
    }

    state.ui = STUI.createFilterBar({
      filters: state.filters,
      onChange(filters) {
        state.filters = filters;
        send({ type: 'setFilters', filters }).catch(() => {});
        applyFilters();
      },
      onRefresh() {
        tick(true);
      },
      onOpenOptions() {
        chrome.runtime.openOptionsPage();
      },
    });

    buildMode();
    updateSync();

    setInterval(() => {
      if (location.href !== state.lastUrl) handleNavigation();
    }, 1000);

    setInterval(() => {
      if (document.visibilityState === 'visible') tick();
    }, 10000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tick();
    });

    const observer = new MutationObserver(() => scheduleScan());
    observer.observe(document.documentElement, { childList: true, subtree: true });

    chrome.runtime.onMessage.addListener((message) => {
      if (message && message.type === 'sharetabs:configChanged') refreshSettings();
    });

    if (configured()) tick(true);
  }

  async function refreshSettings() {
    const snapshot = await send({ type: 'getState' }).catch(() => null);
    if (!snapshot || !snapshot.ok) return;

    state.settings = snapshot.settings;
    state.filters = snapshot.filters || state.filters;
    state.queued = snapshot.queued || 0;
    applyCache(snapshot.cache || {});
    updateSync();

    if (state.mode === 'search') {
      for (const key of state.cards.keys()) renderCard(key);
      applyFilters();
    } else if (state.detail) {
      const key = keyOf(state.detail);
      updateDetail(state.records.get(key) || null);
      if (configured() && state.detailPanel) {
        state.detailPanel.setMessage('', '');
      }
      if (configured()) markSeen(state.detail);
    }

    if (configured()) tick(true);
  }

  function applyCache(cache) {
    for (const [key, entry] of Object.entries(cache)) {
      if (!entry || typeof entry !== 'object') continue;
      if (entry.listing) state.records.set(key, entry.listing);
      else state.records.delete(key);
      state.checked.add(key);
    }
  }

  function scheduleScan() {
    if (state.mode !== 'search' || state.scanTimer) return;
    state.scanTimer = setTimeout(() => {
      state.scanTimer = null;
      scan();
    }, 150);
  }

  function buildMode() {
    state.mode = STAdapters.isDetailPage(site) ? 'detail' : 'search';
    if (state.mode === 'search') {
      scan();
    } else {
      initDetail();
    }
  }

  function handleNavigation() {
    state.lastUrl = location.href;
    STUI.closePopover();

    if (state.detailPanel) {
      state.detailPanel.destroy();
      state.detailPanel = null;
    }
    for (const entry of state.cards.values()) STUI.removeBadge(entry.host);
    state.cards.clear();
    state.display = new WeakMap();
    state.detail = null;

    buildMode();
    updateSync();
    if (configured()) tick(true);
  }

  function scan() {
    if (state.mode !== 'search') return;

    const found = STAdapters.getCards(site);
    const alive = new Set();

    for (const info of found) {
      const key = keyOf(info);
      alive.add(key);

      let entry = state.cards.get(key);
      if (!entry || entry.info.element !== info.element || !entry.host.isConnected) {
        if (entry) STUI.removeBadge(entry.host);
        let host;
        host = STUI.ensureBadge(info.element, () => onBadgeClick(info, host));
        entry = { info, host };
        state.cards.set(key, entry);
      } else {
        entry.info = info;
      }
      renderCard(key);
    }

    for (const [key, entry] of [...state.cards]) {
      if (!alive.has(key) || !entry.info.element.isConnected) {
        STUI.removeBadge(entry.host);
        state.cards.delete(key);
      }
    }

    applyFilters();
  }

  function statusOfCard(key) {
    const record = state.records.get(key);
    return record ? record.status : 'new';
  }

  function renderCard(key) {
    const entry = state.cards.get(key);
    if (!entry) return;

    const record = state.records.get(key) || null;
    if (record) {
      STUI.setBadge(entry.host, STStatuses.getStatus(record.status), record);
      return;
    }
    if (
      state.checked.has(key) &&
      state.settings &&
      state.settings.showNewBadge !== false
    ) {
      STUI.setBadge(entry.host, STStatuses.NEW, null);
      return;
    }
    STUI.hideBadge(entry.host);
  }

  function applyFilters() {
    let hidden = 0;
    for (const [key, entry] of state.cards) {
      const status = statusOfCard(key);
      const shouldHide =
        state.filters.hidden.includes(status) ||
        (state.filters.onlyInteresting && status !== 'interesting');

      const element = entry.info.element;
      if (shouldHide) {
        if (!state.display.has(element)) state.display.set(element, element.style.display);
        element.style.display = 'none';
        hidden += 1;
      } else if (state.display.has(element)) {
        element.style.display = state.display.get(element) || '';
        state.display.delete(element);
      }
    }
    if (state.ui) state.ui.setHidden(hidden);
  }

  function updateSync() {
    if (state.ui) state.ui.setSync(state.sync, state.queued);
  }

  function makeOptimistic(info, status, comment, previous) {
    const now = new Date().toISOString();
    return {
      site: (previous && previous.site) || info.site,
      external_id: (previous && previous.external_id) || info.externalId,
      url: (previous && previous.url) || info.url,
      title: (previous && previous.title) || info.title || null,
      status,
      comment: comment || null,
      author: (state.settings && state.settings.nickname) || '',
      created_at: (previous && previous.created_at) || now,
      updated_at: now,
    };
  }

  function onBadgeClick(info, host) {
    if (!configured()) {
      STUI.toast('Сначала настройте расширение', 'warn');
      chrome.runtime.openOptionsPage();
      return;
    }

    const key = keyOf(info);
    const record = state.records.get(key) || null;
    const rect = host.getBoundingClientRect();

    STUI.openPopover(rect, record, async ({ status, comment }) => {
      const previous = state.records.get(key) || null;
      const baseUpdatedAt = previous ? previous.updated_at : null;
      state.records.set(key, makeOptimistic(info, status, comment, previous));
      state.checked.add(key);
      markRecent(key);
      renderCard(key);
      applyFilters();

      const result = await send({
        type: 'save',
        item: toItem(info, previous),
        status,
        comment,
        baseUpdatedAt,
      }).catch(() => ({ ok: false, queued: true }));

      if (result && result.ok) {
        state.records.set(key, result.listing);
        state.checked.add(key);
        state.recentWrites.delete(key);
        renderCard(key);
        applyFilters();
        return { ok: true, listing: result.listing };
      }

      if (result && result.conflict) {
        if (result.listing) {
          state.records.set(key, result.listing);
          state.checked.add(key);
          state.recentWrites.delete(key);
        }
        renderCard(key);
        applyFilters();
        return result;
      }

      if (result && result.queued) {
        state.queued += 1;
        updateSync();
        return { queued: true };
      }

      if (previous) state.records.set(key, previous);
      else state.records.delete(key);
      renderCard(key);
      applyFilters();
      return {
        error: (result && (result.message || result.error)) || 'Не удалось сохранить',
      };
    });
  }
  async function initDetail() {
    const info = STAdapters.getDetail(site);
    if (!info) return;

    state.detail = info;
    const key = keyOf(info);
    const cached = state.records.get(key) || null;

    state.detailPanel = STUI.createDetailPanel({
      record: cached,
      onSave: (values) => saveDetail(info, values),
      onDestroy: () => {
        state.detailPanel = null;
      },
    });

    if (!configured()) {
      state.detailPanel.setMessage('Настройте расширение, чтобы видеть общий статус.', 'warn');
      return;
    }

    await markSeen(info);
  }

  async function markSeen(info) {
    const key = keyOf(info);
    if (state.seenSent.has(key)) return;
    state.seenSent.add(key);
    markRecent(key);

    const result = await send({
      type: 'seen',
      item: toItem(info, state.records.get(key) || null),
    }).catch(() => ({
      ok: false,
      queued: true,
    }));

    if (result && result.listing) {
      state.records.set(key, result.listing);
      state.checked.add(key);
      updateDetail(result.listing);
    } else if (result && result.queued) {
      state.queued += 1;
      updateSync();
    }
  }

  async function saveDetail(info, { status, comment }) {
    const key = keyOf(info);
    const record = state.records.get(key) || null;
    const baseUpdatedAt = record ? record.updated_at : null;

    state.records.set(key, makeOptimistic(info, status, comment, record));
    state.recentWrites.set(key, Date.now() + 20_000);
    updateDetail(state.records.get(key));

    const result = await send({
      type: 'save',
      item: toItem(info, record),
      status,
      comment,
      baseUpdatedAt,
    }).catch(() => ({ ok: false, queued: true }));

    if (result && result.ok) {
      state.records.set(key, result.listing);
      state.recentWrites.delete(key);
      updateDetail(result.listing);
      return { ok: true, listing: result.listing };
    }

    if (result && result.conflict) {
      if (result.listing) {
        state.records.set(key, result.listing);
        state.recentWrites.delete(key);
        updateDetail(result.listing);
      }
      return result;
    }

    if (result && result.queued) {
      state.queued += 1;
      updateSync();
      return { queued: true };
    }

    if (record) state.records.set(key, record);
    else state.records.delete(key);
    updateDetail(record);
    return {
      error: (result && (result.message || result.error)) || 'Не удалось сохранить',
    };
  }

  function updateDetail(record) {
    if (state.detailPanel) state.detailPanel.setRecord(record || null);
  }

  async function tick(force) {
    if (!configured()) return;
    if (!force && document.visibilityState !== 'visible') return;

    const entries =
      state.mode === 'search'
        ? [...state.cards.values()]
        : state.detail
          ? [{ info: state.detail }]
          : [];
    if (entries.length === 0) return;

    const unique = new Map();
    for (const entry of entries) {
      unique.set(keyOf(entry.info), {
        site: entry.info.site,
        externalId: entry.info.externalId,
        url: entry.info.url || null,
      });
    }

    state.sync = 'loading';
    updateSync();

    try {
      for (const batch of chunks([...unique.values()], 200)) {
        const result = await send({ type: 'lookup', keys: batch });
        if (!result || !result.ok) {
          throw new Error((result && result.error) || 'lookup failed');
        }
        for (const item of batch) {
          const key = STParse.listingKey(item.site, item.externalId);
          const record = result.records[key] || null;
          if (record) state.records.set(key, record);
          else if (!(state.recentWrites.get(key) > Date.now())) state.records.delete(key);
          state.checked.add(key);
        }
        if (typeof result.queued === 'number') state.queued = result.queued;
      }

      state.sync = 'ok';

      if (state.mode === 'search') {
        for (const key of unique.keys()) renderCard(key);
        applyFilters();
      } else if (state.detail) {
        updateDetail(state.records.get(keyOf(state.detail)) || null);
      }
    } catch {
      state.sync = 'offline';
    }

    updateSync();
  }

  init().catch((error) => {
    console.error('[ShareTabs]', error);
  });
})();
