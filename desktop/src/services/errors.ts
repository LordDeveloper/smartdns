export type ServiceErrorCode = 'invalid-code' | 'expired-code' | 'network' | 'session-expired' | 'unauthorized';
export class ServiceError extends Error {
  constructor(public readonly code: ServiceErrorCode) {super(code); this.name = 'ServiceError';}
}
export function isSessionError(error: unknown): boolean {
  return error instanceof ServiceError && (error.code === 'session-expired' || error.code === 'unauthorized');
}
