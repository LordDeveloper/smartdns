export type PeerStatus = 'mock-active' | 'inactive';
export interface Peer {
  id: string;
  subscriptionId: string;
  name: string;
  country: string;
  countryCode: string;
  serverId: string;
  egressIpv4: string;
  localDns: string;
  latencyMs: number | null;
  enabled: boolean;
  status: PeerStatus;
}
export interface Subscription {
  id: string;
  name: string;
  status: 'active' | 'expired';
  wireGuardPublicKey: string | null;
  credentialReference: CredentialReference;
  createdAt: string;
  expiresAt: string;
  remainingDays: number;
  usedBytes: number;
  allowanceBytes: number;
  remainingBytes: number;
  availablePeers: number;
  activePeers: number;
}
export interface TrafficStatistics {
  downloadBytesPerSecond: number;
  uploadBytesPerSecond: number;
  source: 'mock';
}
export interface NetworkSettings {
  virtualSubnet: string;
  adapterId: string;
  dnsMode: 'virtual-subnet' | 'lan-alias';
  blockQuic: boolean;
}
export interface ApplicationSettings {
  theme: 'system' | 'light' | 'dark';
  startWithWindows: boolean;
  minimizeToTray: boolean;
  keepServiceRunning: boolean;
}
export interface CoreServiceStatus {
  state: 'mock-unavailable';
}
export type CredentialPurpose = 'access-token' | 'refresh-token' | 'wireguard-private-key';
export interface CredentialReference {id: string; purpose: CredentialPurpose}
export interface Account {id: string; displayName: string; telegramUsername: string | null}
export interface Session {
  id: string;
  accountId: string;
  expiresAt: string;
  mode: 'mock' | 'production';
  accessCredential: CredentialReference;
  refreshCredential: CredentialReference;
}
export type AuthenticationState =
  | {status: 'restoring'}
  | {status: 'signed-out'; reason?: 'expired' | 'network'}
  | {status: 'signed-in'; session: Session};
export interface NetworkAdapter {id: string; name: string}
export interface Settings {
  application: ApplicationSettings;
  network: NetworkSettings;
}
