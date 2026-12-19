import { live as cacheIsLive } from '../game/resources/cache';
export const defaultCachePolicy = { ttl: 8, entries: 32 } as const;
export type CacheLookup =
	| { outcome: 'hit'; version: number; remainingMs: number }
	| { outcome: 'expired'; version: number }
	| { outcome: 'cold' };

export { cacheIsLive };

export function cacheLookup(now: number, expiry: number, version: number, msPerUnit = 1): Exclude<CacheLookup, { outcome: 'cold' }> {
	return cacheIsLive(expiry, now)
		? { outcome: 'hit', version, remainingMs: Math.max(1, Math.round((expiry - now) * msPerUnit)) }
		: { outcome: 'expired', version };
}
