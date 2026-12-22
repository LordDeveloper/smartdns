import React from 'react';
import {Switch, Text, View} from 'react-native';
import type {Peer} from '../types/models';
import {s, ltr} from '../app/strings';
import {layout, useTheme} from '../theme/Theme';
import {CopyDns, Label} from './Controls';

export function PeerRow({peer, onToggle, disabled = false, detailed = false}: {peer: Peer; onToggle(): void; disabled?: boolean; detailed?: boolean}) {
  const t = useTheme();
  return <View style={[layout.between, {paddingVertical: 12, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: t.border}]}>
    <View style={[layout.row, {flex: 1, minWidth: 160}]}>
      <View accessibilityLabel={peer.country} style={{backgroundColor: t.tint, padding: 8, borderRadius: 5}}><Text style={[layout.technical, layout.semibold, {color: t.text}]}>{ltr(peer.countryCode)}</Text></View>
      <View style={{gap: 4, flexShrink: 1}}>
        <Text style={[layout.text, layout.semibold, {color: t.text, fontSize: 14}]}>{peer.name}</Text>
        <Label muted>{s.dns}: {ltr(peer.localDns)}</Label>
        {detailed && <><Label muted>{ltr(peer.id)} | {s.server}: {ltr(peer.serverId)}</Label><Label muted>{s.egress}: {ltr(peer.egressIpv4)}</Label></>}
      </View>
    </View>
    <View style={{gap: 4, minWidth: 95}}>
      <Text style={[layout.text, {fontSize: 12, color: peer.enabled ? t.success : t.muted}]}>{peer.status === 'mock-active' ? s.mockActive : s.inactive}</Text>
      <Label muted>{peer.latencyMs === null ? s.unknownLatency : ltr(`${peer.latencyMs} ms`)}</Label>
    </View>
    <CopyDns address={peer.localDns}/>
    <Switch accessibilityLabel={`${peer.name}${s.enableSuffix}`} value={peer.enabled} disabled={disabled} onValueChange={onToggle}/>
  </View>;
}
