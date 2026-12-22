const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('../desktop/node_modules/typescript');

// Pure TS modules only; no React Native host, network or real credentials.
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const result = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true,
  }});
  module._compile(result.outputText, filename);
};

const {s, ltr, locale, typography} = require('../desktop/src/localization/index.ts');
const {createMockServices} = require('../desktop/src/mocks/services.ts');
const {stableVersion, newerVersion, parseManifest, createUpdateService} = require('../desktop/src/services/updates.ts');
const {peerIdentity} = require('../desktop/src/utils/identity.ts');
const {config} = require('../desktop/src/app/config.ts');

test('Persian is default and approved navigation terminology is centralized', () => {
  assert.equal(locale, 'fa-IR');
  assert.equal(s.home, 'خانه');
  assert.equal(s.peers, 'خروجی‌ها');
  assert.equal(s.settings, 'تنظیمات');
  assert.equal(s.signIn, 'ورود به حساب');
  for (const [key, value] of Object.entries(s)) {
    if (typeof value === 'string') {
      assert.doesNotMatch(value, /[\u06F0-\u06F9\u0660-\u0669]/u, key);
    }
  }
});

test('technical text keeps Latin digits and LTR isolation', () => {
  for (const value of ['10.250.0.1', '2001:db8::1', '123456', 'v0.1.0', '89 ms', 'https://example.com']) {
    assert.equal(ltr(value), '\u2066' + value + '\u2069');
  }
});

test('application and technical text use packaged Vazirmatn with centralized weights', () => {
  assert.equal(typography.text.fontFamily, 'ms-appx:///Assets/Fonts/#Vazirmatn');
  assert.equal(typography.technical.fontFamily, typography.text.fontFamily);
  assert.equal(typography.text.textAlign, 'right');
  assert.equal(typography.technical.textAlign, 'left');
  assert.equal(typography.text.fontWeight, '400');
  assert.equal(typography.technical.fontWeight, '400');
  assert.deepEqual(['regular', 'medium', 'semibold', 'bold'].map(key => typography[key].fontWeight), ['400', '500', '600', '700']);
});

test('bundled assets are static TrueType fonts with the required weights and SIL license', () => {
  const fonts = path.join(__dirname, '../desktop/assets/fonts');
  for (const [name, weight] of [['Regular', 400], ['Medium', 500], ['SemiBold', 600], ['Bold', 700]]) {
    const data = fs.readFileSync(path.join(fonts, `Vazirmatn-${name}.ttf`));
    assert.ok(data.length >= 12, name);
    assert.equal(data.readUInt32BE(0), 0x00010000, name);
    const count = data.readUInt16BE(4);
    assert.ok(count > 0 && 12 + count * 16 <= data.length, name);
    const tables = new Map();
    for (let i = 0; i < count; i++) {
      const record = 12 + i * 16;
      const tag = data.toString('ascii', record, record + 4);
      const offset = data.readUInt32BE(record + 8);
      const length = data.readUInt32BE(record + 12);
      assert.ok(offset + length <= data.length, `${name}: ${tag}`);
      tables.set(tag, data.subarray(offset, offset + length));
    }
    for (const tag of ['head', 'name', 'cmap', 'glyf', 'loca', 'OS/2']) {
      assert.ok(tables.get(tag)?.length > 0, `${name}: ${tag}`);
    }
    assert.equal(tables.has('fvar'), false, `${name} must be static`);
    assert.equal(tables.get('OS/2').readUInt16BE(4), weight, name);
  }
  const license = fs.readFileSync(path.join(fonts, 'OFL.txt'), 'utf8');
  assert.match(license, /Vazirmatn Project Authors/);
  assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);
});

test('RTL layout uses explicit native ordering without mobile RTL mutation', () => {
  const root = path.join(__dirname, '../desktop/src');
  const shell = fs.readFileSync(path.join(root, 'navigation/Shell.tsx'), 'utf8');
  const theme = fs.readFileSync(path.join(root, 'theme/Theme.tsx'), 'utf8');
  assert.match(shell, /flexDirection: 'row-reverse'/);
  assert.match(shell, /borderLeftWidth/);
  assert.match(theme, /flexDirection: 'row-reverse'/);
  assert.doesNotMatch(shell + theme, /forceRTL|allowRTL/);
});

test('mock display data is Persian and subscription DNS identities do not collide', async () => {
  const services = createMockServices();
  await services.authentication.exchangeCode({code: '123456'});
  assert.equal((await services.account.getCurrent()).displayName, s.previewAccount);
  const subscriptions = await services.subscription.listActive();
  assert.deepEqual(subscriptions.map(sub => sub.name), [s.personal, s.work]);
  const addresses = new Set();
  for (const subscription of subscriptions) {
    const peers = await services.peers.list(subscription.id);
    for (const peer of peers) {
      assert.match(peer.country, /[\u0600-\u06ff]/u);
      assert.equal(addresses.has(peer.localDns), false);
      addresses.add(peer.localDns);
    }
  }
});

