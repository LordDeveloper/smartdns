import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import type {UpdateManifest, UpdateService, VerifiedUpdate} from '../services/updates';

type Status = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'installing' | 'cancelled' | 'error' | 'unconfigured';
function useUpdateState(service: UpdateService) {
  const [automatic, setAutomaticValue] = useState(true);
  const [status, setStatus] = useState<Status>(service.configured ? 'idle' : 'unconfigured');
  const [manifest, setManifest] = useState<UpdateManifest | null>(null);
  const [progress, setProgress] = useState(0);
  const verified = useRef<VerifiedUpdate | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const generation = useRef(0);
  async function check() {
    if (controller.current || !service.configured) {return;}
    const request = new AbortController(); controller.current = request;
    const id = ++generation.current; setStatus('checking'); verified.current = null;
    try {
      const result = await service.check(request.signal);
      if (mounted.current && id === generation.current) {setManifest(result); setStatus(result ? 'available' : 'current');}
    } catch {if (mounted.current && id === generation.current) {setStatus('error');}}
    finally {if (id === generation.current) {controller.current = null;}}
  }
  async function download() {
    if (!manifest || controller.current || !service.canInstall) {return;}
    const request = new AbortController(); controller.current = request;
    const id = ++generation.current; verified.current = null; setProgress(0); setStatus('downloading');
    try {
      const result = await service.download(manifest, request.signal, (received, total) => {
        if (mounted.current && id === generation.current && total > 0) {setProgress(Math.max(0, Math.min(100, received / total * 100)));}
      });
      if (mounted.current && id === generation.current) {verified.current = result; setStatus('ready');}
    } catch {if (mounted.current && id === generation.current) {setStatus('error');}}
    finally {if (id === generation.current) {controller.current = null;}}
  }
  function cancel() {
    ++generation.current; controller.current?.abort(); controller.current = null; verified.current = null; setStatus('cancelled');
  }
  function setAutomatic(value: boolean) {
    setAutomaticValue(value);
    if (!value && controller.current && status === 'checking') {cancel();}
    if (value && !controller.current) {void check();}
  }
  const installing = useRef(false);
  async function install() {
    if (!verified.current || !manifest || !service.canInstall || installing.current) {return;}
    installing.current = true; setStatus('installing');
    try {await service.install(verified.current, manifest);}
    catch {if (mounted.current) {verified.current = null; setStatus('error');}}
    finally {installing.current = false;}
  }
  useEffect(() => {
    mounted.current = true;
    if (automatic) {void check();}
    return () => {mounted.current = false; ++generation.current; controller.current?.abort(); controller.current = null;};
    // One startup check; the preference is session-only until native settings exist.
  }, [service]);
  return {automatic, setAutomatic, status, manifest, progress, check, download, cancel, install, canInstall: service.canInstall};
}
const Context = createContext<ReturnType<typeof useUpdateState> | null>(null);
export function UpdateProvider({service, children}: React.PropsWithChildren<{service: UpdateService}>) {
  return <Context.Provider value={useUpdateState(service)}>{children}</Context.Provider>;
}
export function useUpdates() {const value = useContext(Context); if (!value) {throw new Error('UpdateProvider required');} return value;}
