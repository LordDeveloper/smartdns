import settings from '../../config.json';
import version from '../../version.json';

export const config = {...settings, version: version.version} as const;
export function updateMetadataUrl(): string | null {
  if (config.distributionMode !== 'signed') {return null;}
  if (config.releaseChannel !== 'stable') {return null;}
  if (!/^[A-Za-z0-9-]+$/.test(config.githubOwner) || !/^[A-Za-z0-9_.-]+$/.test(config.githubRepository)) {return null;}
  const expected = `https://github.com/${config.githubOwner}/${config.githubRepository}/releases/latest/download/update-stable-x64.json`;
  // Arbitrary endpoints require a separately reviewed authenticated distribution adapter.
  if (config.updateMetadataUrl && config.updateMetadataUrl !== expected) {return null;}
  return expected;
}
