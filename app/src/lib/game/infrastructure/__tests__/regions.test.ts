import { expect, it } from 'vitest';
import { RegionalNetwork } from '../regions';
import { host, workload, type Fault, type Infrastructure } from '../plan';
import { InfrastructureRun } from '../runtime';
import { Connections } from '../../../factory/connections';
import type { Board } from '../../../factory/topology';
import { RequestLinks } from '../../../factory/request-links';
import { WebTransport } from '../../../factory/web-transport';

function regions(): Infrastructure {
	return {
		regions: ['A', 'B'].map((id) => ({ id, managed: 0, weight: 1 })),
		hosts: [],
		workloads: [],
		ttl: 0,
		routing: 'failover',
		links: [{ a: 'A', b: 'B', latencyMs: 30, perSecond: 100, price: 0.5 }],
	};
}
it('keeps fiber, WAN, region and zone failures independent without a cluster', () => {
	const net = new RegionalNetwork(regions(), [
		{ kind: 'fiber', target: 'A', at: 2, until: 4 },
		{ kind: 'link', target: 'A>B', at: 5, until: 7 },
		{ kind: 'zone', target: 'A/A', at: 8, until: 10 },
		{ kind: 'region', target: 'A', at: 11, until: 14 },
	]);
	expect(net.ingress(2000)).toBe('B');
	expect(net.cross('A', 'B', 2000)).toBe(2040);
	expect(net.cross('B', 'A', 2000)).toBe(2040);
	expect(net.cross('A', 'B', 2000)).toBe(2050);
	expect(net.cross('A', 'B', 4980)).toBeUndefined();
	expect(net.ingress(5300)).toBe('A');
	expect(net.cross('A', 'B', 5300)).toBeUndefined();
	expect(net.cross('A', 'B', 8100)).toBe(8140);
	expect(net.ingress(11100)).toBe('B');
	expect(net.cross('B', 'A', 11100)).toBeUndefined();
});

function delivery(faults: Fault[], rented = false, deadline = 200) {
	const plan = regions();
	for (const region of plan.regions) region.control = { x: 3, y: 3 };
	const rack = { x: 7, y: 2, width: 2, height: 1 };
	plan.hosts = [host('shop', 'A', rack), host('depot', 'B', rack, rented ? 'on-demand' : 'owned')];
	plan.workloads = [
		{ ...workload('orders', 'A', 'nodejs'), calls: 'B/stock' },
		{ ...workload('inventory', 'B', 'nodejs'), service: 'stock' },
	];
	const run = new InfrastructureRun(plan, {
		duration: 4,
		requests: [{ at: 2, until: 3, rate: 1, deadline, service: 'web', via: 'B/stock' }],
		faults,
	});
	const responses: [number, number | undefined][] = [];
	run.onResponse = (_, end, version) => responses.push([end, version]);
	return { run, responses };
}

it.each([
	{ cut: 2030, reply: false, kind: 'link', target: 'B>A', rented: false },
	{ cut: 2080, reply: true, kind: 'region', target: 'A', rented: false },
	{ cut: 2020, reply: false, kind: 'link', target: '*', rented: true },
] as const)('records a $kind failure only at $cut ms, including the attempted leg', ({ cut, reply, kind, target, rented }) => {
	// The extra eight milliseconds to a rented host must not look ahead into the outage.
	const { run, responses } = delivery([
		{ kind: 'link', target: 'A>B', at: (cut + 6) / 1000, until: 3 },
		{ kind, target, at: cut / 1000, until: (cut + 5) / 1000 },
	], rented);
	run.advanceTo(cut - 1);
	const leg = run.traffic.legs.at(-1)!;
	expect(leg).toMatchObject({ cable: 'shop>depot', reply, lost: false });
	expect(leg.t0).toBeLessThan(cut);
	expect(leg.t1).toBeGreaterThan(cut);
	expect(responses).toEqual([]);
	run.advanceTo(3000);
	expect(responses).toHaveLength(1);
	expect(responses[0][0]).toBeCloseTo(cut);
	expect(responses[0][1]).toBeUndefined();
	expect(leg).toMatchObject({ lost: true, t1: responses[0][0] });
	expect(run.traffic.legs.at(-1)).toBe(leg);
	expect(run.snapshot()).toMatchObject({ served: 0, crossings: reply ? 2 : 1 });
	expect(run.traffic.stays).toHaveLength(reply ? 2 : 1);
});

it('handles an interruption at the exact end of transit, but accepts a crossing at recovery', () => {
	const net = new RegionalNetwork(regions(), [{ kind: 'link', target: 'A>B', at: 5, until: 6 }]);
	expect(net.reserve('A', 'B', 4960)).toEqual({ sent: 4970, due: 5000, interrupted: 5000 });
	expect(net.reserve('A', 'B', 5000)).toBeUndefined();
	expect(net.cross('A', 'B', 6000)).toBe(6040);
	expect(net.transfers).toBe(2);
});

