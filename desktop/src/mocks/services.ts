import type {CredentialStorage, Services} from '../services/interfaces';
import {ServiceError} from '../services/errors';
import type {Account, CredentialReference, Peer, Session, Settings, Subscription} from '../types/models';
import {isVirtualSubnet} from '../utils/validation';
import {s} from '../localization';

const countries = s.locations;

export function createMockServices(): Services {
  const secrets = new Map<string, Uint8Array>();
  let nextCredential = 0;
  const credentials: CredentialStorage = {
    async store(secret, purpose) {
      const reference = {id: `mock-credential-${++nextCredential}`, purpose};
      secrets.set(reference.id, secret.slice()); return reference;
    },
    async read(reference) {
      const value = secrets.get(reference.id);
      if (!value) {throw new ServiceError('unauthorized');}
      return value.slice();
    },
    async remove(reference) {secrets.get(reference.id)?.fill(0); secrets.delete(reference.id);},
    async clear() {secrets.forEach(value => value.fill(0)); secrets.clear();},
  };
  let session: Session | null = null;
  let scenario: 'multiple' | 'single' | 'none' = 'multiple';
  const consumed = new Set<string>();
  const account: Account = {id: 'mock-account', displayName: s.previewAccount, telegramUsername: null};
  let peers = new Map<string, Peer[]>();
  let subscriptions: Subscription[] = [];
  let settings: Settings = {
    application: {theme: 'system', startWithWindows: false, minimizeToTray: false, keepServiceRunning: true},
    network: {virtualSubnet: '10.250.0.0/16', adapterId: 'mock-auto', dnsMode: 'virtual-subnet', blockQuic: false},
  };
  function requireSession() {
    if (!session || Date.parse(session.expiresAt) <= Date.now()) {throw new ServiceError('session-expired');}
    return session;
  }
  function getPeers(id: string) {
    requireSession();
    const allowed = subscriptions.some(sub => sub.id === id) && scenario !== 'none' && (scenario !== 'single' || id === 'personal');
    const result = peers.get(id);
    if (!allowed || !result) {throw new ServiceError('unauthorized');}
    return result;
  }
  async function seed() {
    peers = new Map(); subscriptions = [];
    for (const [index, id] of ['personal', 'work'].entries()) {
      // No private key or fabricated public key: these references identify mock slots only.
      const credentialReference: CredentialReference = await credentials.store(new Uint8Array(), 'wireguard-private-key');
      subscriptions.push({id, name: index === 0 ? s.personal : s.work, status: 'active', wireGuardPublicKey: null,
        credentialReference, createdAt: '2026-12-01T00:00:00Z', expiresAt: '2027-01-19T00:00:00Z',
        remainingDays: index === 0 ? 28 : 14, usedBytes: index === 0 ? 12.4e9 : 4e9,
        allowanceBytes: index === 0 ? 100e9 : 50e9, remainingBytes: index === 0 ? 87.6e9 : 46e9,
        availablePeers: 100, activePeers: index === 0 ? 3 : 1});
      peers.set(id, Array.from({length: 100}, (_, i): Peer => {
        const [countryCode, country, city] = countries[i % countries.length]!;
        const enabled = i < (index === 0 ? 3 : 1);
        return {id: `peer-${i + 1}`, subscriptionId: id, name: `${city} ${String(Math.floor(i / 5) + 1).padStart(2, '0')}`,
          country, countryCode, serverId: `${countryCode.toLowerCase()}-${Math.floor(i / 20) + 1}`,
          egressIpv4: `${index === 0 ? '203.0.113' : '198.51.100'}.${i + 1}`, localDns: `10.250.${index}.${i + 1}`,
          latencyMs: 18 + (i * 13 + index * 7) % 94, enabled, status: enabled ? 'mock-active' : 'inactive'};
      }));
    }
    const prefix = settings.network.virtualSubnet.split('.').slice(0, 2).join('.');
    for (const [index, id] of ['personal', 'work'].entries()) {
      peers.set(id, peers.get(id)!.map((peer, i) => ({...peer, localDns: `${prefix}.${index}.${i + 1}`})));
    }
  }
  return {
    credentials,
    authentication: {
      async exchangeCode({code}) {
        if (code === '999999') {throw new ServiceError('expired-code');}
        if (code === '888888') {throw new ServiceError('network');}
        if (!['123456', '111111', '000000', '777777'].includes(code) || consumed.has(code)) {throw new ServiceError('invalid-code');}
        consumed.add(code); await credentials.clear(); await seed();
        scenario = code === '111111' ? 'single' : code === '000000' ? 'none' : 'multiple';
        session = {id: 'mock-session', accountId: account.id, mode: 'mock',
          expiresAt: new Date(Date.now() + (code === '777777' ? 0 : 3600000)).toISOString(),
          accessCredential: await credentials.store(new Uint8Array(), 'access-token'),
          refreshCredential: await credentials.store(new Uint8Array(), 'refresh-token')};
        return {...session};
      },
    },
    account: {async getCurrent() {requireSession(); return {...account};}},
    session: {
      async restore() {if (!session) {return null;} return {...requireSession()};},
      async refresh() {return {...requireSession()};},
      async signOut() {session = null; peers.clear(); subscriptions = []; await credentials.clear();},
    },
    subscription: {async listActive() {
      requireSession();
      return subscriptions.filter(sub => scenario !== 'none' && (scenario !== 'single' || sub.id === 'personal')).map(sub => ({...sub,
        credentialReference: {...sub.credentialReference}, activePeers: peers.get(sub.id)!.filter(peer => peer.enabled).length}));
    }},
    peers: {
      async list(id) {return getPeers(id).map(peer => ({...peer}));},
      async setEnabled(subscriptionId, id, enabled) {
        const peer = getPeers(subscriptionId).find(item => item.id === id);
        if (!peer) {throw new ServiceError('unauthorized');}
        peer.enabled = enabled; peer.status = enabled ? 'mock-active' : 'inactive'; return {...peer};
      },
    },
    network: {
      async adapters() {requireSession(); return [{id: 'mock-auto', name: s.automaticAdapter}, {id: 'mock-ethernet', name: s.ethernetAdapter}];},
      async statistics(id) {getPeers(id); return {downloadBytesPerSecond: id === 'personal' ? 2400000 : 500000, uploadBytesPerSecond: 180000, source: 'mock'};},
      async configure(network) {
        requireSession();
        if (!isVirtualSubnet(network.virtualSubnet)) {throw new Error('invalid-subnet');}
        const prefix = network.virtualSubnet.split('.').slice(0, 2).join('.');
        for (const [index, id] of ['personal', 'work'].entries()) {
          peers.set(id, peers.get(id)!.map((peer, i) => ({...peer, localDns: `${prefix}.${index}.${i + 1}`})));
        }
      },
    },
    settings: {
      async get() {requireSession(); return {application: {...settings.application}, network: {...settings.network}};},
      async save(next) {requireSession(); settings = {application: {...next.application}, network: {...next.network}};},
    },
    core: {async status() {requireSession(); return {state: 'mock-unavailable'};}},
  };
}
