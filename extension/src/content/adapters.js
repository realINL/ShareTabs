(function (global) {
  'use strict';

  const CONTAINERS = {
    avito: ['[data-marker="item"]', 'article'],
    cian: ['article[data-name="CardComponent"]', '[data-name="CardComponent"]', 'article'],
  };

  const TITLE_SELECTORS = {
    avito: ['[itemprop="name"]', '[data-marker="item-title"]', 'h3', 'h2'],
    cian: ['[data-name="CardComponentTitle"]', '[data-name="TitleComponent"]', 'h3', 'h2'],
  };

  const DETAIL_TITLE_SELECTORS = {
    avito: ['[data-marker="item-view/title-info"]', 'h1'],
    cian: ['h1[data-name="OfferTitle"]', 'h1'],
  };

  const MAIN_LINK_SELECTORS = {
    avito: '[data-marker="item-title"], [data-marker="item-image"], [itemprop="url"]',
    cian: '[data-name="CardComponentLink"], [data-name="CardComponentTitle"]',
  };

  function anchorScore(anchor, site) {
    let score = 0;
    const mainSelector = MAIN_LINK_SELECTORS[site];
    if (mainSelector && anchor.matches(mainSelector)) score += 6;
    if (anchor.querySelector('h1, h2, h3') || anchor.closest('h1, h2, h3')) {
      score += 3;
    }
    if ((anchor.textContent || '').trim().length > 8) score += 1;
    return score;
  }

  function textOf(root, selectors) {
    for (const selector of selectors) {
      const element = root.querySelector(selector);
      if (!element) continue;
      const text = (element.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    return '';
  }

  function findContainer(anchor, site) {
    for (const selector of CONTAINERS[site]) {
      const element = anchor.closest(selector);
      if (element) return element;
    }
    return null;
  }

  function getCards(site) {
    const byElement = new Map();
    const anchors = document.querySelectorAll('a[href]');

    for (const anchor of anchors) {
      if (anchor.closest('[data-sharetabs-ui], [data-sharetabs-badge]')) continue;

      const parsed = STParse.parseListingUrl(anchor.href);
      if (!parsed || parsed.site !== site) continue;

      const element = findContainer(anchor, site);
      if (!element) continue;

      let title = textOf(element, TITLE_SELECTORS[site]);
      if (!title) {
        title = (anchor.getAttribute('title') || anchor.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
      }

      const info = {
        key: STParse.listingKey(parsed.site, parsed.externalId),
        site: parsed.site,
        externalId: parsed.externalId,
        url: parsed.url,
        title: title.slice(0, 300),
        element,
      };

      const score = anchorScore(anchor, site);
      const existing = byElement.get(element);
      if (!existing || score > existing.score) {
        byElement.set(element, { info, score });
      }
    }

    const byKey = new Map();
    for (const { info } of byElement.values()) {
      if (!byKey.has(info.key)) byKey.set(info.key, info);
    }
    return [...byKey.values()];
  }

  function getDetail(site) {
    const parsed = STParse.parseListingUrl(location.href);
    if (!parsed || parsed.site !== site) return null;

    let title = textOf(document, DETAIL_TITLE_SELECTORS[site]);
    if (!title) {
      title = (document.title || '').split('—')[0].replace(/\s+/g, ' ').trim();
    }

    return {
      key: STParse.listingKey(parsed.site, parsed.externalId),
      site: parsed.site,
      externalId: parsed.externalId,
      url: parsed.url,
      title: title.slice(0, 300),
    };
  }

  function isDetailPage(site) {
    return STParse.looksLikeDetail(site, location.pathname);
  }

  global.STAdapters = { getCards, getDetail, isDetailPage };
})(globalThis);
