import type {Account, CoreServiceStatus, CredentialPurpose, CredentialReference, NetworkAdapter, NetworkSettings, Peer, Session, Settings, Subscription, TrafficStatistics} from '../types/models';

export interface AuthenticationService {
  // A production implementation exchanges a short-lived code over HTTPS.
  exchangeCode(request: {code: string}): Promise<Session>;
}
export interface AccountService {getCurrent(): Promise<Account>}
export interface SessionService {
  restore(): Promise<Session | null>;
  refresh(): Promise<Session>;
  // Must clear local credentials even if remote revocation fails.
  signOut(): Promise<void>;
}
export interface CredentialStorage {
  store(secret: Uint8Array, purpose: CredentialPurpose): Promise<CredentialReference>;
  read(reference: CredentialReference): Promise<Uint8Array>;
  remove(reference: CredentialReference): Promise<void>;
  clear(): Promise<void>;
}
export interface SubscriptionService {listActive(): Promise<Subscription[]>}
export interface PeerService {
  list(subscriptionId: string): Promise<Peer[]>;
  setEnabled(subscriptionId: string, id: string, enabled: boolean): Promise<Peer>;
}
export interface NetworkService {
  adapters(): Promise<NetworkAdapter[]>;
  statistics(subscriptionId: string): Promise<TrafficStatistics>;
  configure(settings: NetworkSettings): Promise<void>;
}
export interface SettingsService {
  get(): Promise<Settings>;
  save(settings: Settings): Promise<void>;
}
export interface CoreService {status(): Promise<CoreServiceStatus>}
export interface Services {
  authentication: AuthenticationService;
  account: AccountService;
  session: SessionService;
  credentials: CredentialStorage;
  subscription: SubscriptionService;
  peers: PeerService;
  network: NetworkService;
  settings: SettingsService;
  core: CoreService;
}
