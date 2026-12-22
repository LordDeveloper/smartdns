import React, {useState} from 'react';
import {Text, useWindowDimensions, View} from 'react-native';
import {s, ltr} from '../app/strings';
import {Button, Label, Message} from '../components/Controls';
import {HomeScreen} from '../screens/HomeScreen';
import {PeersScreen} from '../screens/PeersScreen';
import {SettingsScreen} from '../screens/SettingsScreen';
import {useWorkspace} from '../store/Workspace';
import {layout, ThemeProvider, useTheme} from '../theme/Theme';
import {SubscriptionSelector} from '../components/SubscriptionSelector';
import {TelegramAction} from '../components/TelegramAction';
import {useUpdates} from '../store/Updates';

type Page = 'home' | 'peers' | 'settings';
function Content({onLogout}: {onLogout(): void}) {
  const {data, loading, error, notice, load} = useWorkspace();
  const updates = useUpdates();
  const [page, setPage] = useState<Page>('home');
  const t = useTheme();
  const compact = useWindowDimensions().width < 800;
  return <View style={{flex: 1, direction: 'ltr', flexDirection: 'row-reverse', backgroundColor: t.background}}>
    <View style={{width: compact ? 116 : 176, padding: compact ? 8 : 14, gap: 9, backgroundColor: t.sidebar, borderLeftWidth: 1, borderLeftColor: t.border}}>
      <Text accessibilityRole="header" style={[layout.text, layout.bold, {fontSize: compact ? 16 : 19, color: t.accent, paddingVertical: 12}]}>{s.app}</Text>
      {(['home', 'peers', 'settings'] as const).map(item => <Button key={item} label={s[item]} selected={page === item} onPress={() => setPage(item)}/>)}
      <View style={{flex: 1}}/>
      <Label muted>{s.service}</Label><Label muted technical>{s.version}</Label>
    </View>
    <View style={layout.fill}>
      <View style={{paddingHorizontal: compact ? 12 : 22, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.border}}><Label muted>{s.mock}</Label></View>
      {page !== 'settings' && updates.manifest && <View accessibilityLiveRegion="polite" style={[layout.between, {paddingHorizontal: 22, paddingVertical: 8}]}>
        <Label>{s.updateAvailable} {ltr(updates.manifest.version)}</Label>
        <Button label={s.openUpdates} onPress={() => setPage('settings')}/>
      </View>}
      {data && !loading && <View style={{paddingHorizontal: 22, paddingTop: 10, gap: 6}}><Label muted>{data.account.displayName}</Label><SubscriptionSelector/></View>}
      {loading ? <View style={layout.page}><Message text={s.loading} busy/></View> : error ?
        <View style={layout.page}><Message text={error}/><Button label={s.retry} onPress={() => void load()}/></View> : data ? <>
          {!!notice && <View style={{paddingHorizontal: 22}}><Message text={notice}/></View>}
          {page === 'settings' ? <SettingsScreen key={data.subscription?.id ?? 'none'} onLogout={onLogout}/> : !data.subscription ?
            <View style={layout.page}><Label>{s.noSubscriptions}</Label><TelegramAction purchase/></View> :
            page === 'home' ? <HomeScreen onAddPeer={() => setPage('peers')}/> : <PeersScreen key={data.subscription.id}/>}
        </> : null}
    </View>
  </View>;
}
export function Shell({onLogout}: {onLogout(): void}) {
  const {data} = useWorkspace();
  return <ThemeProvider mode={data?.settings.application.theme ?? 'system'}><Content onLogout={onLogout}/></ThemeProvider>;
}
