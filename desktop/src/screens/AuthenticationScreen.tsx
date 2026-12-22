import React, {useRef, useState} from 'react';
import {ScrollView, Text, TextInput, View} from 'react-native';
import type {AuthenticationService} from '../services/interfaces';
import type {Session} from '../types/models';
import {ServiceError} from '../services/errors';
import {s, ltr} from '../app/strings';
import {layout, useTheme} from '../theme/Theme';
import {Button, Label, Message} from '../components/Controls';
import {TelegramAction} from '../components/TelegramAction';

export function AuthenticationScreen({service, onAuthenticated, notice}: {service: AuthenticationService; onAuthenticated(session: Session): void; notice?: string}) {
  const t = useTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  async function submit() {
    if (submitting.current) {return;}
    if (!code.trim()) {setError(s.invalidCode); return;}
    submitting.current = true; setBusy(true); setError('');
    const input = code.trim(); setCode('');
    try {onAuthenticated(await service.exchangeCode({code: input}));}
    catch (failure) {
      setError(failure instanceof ServiceError ? failure.code === 'expired-code' ? s.expiredCode : failure.code === 'invalid-code' ? s.invalidCode : s.networkError : s.authError);
      submitting.current = false; setBusy(false);
    }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" style={{flex: 1, backgroundColor: t.background}} contentContainerStyle={{flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24}}>
    <View style={{width: '100%', maxWidth: 440, gap: 18}}>
      <View accessible={false} style={{alignSelf: 'flex-end', backgroundColor: t.tint, borderRadius: 10, padding: 14}}><Text style={[layout.technical, layout.bold, {fontSize: 24, color: t.accent}]}>S</Text></View>
      <Text accessibilityRole="header" style={[layout.title, {color: t.text}]}>{s.app}</Text>
      <Label>{s.authHint}</Label>
      {!!notice && <Message text={notice}/>}
      <View style={{gap: 7}}><Label>{s.loginCode}</Label>
        <TextInput accessibilityLabel={s.loginCode} value={code} onChangeText={value => {setCode(value); setError('');}}
          autoCapitalize="none" autoCorrect={false} maxLength={128} editable={!busy} onSubmitEditing={() => void submit()}
          style={[layout.input, layout.technical, {color: t.text, backgroundColor: t.surface, borderColor: error ? t.error : t.border}]}/>
        <Button label={s.signIn} primary disabled={busy || !code.trim()} onPress={() => void submit()}/>
      </View>
      {busy && <Message busy text={s.loading}/>}
      {!!error && <Text accessibilityLiveRegion="assertive" style={[layout.text, {color: t.error}]}>{error}</Text>}
      <TelegramAction/>
      <Label muted>{s.authMock}</Label><Label muted>{ltr(`${s.app} ${s.version}`)}</Label>
    </View>
  </ScrollView>;
}
