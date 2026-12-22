import type {Peer} from '../types/models';
export const peerIdentity = (peer: Pick<Peer, 'subscriptionId' | 'id'>) => JSON.stringify([peer.subscriptionId, peer.id]);
