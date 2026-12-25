import { HttpHeaders } from '@angular/common/http';

/*
 * Apart from save-once.ts: services that load at start use this, and must not pull Material's dialog into the first bundle.
 */

/** An id like MongoDB's own: seconds since 1970, then 8 random bytes. */
export function newRequestId(): string {
  const random = crypto.getRandomValues(new Uint8Array(8)); // not randomUUID: that needs https, and phone tests use http
  const seconds = Math.floor(Date.now() / 1000);
  return seconds.toString(16).padStart(8, '0') + Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Sent with a new record, so the server makes it only once (server: services/save-once.ts). */
export const onceHeaders = (requestId: string): HttpHeaders => new HttpHeaders({ 'Idempotency-Key': requestId });
