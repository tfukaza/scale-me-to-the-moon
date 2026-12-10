import { connectedSandbox } from './connected-sandbox';
import { describe, it, expect } from 'vitest';
import { Sandbox } from '../sandbox';
import { advanceSeconds } from '../clock';
import { Factory } from '../engine';
import { copyBoard, offers } from '../topology';

describe('shared routing and customer promises', () => {
	it('serves the same public graph in contract and sandbox, including author rereads', () => {
		const s = connectedSandbox(19);
		s.setIncidents(false);
		const f = new Factory(copyBoard(s.state.board), offers[0]);
		f.customer('edit', 'published');
		advanceSeconds(f, 2);
		advanceSeconds(s, 25);
		expect(f.failed).toBe(0);
		expect(f.lastCustomer?.headline).toBe('published');
		expect(s.state.total.fresh).toBe(1);
		expect(s.state.total.served).toBeGreaterThan(0);
		s.disconnect('clients', 'router1');
		f.board = copyBoard(s.state.board);
		advanceSeconds(s, 1);
		advanceSeconds(f, 2);
		expect(f.served).toBe(0);
		expect(s.state.lastServed).toBe(0);
	});
	it('keeps private work running during a public cut and freezes only delivery during a private cut', () => {
		const s = connectedSandbox(90);
		s.state.pipeline.workers = 0;
		s.state.videoSlots = 0;
		advanceSeconds(s, 12);
		const queued = s.state.clickQueue.length,
			work = s.state.jobs.reduce((n, j) => n + j.left, 0),
			accepted = s.state.total.accepted;
		expect(queued).toBeGreaterThan(8);
		s.state.pipeline.workers = 1;
		s.state.videoSlots = 1;
		s.startFault(true);
		s.tick();
		expect(s.state.total.accepted).toBe(accepted);
		expect(s.state.lastServed).toBe(0);
		expect(s.state.clickQueue).toHaveLength(queued - 8);
		expect(s.state.jobs.reduce((n, j) => n + j.left, 0)).toBeLessThan(work);
		advanceSeconds(s, s.event!.end - s.state.time);
		expect(s.startFault('private')).toBe(true);
		const depth = s.state.clickQueue.length,
			count = s.state.total.counted;
		s.tick();
		expect(s.state.total.counted).toBe(count);
		expect(s.state.clickQueue.length).toBeGreaterThan(depth);
		expect(s.state.lastServed).toBeGreaterThan(0);
		s.setMirror(true);
		s.connect(s.state.board.nodes.find(n => n.kind === 'counter')!.id, s.state.board.nodes.find(n => n.role === 'mirror')!.id);
		s.tick();
		expect(s.state.total.counted).toBeGreaterThan(count);
		const copy = Sandbox.restore(JSON.stringify(s.state))!;
		advanceSeconds(copy, 90);
		advanceSeconds(s, 90);
		expect(copy.state).toEqual(s.state);
	});
	it('keeps an outage attached to the original installation after a cable or router is replaced', () => {
		const s = connectedSandbox(90);
		s.startFault(true);
		const [from, to] = s.event!.link!;
		const previous = s.event!.wireId;
		s.disconnect(from, to);
		expect(s.connect(from, to)).toBe(true);
		expect(s.failedWire).toBeUndefined();
		expect(s.state.board.links.find(([a, b]) => a === from && b === to)?.[2]).not.toBe(previous);
		s.tick();
		expect(s.state.lastServed).toBeGreaterThan(0);
		s.remove('router1');
		const replacement = s.install('router', 250, 185)!;
		expect(replacement.id).not.toBe('router1');
		s.connect(replacement.id, 'lb1');
		expect(s.connect('clients', replacement.id)).toBe(true);
		s.tick();
		expect(s.state.lastServed).toBeGreaterThan(0);
	});
	it('delivers carried work without crediting a new cohort', () => {
		const s = connectedSandbox(99);
		s.setIncidents(false);
		s.state.pipeline.workers = 0;
		s.state.videoSlots = 0;
		advanceSeconds(s, 60);
		expect(s.state.jobs.length).toBeGreaterThan(0);
		expect(s.state.clickQueue.length).toBeGreaterThan(8);
		s.state.pipeline.workers = 1;
		s.state.videoSlots = 1;
		s.tick();
		expect(s.state.since.previews).toBe(1);
		expect(s.state.since.timelyPreviews).toBe(0);
		expect(s.state.since.counted).toBe(8);
		expect(s.state.since.timelyClicks).toBe(0);
	});
	it('migrates a v2 save with an active cut and durable work', () => {
		const s = connectedSandbox(30);
		s.state.pipeline.workers = 0;
		s.state.videoSlots = 0;
		advanceSeconds(s, 12);
		s.startFault(true);
		const v2 = JSON.parse(JSON.stringify(s.state));
		v2.version = 2;
		v2.board.nodes = v2.board.nodes.filter(
			(n: { kind: string }) => n.kind !== 'report' && n.kind !== 'counter',
		);
		const ids = new Set(v2.board.nodes.map((n: { id: string }) => n.id));
		v2.board.links = v2.board.links
			.filter(([a, b]: string[]) => ids.has(a) && ids.has(b))
			.map(([a, b]: string[]) => [a, b]);
		delete v2.incident.wireId;
		delete v2.board.nextDevice;
		delete v2.board.nextLink;
		const copy = Sandbox.restore(JSON.stringify(v2))!;
		expect(copy.state.jobs).toEqual(v2.jobs);
		expect(copy.state.clickQueue).toEqual(v2.clickQueue);
		expect(copy.failedWire?.slice(0, 2)).toEqual(v2.incident.link);
		expect(copy.allocation.ingressSlots).toBe(0);
		copy.state.pipeline.workers = 1;
		copy.tick();
		expect(copy.state.clickQueue.length).toBeLessThan(v2.clickQueue.length);
	});
});

it('carries replies across identical installed cables in both deployments, with and without an edge router', async () => {
	const { emptyNetwork, NetworkSecond } = await import('../sandbox-network');
	const { starter, place, link } = await import('../topology');
	for (const routed of [false, true]) {
		const board = starter('connected');
		if (routed) {
			const client = board.nodes.find(n => n.kind === 'client')!;
			const balance = board.nodes.find(n => n.kind === 'balance')!;
			const router = place(board, 'router', 200, 170)!;
			board.links = board.links.filter(([from]) => from !== client.id);
			link(board, client, router);
			link(board, router, balance);
		}
		const factory = new Factory(copyBoard(board), offers[0]);
		factory.customer('read');
		factory.tick('manual');
		const memory = emptyNetwork();
		const slots = new Map(board.nodes.filter(n => n.kind === 'app').map(n => [n.id, 1]));
		const deployed = new NetworkSecond(board, memory, 0, null, slots);
		deployed.admit(0, 1, 'read', 0);
		deployed.finishSecond();
		const contract = factory.lastCustomer!, worker = memory.lastTrace!;
		expect([contract.ok, worker.ok]).toEqual([true, true]);
		expect(contract.path).toEqual(worker.path);
		expect(contract.dataset).toBe(worker.dataset);
		expect(contract.version).toBe(worker.version);
		const returnTrip = (trace: typeof worker) => trace.replies!.map(hop => ({
			from: hop.from, to: hop.to, elapsed: hop.at - trace.replies![0].at,
		}));
		expect(returnTrip(contract)).toEqual(returnTrip(worker));
		expect(contract.path).toHaveLength(routed ? 4 : 3);
	}
});
