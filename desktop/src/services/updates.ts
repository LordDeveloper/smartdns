import {config, updateMetadataUrl} from '../app/config';

export interface UpdateManifest {
  schemaVersion: 1;
  version: string;
  channel: 'stable';
  publishedAt: string;
  architecture: 'x64';
  installerFilename: string;
  installerUrl: string;
  installerSize: number;
  sha256: string;
  releaseNotesUrl: string;
  releaseNotes: string;
  minimumWindowsVersion: string;
  packagingType: 'appx' | 'msix';
}
export interface VerifiedUpdate {
  // Opaque native handle, never an arbitrary filesystem path supplied by the UI.
  handle: string;
  version: string;
}
export interface NativeUpdateAdapter {
  readonly available: boolean;
  downloadAndVerify(request: {manifest: UpdateManifest; expectedPublisher: string}, signal: AbortSignal,
    progress: (received: number, total: number) => void): Promise<VerifiedUpdate>;
  // Native implementation MUST revalidate hash, publisher trust, package identity,
  // architecture, OS minimum and version immediately before launching installation.
  install(verified: VerifiedUpdate, manifest: UpdateManifest): Promise<void>;
}
export interface UpdateService {
  readonly configured: boolean;
  readonly canInstall: boolean;
  check(signal: AbortSignal): Promise<UpdateManifest | null>;
  download(manifest: UpdateManifest, signal: AbortSignal, progress: (received: number, total: number) => void): Promise<VerifiedUpdate>;
  install(verified: VerifiedUpdate, manifest: UpdateManifest): Promise<void>;
}

export function stableVersion(value: string): number[] | null {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value) || value.trim() !== value) {return null;}
  const parts = value.split('.').map(Number);
  return parts.every(part => Number.isSafeInteger(part) && part <= 65535) ? parts : null;
}
export function newerVersion(candidate: string, current: string): boolean {
  const a = stableVersion(candidate); const b = stableVersion(current);
  if (!a || !b) {return false;}
  for (let i = 0; i < 3; i++) {if (a[i] !== b[i]) {return a[i]! > b[i]!;}}
  return false;
}
export function parseManifest(value: unknown): UpdateManifest {
  if (!value || typeof value !== 'object') {throw new Error('invalid-manifest');}
  const item = value as Record<string, unknown>;
  const version = typeof item.version === 'string' ? item.version : '';
  const filename = typeof item.installerFilename === 'string' ? item.installerFilename : '';
  const repository = `https://github.com/${config.githubOwner}/${config.githubRepository}`;
  if (!stableVersion(version) || item.schemaVersion !== 1 || item.channel !== 'stable' || item.architecture !== 'x64' ||
      !['appx', 'msix'].includes(String(item.packagingType)) ||
      !/^SmartDNS-\d+\.\d+\.\d+-x64\.(appx|msix)$/.test(filename) ||
      filename !== `SmartDNS-${version}-x64.${item.packagingType}` ||
      item.installerUrl !== `${repository}/releases/download/v${version}/${filename}` ||
      item.releaseNotesUrl !== `${repository}/releases/tag/v${version}` ||
      typeof item.installerSize !== 'number' || !Number.isSafeInteger(item.installerSize) || item.installerSize <= 0 || item.installerSize > 2 * 1024 ** 3 ||
      typeof item.sha256 !== 'string' || item.sha256.length !== 64 || !/^[a-fA-F0-9]{64}$/.test(item.sha256) ||
      typeof item.publishedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(item.publishedAt) ||
      !Number.isFinite(Date.parse(item.publishedAt)) || new Date(item.publishedAt).toISOString() !== item.publishedAt ||
      typeof item.minimumWindowsVersion !== 'string' || !/^10\.0\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(item.minimumWindowsVersion) ||
      item.minimumWindowsVersion.trim() !== item.minimumWindowsVersion || item.minimumWindowsVersion.split('.').some(part => Number(part) > 65535) ||
      typeof item.releaseNotes !== 'string' || item.releaseNotes.length > 4000) {throw new Error('invalid-manifest');}
  return item as unknown as UpdateManifest;
}

const unavailableNativeAdapter: NativeUpdateAdapter = {
  available: false,
  async downloadAndVerify() {throw new Error('secure-native-update-adapter-unavailable');},
  async install() {throw new Error('secure-native-update-adapter-unavailable');},
};

export function createUpdateService(adapter: NativeUpdateAdapter = unavailableNativeAdapter): UpdateService {
  const endpoint = updateMetadataUrl();
  const canInstall = Boolean(endpoint && config.windowsPublisher && adapter.available);
  return {
    configured: Boolean(endpoint), canInstall,
    async check(signal) {
      if (!endpoint) {throw new Error('updates-unconfigured');}
      const response = await fetch(endpoint, {signal, headers: {Accept: 'application/json', 'Cache-Control': 'no-cache'}});
      if (!response.ok) {throw new Error('update-http-error');}
      const size = Number(response.headers.get('content-length') ?? '0');
      if (size > 65536) {throw new Error('manifest-too-large');}
      const body = await response.text();
      if (body.length > 65536) {throw new Error('manifest-too-large');}
      const manifest = parseManifest(JSON.parse(body));
      return newerVersion(manifest.version, config.version) ? manifest : null;
    },
    async download(manifest, signal, progress) {
      if (!canInstall || !newerVersion(manifest.version, config.version)) {throw new Error('secure-update-unavailable');}
      return adapter.downloadAndVerify({manifest: parseManifest(manifest), expectedPublisher: config.windowsPublisher}, signal, progress);
    },
    async install(verified, manifest) {
      if (!canInstall || verified.version !== manifest.version || !newerVersion(manifest.version, config.version)) {throw new Error('unverified-update');}
      await adapter.install(verified, parseManifest(manifest));
    },
  };
}
