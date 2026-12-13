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
export const defaultPoolWaitMs = 150;
function pruneAndCount(pool: DatabasePool, now: number) {
	let live = 0, active = 0;
	for (const lease of pool.leases) {
		if (lease.end <= now) continue;
		pool.leases[live++] = lease;
		if (lease.start <= now) active++;
	}
	pool.leases.length = live;
	return active;
}
export function beginPoolSecond(pool: DatabasePool, now: number) {
	const active = pruneAndCount(pool, now);
	pool.waited = pool.timeouts = pool.longestWait = 0;
	pool.peakActive = active;
	pool.peakWaiting = pool.leases.length - pool.peakActive;
}
/** Read queries occupy a connection for 100 ms. Callers give up after 150 ms waiting. */
export function acquire(pool: DatabasePool, level: number, arrival: number) {
	return reserveConnection(pool, level, arrival) !== null;
}
export function reserveConnection(pool: DatabasePool, level: number, arrival: number, maxWait = defaultPoolWaitMs): Lease | null {
	const limit = pool.limit || defaultLimit(level);
	const previousActive = pruneAndCount(pool, arrival);
	// FIFO reservations remain ordered by completion because all queries hold a slot for the same time.
	const start = pool.leases.length >= limit ? pool.leases[pool.leases.length - limit].end : arrival;
	const wait = start - arrival;
	if (wait > 0) {
		pool.waited++;
		pool.longestWait = Math.max(pool.longestWait, Math.min(maxWait, wait));
	}
	if (wait > maxWait) {
		pool.timeouts++;
		return null;
	}
	const lease = { start, end: start + 100 };
	const later = pool.leases.findIndex((l) => l.end > lease.end);
	if (later < 0) pool.leases.push(lease);
	else pool.leases.splice(later, 0, lease);
	const active = previousActive + Number(start <= arrival);
	pool.peakActive = Math.max(pool.peakActive, active);
	pool.peakWaiting = Math.max(pool.peakWaiting, pool.leases.length - active);
	return lease;
}