test('update versions accept only exact stable Latin semantic versions', () => {
  assert.deepEqual(stableVersion('0.1.0'), [0, 1, 0]);
  for (const value of ['01.1.0', '0.1.0-rc.1', '۰.۱.۰', 'v0.1.0', '0.1.0\n']) {
    assert.equal(stableVersion(value), null);
  }
  assert.equal(newerVersion('0.1.1', '0.1.0'), true);
  assert.equal(newerVersion('0.1.0', '0.1.0'), false);
});

test('unsigned development mode disables update checks regardless of configured repository', async () => {
  const original = {...config};
  Object.assign(config, {distributionMode: 'unsigned-artifact', githubOwner: 'TEST-OWNER', githubRepository: 'TEST-REPOSITORY', windowsPublisher: 'CN=Test'});
  try {
    const service = createUpdateService({available: true,
      async downloadAndVerify() {throw new Error('must-not-download');},
      async install() {throw new Error('must-not-install');}});
    assert.equal(service.configured, false);
    assert.equal(service.canInstall, false);
    await assert.rejects(service.check(new AbortController().signal), /updates-unconfigured/);
  } finally {Object.assign(config, original);}
});

test('login error scenarios and consumed codes remain explicit mock behavior', async () => {
  const services = createMockServices();
  assert.equal(services.authentication.signIn, undefined);
  await assert.rejects(services.authentication.exchangeCode({code: 'invalid'}), {code: 'invalid-code'});
  await assert.rejects(services.authentication.exchangeCode({code: '999999'}), {code: 'expired-code'});
  await assert.rejects(services.authentication.exchangeCode({code: '888888'}), {code: 'network'});
  await services.authentication.exchangeCode({code: '111111'});
  assert.equal((await services.subscription.listActive()).length, 1);
  await services.session.signOut();
  assert.equal(await services.session.restore(), null);
  await assert.rejects(services.authentication.exchangeCode({code: '111111'}), {code: 'invalid-code'});
  await services.authentication.exchangeCode({code: '000000'});
  assert.equal((await services.subscription.listActive()).length, 0);
});

test('peer mutations use composite identities and preserve DNS assignments', async () => {
  const services = createMockServices();
  await services.authentication.exchangeCode({code: '123456'});
  const [a, b] = await services.subscription.listActive();
  const first = (await services.peers.list(a.id))[0];
  const second = (await services.peers.list(b.id))[0];
  assert.notEqual(peerIdentity(first), peerIdentity(second));
  await services.peers.setEnabled(first.subscriptionId, first.id, false);
  assert.equal((await services.peers.list(a.id))[0].localDns, first.localDns);
  assert.equal((await services.peers.list(b.id))[0].enabled, second.enabled);
  await assert.rejects(services.peers.list('unowned-subscription'), {code: 'unauthorized'});
});

test('update manifests reject unsafe transport, mismatched identity and malformed values', async () => {
  const original = {...config};
  Object.assign(config, {githubOwner: 'TEST-OWNER', githubRepository: 'TEST-REPOSITORY'});
  try {
    const base = 'https://github.com/TEST-OWNER/TEST-REPOSITORY';
    const manifest = {schemaVersion: 1, version: '0.2.0', channel: 'stable', publishedAt: '2026-12-22T00:00:00.000Z',
      architecture: 'x64', installerFilename: 'SmartDNS-0.2.0-x64.appx', installerUrl: `${base}/releases/download/v0.2.0/SmartDNS-0.2.0-x64.appx`,
      installerSize: 100, sha256: 'a'.repeat(64), releaseNotesUrl: `${base}/releases/tag/v0.2.0`, releaseNotes: 'Changes',
      minimumWindowsVersion: '10.0.19041.0', packagingType: 'appx'};
    assert.equal(parseManifest(manifest).version, '0.2.0');
    for (const patch of [{installerUrl: 'http://untrusted.invalid/setup.exe'}, {sha256: 'a'.repeat(64) + '\n'},
      {architecture: 'arm64'}, {version: '0.2.0-beta'}, {publishedAt: '2026-02-31T00:00:00.000Z'}, {minimumWindowsVersion: '10.0.999999.0'}]) {
      assert.throws(() => parseManifest({...manifest, ...patch}));
    }
    const service = createUpdateService();
    assert.equal(service.canInstall, false);
    await assert.rejects(service.download(manifest, new AbortController().signal, () => {}));
    await assert.rejects(service.install({handle: 'unverified', version: manifest.version}, manifest));
  } finally {Object.assign(config, original);}
});
