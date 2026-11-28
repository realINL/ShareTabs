(function (global) {
  'use strict';

  function normalize(hostname) {
    return String(hostname || '')
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '');
  }

  function ipv4Octets(host) {
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!match) return null;
    const octets = match.slice(1).map(Number);
    if (octets.some((value) => value > 255)) return null;
    return octets;
  }

  function isLoopbackHostname(hostname) {
    const host = normalize(hostname);
    if (!host) return false;
    if (host === 'localhost' || host.endsWith('.localhost')) return true;
    if (host === '::1' || host === '0.0.0.0') return true;

    const octets = ipv4Octets(host);
    if (octets && octets[0] === 127) return true;
    return false;
  }

  function isLocalNetworkHostname(hostname) {
    const host = normalize(hostname);
    if (!host) return false;
    if (host.endsWith('.local')) return true;

    if (host === 'fc00::' || /^f[cd][0-9a-f]{2}:/.test(host)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(host)) return true;

    const octets = ipv4Octets(host);
    if (!octets) return false;
    const [a, b] = octets;

    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  function isPrivateHostname(hostname) {
    return isLoopbackHostname(hostname) || isLocalNetworkHostname(hostname);
  }

  function targetAddressSpaceFor(hostname) {
    return isLocalNetworkHostname(hostname) ? 'local' : null;
  }

  const api = {
    isLoopbackHostname,
    isLocalNetworkHostname,
    isPrivateHostname,
    targetAddressSpaceFor,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.STNet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
