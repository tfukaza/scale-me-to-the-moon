import { expect, it } from 'vitest';
import { host, workload, type Demand, type Infrastructure } from '../plan';
import { InfrastructureRun } from '../runtime';

function catalog() {
	const plan: Infrastructure = {
		regions: [{ id: 'A', managed: 0, weight: 1, control: { x: 3, y: 3 } }],
		hosts: [host('shop', 'A', { x: 7, y: 2, width: 3, height: 1 })],
		workloads: [
			{ ...workload('catalog', 'A', 'nodejs'), replicas: 2, service: 'price', calls: 'stock' },
			{ ...workload('inventory', 'A', 'nodejs'), service: 'stock' },
		],
		ttl: 0, routing: 'failover', links: [],
	};
	const demand: Demand = {
		duration: 4,
		requests: [{ at: 2, until: 3, rate: 150, deadline: 200, service: 'price', via: 'stock' }],
	};
	return new InfrastructureRun(plan, demand, 7143);
}

it('keeps the entry workload through return hops and reports the actual refusing dependency', () => {
	const run = catalog(), plain = catalog();
	const entries = new Set<string | undefined>(), refused = new Set<string | undefined>();
	let delivered = 0;
	run.onResponse = (_origin, _at, version, _home, _log, _want, _id, _cached, _blocked, entry, refusal) => {
		entries.add(entry);
		if (version === undefined) refused.add(refusal);
		else {
			expect(refusal).toBeUndefined();
			delivered++;
		}
	};
	run.advanceTo(4000);
	plain.advanceTo(4000);
	expect(run.snapshot()).toEqual(plain.snapshot());
	expect(entries).toEqual(new Set(['catalog']));
	expect(delivered).toBeGreaterThan(0);
	expect(refused).toContain('inventory');
	expect(refused).not.toContain('catalog');
});
