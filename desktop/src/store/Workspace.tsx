import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import type {Services} from '../services/interfaces';
import type {Account, CoreServiceStatus, NetworkAdapter, Peer, Settings, Subscription, TrafficStatistics} from '../types/models';
import {isSessionError} from '../services/errors';
import {peerIdentity} from '../utils/identity';
import {s} from '../app/strings';

interface Snapshot {
  account: Account; subscriptions: Subscription[];
  peers: Peer[]; subscription: Subscription | null; settings: Settings;
  traffic: TrafficStatistics; adapters: NetworkAdapter[]; core: CoreServiceStatus;
}
function useWorkspaceState(services: Services, onExpired: () => void) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const locks = useRef(new Set<string>());
  const operation = useRef(false);
  const selected = useRef<string | undefined>();
  const mounted = useRef(true);
  function failed(failure: unknown, message: string) {
    if (!mounted.current) {return;}
    if (isSessionError(failure)) {onExpired();} else {setNotice(message);}
  }
  async function load(subscriptionId?: string) {
    if (operation.current || locks.current.size) {return;}
    operation.current = true; setLoading(true); setError(''); setNotice('');
    if (subscriptionId) {selected.current = subscriptionId;}
    // Hide old peers immediately; only the selected subscription is actionable.
    setData(current => current && ({...current, peers: [], subscription: null}));
    try {
      const [account, subscriptions, settings, adapters, core] = await Promise.all([
        services.account.getCurrent(), services.subscription.listActive(), services.settings.get(), services.network.adapters(), services.core.status(),
      ]);
      const subscription = subscriptions.find(sub => sub.id === selected.current) ?? subscriptions[0] ?? null;
      selected.current = subscription?.id;
      const [peers, traffic]: [Peer[], TrafficStatistics] = subscription ? await Promise.all([services.peers.list(subscription.id), services.network.statistics(subscription.id)]) :
        [[], {downloadBytesPerSecond: 0, uploadBytesPerSecond: 0, source: 'mock' as const}];
      if (mounted.current) {setData({account, subscriptions, settings, adapters, core, subscription, peers, traffic});}
    } catch (failure) {
      if (mounted.current) {if (isSessionError(failure)) {onExpired();} else {setError(s.loadError);}}
    } finally {operation.current = false; if (mounted.current) {setLoading(false);}}
  }
  useEffect(() => {
    mounted.current = true; void load();
    return () => {mounted.current = false;};
    // This provider is remounted for each authenticated session.
  }, [services]);

  async function toggle(peer: Peer) {
    const identity = peerIdentity(peer);
    if (locks.current.has(identity) || operation.current || selected.current !== peer.subscriptionId) {return;}
    locks.current.add(identity); setPending([...locks.current]); setNotice('');
    const enabled = !peer.enabled;
    function apply(updated: Peer) {
      setData(current => {
        if (!current || current.subscription?.id !== peer.subscriptionId) {return current;}
        const peers = current.peers.map(item => peerIdentity(item) === identity ? updated : item);
        const subscription = {...current.subscription, activePeers: peers.filter(item => item.enabled).length};
        return {...current, peers, subscription, subscriptions: current.subscriptions.map(sub => sub.id === subscription.id ? subscription : sub)};
      });
    }
    apply({...peer, enabled, status: enabled ? 'mock-active' : 'inactive'});
    try {const updated = await services.peers.setEnabled(peer.subscriptionId, peer.id, enabled); if (mounted.current) {apply(updated);}}
    catch (failure) {if (mounted.current) {apply(peer); failed(failure, s.peerError);}}
    finally {locks.current.delete(identity); if (mounted.current) {setPending([...locks.current]);}}
  }
  async function save(settings: Settings, networkChanged = false): Promise<boolean> {
    if (operation.current || locks.current.size) {return false;}
    operation.current = true; setSaving(true); setNotice('');
    try {
      if (networkChanged) {await services.network.configure(settings.network);}
      await services.settings.save(settings);
      const peers = selected.current ? await services.peers.list(selected.current) : [];
      if (mounted.current) {setData(current => current && ({...current, settings, peers})); setNotice(s.saved);}
      return true;
    } catch (failure) {failed(failure, s.saveError); return false;}
    finally {operation.current = false; if (mounted.current) {setSaving(false);}}
  }
  return {data, loading, error, notice, pending, saving, load, toggle, save};
}
const Context = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export function WorkspaceProvider({services, onExpired, children}: React.PropsWithChildren<{services: Services; onExpired(): void}>) {
  return <Context.Provider value={useWorkspaceState(services, onExpired)}>{children}</Context.Provider>;
}
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) {throw new Error('WorkspaceProvider required');} return value;
}
