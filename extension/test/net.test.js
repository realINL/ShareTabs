const test = require('node:test');
const assert = require('node:assert/strict');

const N = require('../src/lib/net.js');

test('loopback hosts', () => {
  for (const host of ['localhost', 'LOCALHOST', 'app.localhost', '127.0.0.1', '127.10.20.30', '::1', '[::1]', '0.0.0.0']) {
    assert.equal(N.isLoopbackHostname(host), true, host);
    assert.equal(N.isPrivateHostname(host), true, host);
  }
  assert.equal(N.isLoopbackHostname('192.168.1.1'), false);
});

test('local network hosts', () => {
  for (const host of ['10.0.0.5', '172.16.0.1', '172.31.255.254', '192.168.1.50', '169.254.1.1', '100.64.0.1', '100.127.255.254', 'macbook.local', 'fc00::1', 'fd12:3456::1', 'fe80::1']) {
    assert.equal(N.isLocalNetworkHostname(host), true, host);
    assert.equal(N.isPrivateHostname(host), true, host);
  }
  for (const host of ['localhost', '127.0.0.1', '172.32.0.1', '100.128.0.1', '8.8.8.8', 'sharetabs.example.com']) {
    assert.equal(N.isLocalNetworkHostname(host), false, host);
  }
});

test('public and malformed hosts', () => {
  for (const host of ['8.8.8.8', '1.1.1.1', 'sharetabs.example.com', '999.1.1.1', '']) {
    assert.equal(N.isPrivateHostname(host), false, host);
    assert.equal(N.targetAddressSpaceFor(host), null, host);
  }
});

test('targetAddressSpace is set only for non-loopback local networks', () => {
  assert.equal(N.targetAddressSpaceFor('192.168.1.50'), 'local');
  assert.equal(N.targetAddressSpaceFor('macbook.local'), 'local');
  assert.equal(N.targetAddressSpaceFor('localhost'), null);
  assert.equal(N.targetAddressSpaceFor('127.0.0.1'), null);
});
