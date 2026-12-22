import React, {useState} from 'react';
import {ScrollView, Text, TextInput, View} from 'react-native';
import {s, ltr} from '../app/strings';
import {Button, Choice, Label, Panel, Toggle} from '../components/Controls';
import {useWorkspace} from '../store/Workspace';
import {layout, useTheme} from '../theme/Theme';
import type {ApplicationSettings, NetworkSettings} from '../types/models';
import {isVirtualSubnet} from '../utils/validation';
import {SubscriptionSelector} from '../components/SubscriptionSelector';
import {UpdatesSection} from '../components/UpdatesSection';

export function SettingsScreen({onLogout}: {onLogout(): void}) {
  const {data, save, saving, pending} = useWorkspace();
  const t = useTheme();
  const [draft, setDraft] = useState<NetworkSettings | null>(null);
  const [error, setError] = useState('');
  if (!data) {return null;}
  const {settings, subscription} = data;
  const network = draft ?? settings.network;
  const disabled = saving || pending.length > 0;
  function updateApplication(patch: Partial<ApplicationSettings>) {
    void save({...settings, application: {...settings.application, ...patch}});
  }
  function updateNetwork(patch: Partial<NetworkSettings>) {setDraft({...network, ...patch}); setError('');}
  async function saveNetwork() {
    if (!isVirtualSubnet(network.virtualSubnet)) {setError(s.subnetError); return;}
    if (await save({...settings, network}, true)) {setDraft(null);}
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={layout.page}>
    <Text accessibilityRole="header" style={[layout.title, {color: t.text}]}>{s.settings}</Text>
    <Label muted>{s.settingsHint}</Label>
    <Panel title={s.account}>
      <Label>{data.account.displayName}</Label>
      <SubscriptionSelector/>
      {subscription && <><Label muted>{s.subscriptionIdentity}: {ltr(subscription.credentialReference.id)}</Label><Label muted>{s.provisioningPending}</Label></>}
      <Button label={s.logout} onPress={onLogout}/>
    </Panel>
    <Panel title={s.appearance}>
      <Choice label={s.appearance} value={settings.application.theme} disabled={disabled}
        options={[{value: 'system', label: s.system}, {value: 'light', label: s.light}, {value: 'dark', label: s.dark}]}
        onChange={theme => updateApplication({theme})}/>
    </Panel>
    <Panel title={s.network}>
      <Label>{s.subnet}</Label>
      <TextInput accessibilityLabel={s.subnet} value={network.virtualSubnet} editable={!disabled} autoCorrect={false}
        onChangeText={virtualSubnet => updateNetwork({virtualSubnet})}
        style={[layout.input, layout.technical, {color: t.text, borderColor: error ? t.error : t.border, backgroundColor: t.background}]}/>
      <Label muted>{s.subnetHint}</Label>
      <Choice label={s.adapter} value={network.adapterId} disabled={disabled} options={data.adapters.map(adapter => ({value: adapter.id, label: adapter.name}))} onChange={adapterId => updateNetwork({adapterId})}/>
      <Choice label={s.dnsMode} value={network.dnsMode} disabled={disabled}
        options={[{value: 'virtual-subnet', label: s.virtual}, {value: 'lan-alias', label: s.alias}]}
        onChange={dnsMode => updateNetwork({dnsMode})}/>
      <Toggle label={s.quic} value={network.blockQuic} disabled={disabled} onChange={blockQuic => updateNetwork({blockQuic})}/>
      <Label muted>{s.lanHint}</Label>
      {!!error && <Text accessibilityLiveRegion="assertive" style={[layout.text, {color: t.error}]}>{error}</Text>}
      <Button label={s.save} primary disabled={disabled || !draft} onPress={() => void saveNetwork()}/>
    </Panel>
    <Panel title={s.application}>
      <Toggle label={s.startup} value={settings.application.startWithWindows} disabled={disabled} onChange={startWithWindows => updateApplication({startWithWindows})}/>
      <Toggle label={s.tray} value={settings.application.minimizeToTray} disabled={disabled} onChange={minimizeToTray => updateApplication({minimizeToTray})}/>
      <Toggle label={s.keepService} value={settings.application.keepServiceRunning} disabled={disabled} onChange={keepServiceRunning => updateApplication({keepServiceRunning})}/>
      <View style={layout.between}><Label muted>{s.appVersion}</Label><Label technical>{s.version}</Label></View>
    </Panel>
    <UpdatesSection/>
  </ScrollView>;
}
