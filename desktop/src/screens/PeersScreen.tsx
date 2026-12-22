import React, {useState} from 'react';
import {FlatList, Text, TextInput, View} from 'react-native';
import {s, ltr} from '../app/strings';
import {Button, Choice, Label} from '../components/Controls';
import {PeerRow} from '../components/PeerRow';
import {useWorkspace} from '../store/Workspace';
import {layout, useTheme} from '../theme/Theme';
import {peerIdentity} from '../utils/identity';

export function PeersScreen() {
  const {data, toggle, pending, saving, load} = useWorkspace();
  const t = useTheme();
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('all');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [sort, setSort] = useState<'name' | 'latency'>('name');
  if (!data) {return null;}
  const countries = Array.from(new Set(data.peers.map(peer => peer.country))).sort();
  const text = query.trim().toLowerCase();
  const peers = data.peers.filter(peer =>
    (country === 'all' || peer.country === country) &&
    (status === 'all' || peer.enabled === (status === 'active')) &&
    [peer.name, peer.country, peer.countryCode, peer.egressIpv4, peer.localDns].some(value => value.toLowerCase().includes(text)),
  ).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'fa-IR') : (a.latencyMs ?? Infinity) - (b.latencyMs ?? Infinity) || a.name.localeCompare(b.name, 'fa-IR'));
  return <View style={[layout.fill, layout.page]}>
    <View style={layout.between}><Text accessibilityRole="header" style={[layout.title, {color: t.text}]}>{s.peers} ({ltr(peers.length)})</Text><Button label={s.refresh} disabled={saving || pending.length > 0} onPress={() => void load()}/></View>
    <Label muted>{s.peerHint}</Label>
    <TextInput accessibilityLabel={s.search} placeholder={s.search} placeholderTextColor={t.muted} value={query} onChangeText={setQuery}
      style={[layout.input, {color: t.text, borderColor: t.border, backgroundColor: t.surface}]}/>
    <View style={layout.row}>
      <Choice label={s.countries} value={country} options={[{value: 'all', label: s.allCountries}, ...countries.map(value => ({value, label: value}))]} onChange={setCountry}/>
      <Choice<'all' | 'active' | 'inactive'> label={s.filter} value={status} options={[{value: 'all', label: s.all}, {value: 'active', label: s.active}, {value: 'inactive', label: s.inactiveFilter}]} onChange={setStatus}/>
      <Choice<'name' | 'latency'> label={s.sort} value={sort} options={[{value: 'name', label: s.name}, {value: 'latency', label: s.latency}]} onChange={setSort}/>
    </View>
    <FlatList style={layout.fill} data={peers} keyExtractor={peerIdentity} initialNumToRender={10} maxToRenderPerBatch={12} windowSize={5}
      keyboardShouldPersistTaps="handled" renderItem={({item}) => <PeerRow detailed peer={item} onToggle={() => void toggle(item)} disabled={saving || pending.includes(peerIdentity(item))}/>}
      ListEmptyComponent={<View style={{gap: 12, paddingVertical: 20}}><Label>{s.noPeers}</Label><Button label={s.clear} onPress={() => {setQuery(''); setCountry('all'); setStatus('all');}}/></View>}/>
  </View>;
}
