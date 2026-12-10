type Result = { passed: boolean; metrics: Readonly<Record<string, number>> };

export function cheapestPrimary(runs: Readonly<Record<string, Result | undefined>>) {
	if (!runs['1'] || !runs['2'] || !runs['3'] && !runs['4']) return undefined;
	return Object.entries(runs)
		.filter(([, run]) => run?.passed)
		.sort(([, left], [, right]) => (left?.metrics['Peak lease ($/hr)'] ?? Infinity) - (right?.metrics['Peak lease ($/hr)'] ?? Infinity))[0]?.[0];
}

export const evictionPolicies = ['First in, first out', 'Least recently used'] as const;
export const evictionTraces = [
	{ label: 'Featured requested last', metric: 'Cache hits' },
	{ label: 'Archive requested last', metric: 'Cache hits with archive last' },
] as const;

export function evictionWinner(runs: Readonly<Record<string, Result | undefined>>, trace: number) {
	const metric = evictionTraces[trace]?.metric;
	if (!metric) return undefined;
	const [fifo, lru] = evictionPolicies.map(policy => runs[policy]?.metrics[metric]);
	if (fifo === undefined || lru === undefined || fifo === lru) return undefined;
	return fifo > lru ? evictionPolicies[0] : evictionPolicies[1];
}
