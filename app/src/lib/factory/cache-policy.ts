export const defaultCachePolicy = { ttl: 8, entries: 32 } as const;
export const cacheLifetimes: readonly number[] = [0.5, 1, 2, 4, 8];
export const cityCacheLifetimes: readonly number[] = [0.5, 1, 2, 4, 6, 8, 20];
export const cacheLifetimeHelp = 'New copies use this lifetime. Copies already in memory keep their original expiry.';

export function cacheLifetimeLabel(seconds: number) {
	return seconds + (seconds === 1 ? ' second' : ' seconds');
}

export type CacheLookup =
	| { outcome: 'hit'; version: number; remainingMs: number }
	| { outcome: 'expired'; version: number }
	| { outcome: 'cold' };

export function cacheIsLive(expiresAt: number, now: number) {
	return expiresAt > now;
}

export function cacheLookup(now: number, expiry: number, version: number, msPerUnit = 1): Exclude<CacheLookup, { outcome: 'cold' }> {
	return cacheIsLive(expiry, now)
		? { outcome: 'hit', version, remainingMs: Math.max(1, Math.round((expiry - now) * msPerUnit)) }
		: { outcome: 'expired', version };
}

export function cacheLookupLabel(lookup: CacheLookup) {
	switch (lookup.outcome) {
		case 'hit': return 'Cache hit · v' + lookup.version + ' · ' + lookup.remainingMs + ' ms left at lookup';
		case 'expired': return 'Expired miss · cached v' + lookup.version + ' had reached its deadline';
		case 'cold': return 'Cold miss · no matching copy in memory';
	}
}

export function setCacheLifetime(machine: { cachePolicy?: { ttl: number; entries: number } }, seconds: number) {
	machine.cachePolicy = { ...defaultCachePolicy, ...machine.cachePolicy, ttl: seconds };
}
