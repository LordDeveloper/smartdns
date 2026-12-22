import React, {useState} from 'react';
import {Linking, View} from 'react-native';
import {config} from '../app/config';
import {s} from '../app/strings';
import {Button, Message} from './Controls';

export function TelegramAction({purchase = false}: {purchase?: boolean}) {
  const [error, setError] = useState('');
  async function open() {
    if (!/^https:\/\/t\.me\/[A-Za-z0-9_]+(?:\?[A-Za-z0-9_=&%-]*)?$/.test(config.telegramBotUrl)) {setError(s.telegramPending); return;}
    try {await Linking.openURL(config.telegramBotUrl); setError('');}
    catch {setError(s.networkError);}
  }
  return <View style={{gap: 6}}><Button label={purchase ? s.purchase : s.getCode} onPress={() => void open()}/>{!!error && <Message text={error}/>}</View>;
}
