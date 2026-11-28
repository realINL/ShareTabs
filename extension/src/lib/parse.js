(function (global) {
  'use strict';

  const TRACKING_EXACT = new Set(['yclid', 'fbclid', 'gclid', 'from', 'ref', 'referrer']);
  const AVITO_TAIL = /_(\d{5,})\/?$/;
  const AVITO_ANY = /_(\d{5,})(?:\/|$)/g;
  const AVITO_ITEMS = /\/items\/(\d{5,})(?:\/|$)/;
  const NUM5_GLOBAL = /\d{5,}/g;

  function lastNumericRun(value) {
    NUM5_GLOBAL.lastIndex = 0;
    let match;
    let last = null;
    while ((match = NUM5_GLOBAL.exec(value))) last = match[0];
    return last;
  }

  function lastAvitoSegmentId(pathname) {
    AVITO_ANY.lastIndex = 0;
    let match;
    let last = null;
    while ((match = AVITO_ANY.exec(pathname))) last = match[1];
    return last;
  }

  function stripWww(hostname) {
    return String(hostname).toLowerCase().replace(/^www\./, '');
  }

  function detectSite(hostname) {
    if (typeof hostname !== 'string' || !hostname) return null;
    const host = stripWww(hostname);
    if (host === 'avito.ru' || host.endsWith('.avito.ru')) return 'avito';
    if (host === 'cian.ru' || host.endsWith('.cian.ru')) return 'cian';
    return null;
  }

  function normalizePathname(pathname) {
    const normalized = String(pathname).replace(/\/+$/, '');
    return normalized || '/';
  }

  function parseAvitoId(pathname) {
    const tail = AVITO_TAIL.exec(pathname);
    if (tail) return tail[1];

    const items = AVITO_ITEMS.exec(pathname);
    if (items) return items[1];

    const segmentId = lastAvitoSegmentId(pathname);
    if (segmentId) return segmentId;

    return lastNumericRun(pathname);
  }

  function parseCianId(pathname) {
    return lastNumericRun(pathname);
  }

  function canonicalizeUrl(raw) {
    const url = raw instanceof URL ? new URL(raw.toString()) : new URL(String(raw));

    const params = [];
    url.searchParams.forEach((value, key) => {
      const normalized = key.toLowerCase();
      if (normalized.startsWith('utm_') || TRACKING_EXACT.has(normalized)) return;
      params.push([key, value]);
    });
    params.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

    const search = new URLSearchParams();
    for (const [key, value] of params) search.append(key, value);

    const query = search.toString();
    return url.origin + normalizePathname(url.pathname) + (query ? '?' + query : '');
  }

  function parseListingUrl(raw) {
    let url;
    try {
      url = new URL(String(raw));
    } catch {
      return null;
    }

    const site = detectSite(url.hostname);
    if (!site) return null;

    const numeric = site === 'avito' ? parseAvitoId(url.pathname) : parseCianId(url.pathname);
    const externalId = numeric || 'h:' + sha1Hex(normalizePathname(url.pathname)).slice(0, 16);

    return { site, externalId, url: canonicalizeUrl(url) };
  }

  function looksLikeDetail(site, pathname) {
    if (site === 'avito') {
      return AVITO_TAIL.test(pathname) || AVITO_ITEMS.test(pathname);
    }
    if (site === 'cian') {
      const segments = pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1] || '';
      return /^\d{5,}$/.test(last);
    }
    return false;
  }

  function listingKey(site, externalId) {
    return site + ':' + externalId;
  }

  function sha1Hex(input) {
    const bytes = Array.from(new TextEncoder().encode(String(input)));
    const bitLength = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);

    const high = Math.floor(bitLength / 0x100000000);
    const low = bitLength >>> 0;
    bytes.push((high >>> 24) & 255, (high >>> 16) & 255, (high >>> 8) & 255, high & 255);
    bytes.push((low >>> 24) & 255, (low >>> 16) & 255, (low >>> 8) & 255, low & 255);

    let h0 = 0x67452301;
    let h1 = 0xefcdab89;
    let h2 = 0x98badcfe;
    let h3 = 0x10325476;
    let h4 = 0xc3d2e1f0;

    const words = new Array(80);
    const rotl = (value, shift) => (value << shift) | (value >>> (32 - shift));

    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let i = 0; i < 16; i++) {
        const j = offset + i * 4;
        words[i] =
          (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
      }
      for (let i = 16; i < 80; i++) {
        words[i] = rotl(words[i - 3] ^ words[i - 8] ^ words[i - 14] ^ words[i - 16], 1);
      }

      let a = h0;
      let b = h1;
      let c = h2;
      let d = h3;
      let e = h4;

      for (let i = 0; i < 80; i++) {
        let f;
        let k;
        if (i < 20) {
          f = (b & c) | (~b & d);
          k = 0x5a827999;
        } else if (i < 40) {
          f = b ^ c ^ d;
          k = 0x6ed9eba1;
        } else if (i < 60) {
          f = (b & c) | (b & d) | (c & d);
          k = 0x8f1bbcdc;
        } else {
          f = b ^ c ^ d;
          k = 0xca62c1d6;
        }

        const temp = (rotl(a, 5) + f + e + k + words[i]) | 0;
        e = d;
        d = c;
        c = rotl(b, 30);
        b = a;
        a = temp;
      }

      h0 = (h0 + a) | 0;
      h1 = (h1 + b) | 0;
      h2 = (h2 + c) | 0;
      h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0;
    }

    return [h0, h1, h2, h3, h4]
      .map((value) => (value >>> 0).toString(16).padStart(8, '0'))
      .join('');
  }

  const api = {
    detectSite,
    normalizePathname,
    parseAvitoId,
    parseCianId,
    canonicalizeUrl,
    parseListingUrl,
    looksLikeDetail,
    listingKey,
    sha1Hex,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.STParse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
