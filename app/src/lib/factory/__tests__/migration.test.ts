import { describe, it, expect } from 'vitest';
import { Sandbox } from '../sandbox';
import { advanceSeconds } from '../clock';
import { Factory } from '../engine';
import { copyBoard, offers } from '../topology';

describe('shared routing and customer promises', () => {
	it('serves the same public graph in contract and sandbox, including author rereads', () => {
		const s = new Sandbox(19);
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
		const s = new Sandbox(90);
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
		s.tick();
		expect(s.state.total.counted).toBeGreaterThan(count);
		const copy = Sandbox.restore(JSON.stringify(s.state))!;
		advanceSeconds(copy, 90);
		advanceSeconds(s, 90);
		expect(copy.state).toEqual(s.state);
	});
	it('keeps an outage attached to the original installation after a cable or router is replaced', () => {
		const s = new Sandbox(90);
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
		s.tick();
		expect(s.state.lastServed).toBeGreaterThan(0);
	});
	it('delivers carried work without crediting a new cohort', () => {
		const s = new Sandbox(99);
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
		const s = new Sandbox(30);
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
