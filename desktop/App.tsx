import React, {useEffect, useRef, useState} from 'react';
import {AppState, SafeAreaView} from 'react-native';
import {createMockServices} from './src/mocks/services';
import {createUpdateService} from './src/services/updates';
import {isSessionError} from './src/services/errors';
import {Shell} from './src/navigation/Shell';
import {AuthenticationScreen} from './src/screens/AuthenticationScreen';
import {WorkspaceProvider} from './src/store/Workspace';
import {UpdateProvider} from './src/store/Updates';
import {ThemeProvider} from './src/theme/Theme';
import {Message} from './src/components/Controls';
import {s} from './src/app/strings';
import type {AuthenticationState, Session} from './src/types/models';

export default function App() {
  const [services] = useState(createMockServices);
  const [updates] = useState(createUpdateService);
  const [authentication, setAuthentication] = useState<AuthenticationState>({status: 'restoring'});
  const revision = useRef(0);
  async function signOut(expired = false) {
    const id = ++revision.current;
    try {await services.session.signOut();}
    finally {if (id === revision.current) {setAuthentication({status: 'signed-out', ...(expired ? {reason: 'expired' as const} : {})});}}
  }
  function signedIn(session: Session) {++revision.current; setAuthentication({status: 'signed-in', session});}
  useEffect(() => {
    let mounted = true;
    async function restore() {
      const id = revision.current;
      try {
        const session = await services.session.restore();
        if (mounted && id === revision.current) {setAuthentication(session ? {status: 'signed-in', session} : {status: 'signed-out'});}
      } catch (error) {
        if (mounted && id === revision.current) {
          if (isSessionError(error)) {try {await services.session.signOut();} catch { /* Local sign-out is required even when revocation fails. */ }}
          if (mounted && id === revision.current) {setAuthentication({status: 'signed-out', reason: isSessionError(error) ? 'expired' : 'network'});}
        }
      }
    }
    void restore();
    const listener = AppState.addEventListener('change', state => {if (state === 'active') {void restore();}});
    return () => {mounted = false; listener.remove();};
  }, [services]);
  return <SafeAreaView style={{flex: 1, direction: 'ltr'}}><UpdateProvider service={updates}>
    {authentication.status === 'restoring' ? <ThemeProvider mode="system"><Message busy text={s.loading}/></ThemeProvider> :
      authentication.status === 'signed-out' ? <ThemeProvider mode="system"><AuthenticationScreen service={services.authentication} onAuthenticated={signedIn}
        notice={authentication.reason === 'expired' ? s.sessionExpired : authentication.reason === 'network' ? s.networkError : undefined}/></ThemeProvider> :
        <WorkspaceProvider key={authentication.session.id} services={services} onExpired={() => {void signOut(true).catch(() => {});}}>
          <Shell onLogout={() => {void signOut().catch(() => {});}}/>
        </WorkspaceProvider>}
  </UpdateProvider></SafeAreaView>;
}
