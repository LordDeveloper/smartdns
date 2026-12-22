import React from 'react';
import {FlatList, Text, View} from 'react-native';
import {s, ltr} from '../app/strings';
import {Button, Label, Panel} from '../components/Controls';
import {PeerRow} from '../components/PeerRow';
import {useWorkspace} from '../store/Workspace';
import {layout, useTheme} from '../theme/Theme';
import {peerIdentity} from '../utils/identity';

export function HomeScreen({onAddPeer}: {onAddPeer(): void}) {
  const {data, toggle, pending, saving} = useWorkspace();
  const t = useTheme();
  if (!data?.subscription) {return null;}
  const active = data.peers.filter(peer => peer.enabled);
  const subscription = data.subscription;
  const percent = Math.min(100, Math.max(0, subscription.usedBytes / Math.max(1, subscription.allowanceBytes) * 100));
  return <FlatList data={active} keyExtractor={peerIdentity} initialNumToRender={8} windowSize={5}
    contentContainerStyle={layout.page} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={{gap: 16}}>
      <Text accessibilityRole="header" style={[layout.title, {color: t.text}]}>{s.home}</Text>
      <Label muted>{s.welcome}</Label>
      <Panel title={s.subscription}>
        <Label>{subscription.name}</Label>
        <View style={layout.between}><Text style={[layout.text, layout.semibold, {color: t.success}]}>{subscription.status === 'active' ? s.active : s.expired}</Text><Label>{ltr(subscription.remainingDays)} {s.remaining}</Label></View>
        <Label>{s.trafficUsage}: {ltr(`${(subscription.usedBytes / 1e9).toFixed(1)} / ${subscription.allowanceBytes / 1e9}`)} {s.gigabytes}</Label>
        <View accessibilityRole="progressbar" accessibilityLabel={s.subscription} accessibilityValue={{min: 0, max: 100, now: percent}}
          style={{height: 5, borderRadius: 3, backgroundColor: t.border, overflow: 'hidden', alignItems: 'flex-end'}}><View style={{height: 5, width: `${percent}%`, backgroundColor: t.accent}}/></View>
      </Panel>
      <View style={layout.between}><Text accessibilityRole="header" style={[layout.heading, {color: t.text}]}>{s.activePeers} ({ltr(active.length)})</Text><Button primary label={s.addPeer} onPress={onAddPeer}/></View>
    </View>}
    renderItem={({item}) => <PeerRow peer={item} onToggle={() => void toggle(item)} disabled={saving || pending.includes(peerIdentity(item))}/>}
    ListEmptyComponent={<Label muted>{s.noActive}</Label>}
    ListFooterComponent={<Panel title={s.network}>
      <View style={layout.between}><Label muted>{s.subnet}</Label><Label technical>{data.settings.network.virtualSubnet}</Label></View>
      <View style={layout.between}><Label muted>{s.download} / {s.upload}</Label><Label technical>{(data.traffic.downloadBytesPerSecond / 1e6).toFixed(2)} / {(data.traffic.uploadBytesPerSecond / 1e6).toFixed(2)} MB/s</Label></View>
      <View style={layout.between}><Label muted>{s.activePeers} / {s.available}</Label><Label technical>{active.length} / {data.peers.length}</Label></View>
    </Panel>}/>;
}
