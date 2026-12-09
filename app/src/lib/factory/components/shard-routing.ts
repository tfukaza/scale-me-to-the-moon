export const shardRecoverySeconds = 18;
export function shardRouting(age: number, cells: number, extraThreads = 0) {
	const limit = 8 + extraThreads;
	let routeRate = 0,
		offline = 0,
		warming = 0,
		peakThreads = 0;
	for (let cell = 0; cell < cells; cell++) {
		const members = (total: number) => Math.floor((total + cells - 1 - cell) / cells);
		const overloaded = 2 * (members(7) - 1) > limit;
		const rollback = overloaded && age >= 10;
		const size = members(age < 0 || rollback ? 4 : 7);
		const threads = 2 * (size - 1);
		peakThreads = Math.max(peakThreads, threads);
		if (age >= 0 && threads > limit) {
			offline++;
			continue;
		}
		if (rollback && age < shardRecoverySeconds) {
			warming++;
			routeRate += Math.floor((size * 8 * (age - 9)) / 9);
		} else routeRate += size * 8;
	}
	return { limit, routeRate, offline, warming, peakThreads };
}
