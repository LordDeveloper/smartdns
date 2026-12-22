import React from 'react';
import {Linking, View} from 'react-native';
import {s, ltr} from '../app/strings';
import {useUpdates} from '../store/Updates';
import {Button, Label, Panel, Toggle} from './Controls';

export function UpdatesSection() {
  const update = useUpdates();
  const statuses = {idle: s.updateIdle, unconfigured: s.updateUnconfigured, checking: s.updateChecking,
    current: s.updateCurrent, available: s.updateAvailable, downloading: s.updateDownloading,
    ready: s.updateReady, installing: s.updateInstalling, cancelled: s.updateCancelled, error: s.updateError};
  const busy = ['checking', 'downloading', 'installing'].includes(update.status);
  return <Panel title={s.updates}>
    <Label>{s.currentVersion}: {ltr(s.version)}</Label>
    <Label>{statuses[update.status]}</Label>
    <Toggle label={s.automaticChecks} value={update.automatic} onChange={update.setAutomatic}/>
    <Button label={update.status === 'error' ? s.updateRetry : s.checkUpdates} disabled={busy || update.status === 'unconfigured'} onPress={() => void update.check()}/>
    {update.manifest && <View style={{gap: 8}}>
      <Label>{s.latestVersion}: {ltr(update.manifest.version)}</Label>
      <Label muted>{s.notesUnavailable}</Label>
      <Button label={s.releaseNotes} onPress={() => {void Linking.openURL(update.manifest!.releaseNotesUrl).catch(() => {});}}/>
      {!update.canInstall && <Label muted>{s.updateBlocked}</Label>}
      {update.status === 'downloading' ? <><Label technical>{Math.round(update.progress)}%</Label><Button label={s.updateCancel} onPress={update.cancel}/></> :
        <Button label={s.updateDownload} disabled={!update.canInstall || busy} onPress={() => void update.download()}/>}
      <Button label={s.updateInstall} primary disabled={!update.canInstall || update.status !== 'ready'} onPress={() => void update.install()}/>
    </View>}
  </Panel>;
}
