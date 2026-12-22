import React, {createContext, useContext} from 'react';
import {StyleSheet, useColorScheme} from 'react-native';
import type {ApplicationSettings} from '../types/models';
import {typography} from '../localization';

const light = {background: '#F7F7FA', surface: '#FFFFFF', sidebar: '#F0EFF7', text: '#202027', muted: '#5B5B69', border: '#D9D9E2', accent: '#6246C7', tint: '#E9E3FA', onAccent: '#FFFFFF', success: '#187344', error: '#B42332'};
const dark: typeof light = {background: '#19191F', surface: '#23232B', sidebar: '#202027', text: '#F1F1F5', muted: '#B6B6C5', border: '#42424E', accent: '#B5A0FF', tint: '#37304D', onAccent: '#201536', success: '#7BD8A2', error: '#FF9EA9'};
const Context = createContext(light);
export function ThemeProvider({mode, children}: React.PropsWithChildren<{mode: ApplicationSettings['theme']}>) {
  const system = useColorScheme();
  return <Context.Provider value={(mode === 'system' ? system : mode) === 'dark' ? dark : light}>{children}</Context.Provider>;
}
export const useTheme = () => useContext(Context);
export const layout = StyleSheet.create({
  fill: {flex: 1}, row: {flexDirection: 'row-reverse', alignItems: 'center', gap: 10, flexWrap: 'wrap'},
  between: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap'},
  text: typography.text, technical: typography.technical,
  regular: typography.regular, medium: typography.medium, semibold: typography.semibold, bold: typography.bold,
  page: {padding: 22, gap: 16}, title: {...typography.text, ...typography.semibold, fontSize: 24},
  heading: {...typography.text, ...typography.semibold, fontSize: 16}, small: {...typography.text, fontSize: 12},
  panel: {borderWidth: 1, borderRadius: 8, padding: 16, gap: 12},
  input: {...typography.text, borderWidth: 1, borderRadius: 5, paddingHorizontal: 10, paddingVertical: 7, minHeight: 36},
});
