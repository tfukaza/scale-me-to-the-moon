export interface Lease {
	start: number;
	end: number;
}
export interface DatabasePool {
	limit: number;
	leases: Lease[];
	waited: number;
	timeouts: number;
	longestWait: number;
	peakActive: number;
	peakWaiting: number;
}
export const newPool = (): DatabasePool => ({
	limit: 0,
	leases: [],
	waited: 0,
	timeouts: 0,
	longestWait: 0,
	peakActive: 0,
	peakWaiting: 0,
});
export const defaultLimit = (level: number) => 8 * level;
export function beginPoolSecond(pool: DatabasePool, now: number) {
	pool.leases = pool.leases.filter((l) => l.end > now);
	pool.waited = pool.timeouts = pool.longestWait = 0;
	pool.peakActive = pool.leases.filter((l) => l.start <= now).length;
	pool.peakWaiting = pool.leases.length - pool.peakActive;
}
/** Read queries occupy a connection for 100 ms. Callers give up after 150 ms waiting. */
export function acquire(pool: DatabasePool, level: number, arrival: number) {
	const limit = pool.limit || defaultLimit(level);
	pool.leases = pool.leases.filter((l) => l.end > arrival);
	// FIFO reservations remain ordered by completion because all queries hold a slot for the same time.
	const start = pool.leases.length >= limit ? pool.leases[pool.leases.length - limit].end : arrival;
	const wait = start - arrival;
	if (wait > 0) {
		pool.waited++;
		pool.longestWait = Math.max(pool.longestWait, Math.min(150, wait));
	}
	if (wait > 150) {
		pool.timeouts++;
		return false;
	}
	const lease = { start, end: start + 100 };
	const later = pool.leases.findIndex((l) => l.end > lease.end);
	if (later < 0) pool.leases.push(lease);
	else pool.leases.splice(later, 0, lease);
	const active = pool.leases.filter((l) => l.start <= arrival).length;
	pool.peakActive = Math.max(pool.peakActive, active);
	pool.peakWaiting = Math.max(pool.peakWaiting, pool.leases.length - active);
	return true;
}
