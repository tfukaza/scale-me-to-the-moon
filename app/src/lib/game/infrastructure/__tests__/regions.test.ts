import { expect, it } from 'vitest';
import { RegionalNetwork } from '../regions';
import { host, workload, type Infrastructure } from '../plan';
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
