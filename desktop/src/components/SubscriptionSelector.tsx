import React from 'react';
import {s, ltr} from '../app/strings';
import {useWorkspace} from '../store/Workspace';
import {Choice, Label} from './Controls';

export function SubscriptionSelector() {
  const {data, load, loading, saving, pending} = useWorkspace();
  if (!data?.subscription) {return null;}
  if (data.subscriptions.length === 1) {return <Label>{s.activeSubscription}: {data.subscription.name} | {ltr(data.subscription.remainingDays)} {s.remaining}</Label>;}
  return <Choice label={s.switchSubscription} value={data.subscription.id} disabled={loading || saving || pending.length > 0}
    options={data.subscriptions.map(sub => ({value: sub.id, label: `${sub.name} | ${ltr(sub.remainingDays)} ${s.remaining} | ${ltr((sub.remainingBytes / 1e9).toFixed(1))} ${s.gigabytes} ${s.remainingTraffic} | ${sub.status === 'active' ? s.active : s.expired}`}))}
    onChange={id => {if (id !== data.subscription?.id) {void load(id);}}}/>;
}
