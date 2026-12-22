import React, {useState} from 'react';
import {ActivityIndicator, Modal, Pressable, ScrollView, Switch, Text, TextInput, View} from 'react-native';
import {layout, useTheme} from '../theme/Theme';
import {s, ltr} from '../app/strings';

export function Label({children, muted = false, technical = false}: React.PropsWithChildren<{muted?: boolean; technical?: boolean}>) {
  const t = useTheme();
  return <Text style={[technical ? layout.technical : layout.text, {color: muted ? t.muted : t.text, fontSize: 13}]}>{technical ? ltr(React.Children.toArray(children).join('')) : children}</Text>;
}
export function Button({label, onPress, primary = false, disabled = false, selected = false}: {
  label: string; onPress(): void; primary?: boolean; disabled?: boolean; selected?: boolean;
}) {
  const t = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{disabled, selected}} disabled={disabled} onPress={onPress}
    style={({pressed}) => ({minHeight: 34, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 5,
      borderWidth: 1, borderColor: selected ? t.accent : t.border,
      backgroundColor: primary ? t.accent : selected || pressed ? t.tint : t.surface, opacity: disabled ? 0.5 : 1})}>
    <Text style={[layout.text, selected || primary ? layout.semibold : layout.regular, {fontSize: 13, color: primary ? t.onAccent : t.text}]}>{label}</Text>
  </Pressable>;
}
export function Panel({title, children}: React.PropsWithChildren<{title: string}>) {
  const t = useTheme();
  return <View style={[layout.panel, {backgroundColor: t.surface, borderColor: t.border}]}>
    <Text accessibilityRole="header" style={[layout.heading, {color: t.text}]}>{title}</Text>{children}
  </View>;
}
export function Toggle({label, value, onChange, disabled = false}: {label: string; value: boolean; onChange(value: boolean): void; disabled?: boolean}) {
  return <View style={layout.between}><Label>{label}</Label><Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange}/></View>;
}
export function Choice<T extends string>({label, value, options, onChange, disabled = false}: {
  label: string; value: T; options: readonly {value: T; label: string}[]; onChange(value: T): void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  return <View style={{gap: 5}}>
    <Label muted>{label}</Label>
    <Button disabled={disabled} label={options.find(option => option.value === value)?.label ?? value} onPress={() => setOpen(true)}/>
    <Modal visible={open} transparent onRequestClose={() => setOpen(false)}>
      <View style={{flex: 1, backgroundColor: '#00000066', justifyContent: 'center', alignItems: 'center', padding: 24}}>
        <View accessibilityViewIsModal style={[layout.panel, {width: '100%', maxWidth: 420, maxHeight: '80%', backgroundColor: t.surface, borderColor: t.border}]}>
          <Text accessibilityRole="header" style={[layout.heading, {color: t.text}]}>{label}</Text>
          <ScrollView contentContainerStyle={{gap: 6}}>{options.map(option => <Button key={option.value} label={option.label} selected={option.value === value}
            onPress={() => {onChange(option.value); setOpen(false);}}/>)}</ScrollView>
          <Button label={s.close} onPress={() => setOpen(false)}/>
        </View>
      </View>
    </Modal>
  </View>;
}
export function Message({text, busy = false}: {text: string; busy?: boolean}) {
  return <View accessibilityLiveRegion="polite" style={[layout.row, {paddingVertical: 8}]}>{busy && <ActivityIndicator/>}<Label>{text}</Label></View>;
}
export function CopyDns({address}: {address: string}) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  return <>
    <Button label={s.copy} onPress={() => setOpen(true)}/>
    <Modal visible={open} transparent onRequestClose={() => setOpen(false)}>
      <View style={{flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#00000066'}}>
        <View accessibilityViewIsModal style={[layout.panel, {width: '100%', maxWidth: 420, backgroundColor: t.surface, borderColor: t.border}]}>
          <Text accessibilityRole="header" style={[layout.heading, {color: t.text}]}>{s.clipboardTitle}</Text>
          <Label>{s.clipboardHint}</Label>
          <TextInput autoFocus selectTextOnFocus accessibilityLabel={s.dns} value={address}
            onChangeText={() => {}} style={[layout.input, layout.technical, {color: t.text, borderColor: t.border}]}/>
          <Button label={s.close} onPress={() => setOpen(false)}/>
        </View>
      </View>
    </Modal>
  </>;
}