it.each([
	{ deadline: 30, reply: false, cable: 'shop>depot' },
	{ deadline: 90, reply: true, cable: 'shop>depot' },
	{ deadline: 109, reply: true, cable: 'fiber-A>shop' },
])('times out on the actual $cable flight after $deadline ms', ({ deadline, reply, cable }) => {
	const { run, responses } = delivery([], false, deadline);
	run.advanceTo(2000 + deadline - 1);
	expect(responses).toEqual([]);
	const leg = run.traffic.legs.at(-1)!;
	expect(leg).toMatchObject({ cable, reply, lost: false });
	expect(leg.t1).toBeGreaterThan(2000 + deadline);
	run.advanceTo(3000);
	expect(responses).toEqual([[2000 + deadline, undefined]]);
	expect(leg).toMatchObject({ lost: true, t1: 2000 + deadline });
});

it('honors a local loss in flight even if power returns before the scheduled arrival', () => {
	const { run, responses } = delivery([{ kind: 'region', target: 'A', at: 2.002, until: 2.003 }]);
	run.advanceTo(3000);
	expect(responses).toHaveLength(1);
	expect(responses[0][0]).toBeCloseTo(2002);
	expect(run.traffic.legs).toHaveLength(1);
	expect(run.traffic.legs[0]).toMatchObject({ cable: 'fiber-A>shop', reply: false, lost: true });
	expect(run.traffic.stays).toHaveLength(0);
});

it('finishes the private round trip despite a remote public fiber cut', () => {
	const { run, responses } = delivery([{ kind: 'fiber', target: 'B', at: 2.03, until: 3 }]);
	run.advanceTo(3000);
	expect(run.snapshot()).toMatchObject({ served: 1, crossings: 2, transfer: 1 });
	expect(responses).toHaveLength(1);
	expect(responses[0][0]).toBeCloseTo(2000 + 2 * (4 + 1000 / 88 + 40));
	expect(run.traffic.legs.map((leg) => [leg.cable, leg.reply])).toEqual([
		['fiber-A>shop', false], ['shop>depot', false], ['shop>depot', true], ['fiber-A>shop', true],
	]);
});
it('enforces the same edge rule on ordinary factory equipment and preserves local transit', () => {
	const p = regions(),
		links = p.links;
	p.links = [];
	const board: Board = {
		infrastructure: p,
		nodes: [
			{ id: 'app', label: 'App', kind: 'app', x: 0, y: 0, region: 'A', level: 1 },
			{ id: 'db', label: 'DB', kind: 'primary', x: 0, y: 0, region: 'B', level: 1 },
		],
		links: [['app', 'db']],
		authorPrimary: false,
		replicaShare: 0,
	};
	const graph = new Connections(board);
	expect(graph.from('app')).toEqual([]);
	expect(graph.diagnostics('app')).toContain('Install a private inter-region link.');
	const send = () =>
		new WebTransport(new Connections(board), new RequestLinks(board, {}, 1000)).transfer(
			{ from: 'app', to: 'db' },
			0,
			200,
		);
	expect(send()).toBeNull();
	p.links = links;
	expect(send()).toBe(40);
	delete board.infrastructure;
	for (const machine of board.nodes) delete machine.region;
	expect(send()).toBe(4);
});
it('does not silently share a private queue across regions', () => {
	const p = regions();
	p.hosts = [{ ...host('h', 'B', { x: 7, y: 1, width: 2, height: 1 }), joined: false }];
	p.workloads = [{ ...workload('encoder', 'B', 'ffmpeg'), standalone: 'h' }];
	const run = new InfrastructureRun(p, {
		duration: 6,
		jobs: [{ at: 2, count: 1, service: 'video', workMs: 500, region: 'A' }],
	});
	run.advanceTo(6000);
	expect(run.snapshot()).toMatchObject({ waiting: 1, completed: 0 });
});

it('resolves each public Service independently while addresses are cached', () => {
	const net = new RegionalNetwork({ ...regions(), ttl: 10 });
	for (let i = 0; i < 60; i++) expect(net.ingress(i, (id) => id === 'A', 'web')).toBe('A');
	expect(net.ingress(75, (id) => id === 'B', 'downloads')).toBe('B');
	expect(net.ingress(90, (id) => id === 'B', 'web')).toBe('A');
});

it('identifies a reused address even when the entrance has closed, until the exact expiry', () => {
	const net = new RegionalNetwork({ ...regions(), ttl: 3 }, [{ kind: 'fiber', target: 'A', at: 1, until: 4 }]);
	for (let i = 0; i < 60; i++) expect(net.ingress(0)).toBe('A');
	expect(net.cachedAddress).toBeUndefined();
	expect(net.ingress(999)).toBe('A');
	expect(net.cachedAddress).toBe('A');
	expect(net.ingress(1000)).toBeUndefined();
	expect(net.cachedAddress).toBe('A');
	expect(net.ingress(3000)).toBe('B');
	expect(net.cachedAddress).toBeUndefined();
});

it('reserves independent queue space for each region and reports the local backlog', () => {
	const run = new InfrastructureRun(regions(), {
		duration: 3,
		jobs: [
			{ at: 1, count: 1000, service: 'video', workMs: 500, region: 'A' },
			{ at: 1, count: 2, service: 'video', workMs: 500, region: 'B' },
		],
	});
	run.advanceTo(2000);
	expect(run.snapshot()).toMatchObject({ waiting: 1002, districts: [{ waiting: 1000 }, { waiting: 2 }] });
});
