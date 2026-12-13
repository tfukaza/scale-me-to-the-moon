import { describe, expect, it } from 'vitest';
import { Connections } from '../../../factory/connections';
import { RequestLinks } from '../../../factory/request-links';
import type { WebEvent } from '../../../factory/request-path';
import type { Board, Machine } from '../../../factory/topology';
import type { Trace } from '../../../factory/workload';
import { Engine } from '../../engine/engine';
import type { Service, ServiceState } from '../../engine/kernel';
import { steadyService } from '../../engine/service';
import { Stations } from '../../engine/stations';
import { ComputeStation, type ComputeFloor } from '../compute';
import { Forwarder } from '../forwarder';

type Event = WebEvent | { kind: 'send'; trace: Trace };

/** A source wired to one service that works for `workMs` on each request, on the engine. */
function makeService(threads: number, limit: number, workMs = 1000) {
	const source: Machine = { id: 'source', kind: 'client', label: 'Source', x: 0, y: 0, level: 1 };
	const app: Machine = { id: 'app', kind: 'app', label: 'Service', x: 100, y: 0, level: 1, baseCapacity: threads * 1000 / workMs };
	const board: Board = { nodes: [source, app], links: [['source', 'app']], authorPrimary: false, replicaShare: 0 };
	const graph = new Connections(board), links = new RequestLinks(board, {}, 1000);
	const finished: Trace[] = [];
	const engine: Engine<Event, undefined, ServiceState> = new Engine<Event, undefined, ServiceState>({
		open: () => undefined,
		close: index => links.finish((index + 1) * 50),
		handle: (at, event) => event.kind === 'send' ? web.enter(event.trace, source, at) : web.dispatch(at, event),
	}, 1, { intervalMs: 50 });
	const service: Service = steadyService(engine);
	const compute = new ComputeStation(), forwarder = new Forwarder();
	const web: Stations<ComputeFloor, Service> = new Stations<ComputeFloor, Service>({
		board, graph, links, traffic: engine.traffic,
		route: () => graph,
		cursor: () => 0,
		online: () => true,
		deadline: () => Infinity,
		schedule: (at, event) => engine.schedule(at, event),
		process: (trace, node, at, hop) => { web.arrive(trace, node, at, hop, service); },
		finish: (trace, at, ok) => {
			trace.ok = ok;
			trace.ms = at - trace.start;
			finished.push(trace);
		},
		// Requests cross the cable side by side, so the tests read the service alone.
		cables: { size: () => 0 },
		threads: () => threads,
		admissionLimit: () => limit,
	}, node => node.id === 'app' ? compute : forwarder);
	let nextId = 1;
	return {
		engine, finished, held: () => service.machine('app').held ?? [],
		send(at: number, count = 1) {
			for (let i = 0; i < count; i++) {
				const id = nextId++;
				engine.schedule(at, { kind: 'send', trace: { id, kind: 'read', key: id, start: at, steps: [], version: 0, expected: 0, ms: 0, ok: false } });
			}
		},
		/** Each request's time at the service, in arrival order: [id, arrive, start, end, turned away]. */
		work: () => engine.traffic.stays.filter(stay => stay.node === 'app').map(s => [s.id, s.arrive, s.start, s.end, s.rejected]),
	};
}

describe('ComputeStation', () => {
	it('runs one request per thread and the rest in arrival order', () => {
		const service = makeService(2, 16);
		service.send(0, 5);
		service.engine.advanceTo(5000);
		// Every request reaches the service 4 ms after it is sent.
		expect(service.work()).toEqual([
			[1, 4, 4, 1004, false], [2, 4, 4, 1004, false], [3, 4, 1004, 2004, false], [4, 4, 1004, 2004, false], [5, 4, 2004, 3004, false],
		]);
		expect(service.finished.map(trace => [trace.id, trace.ok, trace.ms])).toEqual([[1, true, 1006], [2, true, 1006], [3, true, 2006], [4, true, 2006], [5, true, 3006]]);
	});

	it('turns away arrivals past the number it holds, waiting or running', () => {
		const service = makeService(2, 3);
		service.send(0, 5);
		service.engine.advanceTo(500);
		expect(service.work()).toEqual([[1, 4, 4, 1004, false], [2, 4, 4, 1004, false], [3, 4, 1004, 2004, false], [4, 4, 4, 4, true], [5, 4, 4, 4, true]]);
		expect(service.finished.map(trace => [trace.id, trace.ok, trace.failure])).toEqual([[4, false, 'Service queue is full.'], [5, false, 'Service queue is full.']]);
	});

	it('has room again once a request it held has finished', () => {
		const service = makeService(1, 1);
		service.send(0);
		// Still running at 996 ms, so this one is turned away; the next arrives as the first finishes.
		service.send(996);
		service.send(1000);
		service.engine.advanceTo(5000);
		expect(service.work()).toEqual([[1, 4, 4, 1004, false], [2, 1000, 1000, 1000, true], [3, 1004, 1004, 2004, false]]);
	});

	it('keeps no more finish times than its admission limit', () => {
		const service = makeService(2, 4, 100);
		let most = 0;
		for (let at = 0; at < 20_000; at += 25) service.send(at);
		for (let until = 50; until <= 21_000; until += 50) {
			service.engine.advanceTo(until);
			most = Math.max(most, service.held().length);
		}
		expect(most).toBe(4);
		// Two threads finish twenty requests a second, half of what arrives; two more wait in the queue at the end.
		expect(service.finished.filter(trace => trace.ok)).toHaveLength(402);
		expect(service.finished.filter(trace => !trace.ok)).toHaveLength(398);
	});

	it('gives the same result however finely the clock is advanced', () => {
		const run = (stepMs: number) => {
			const service = makeService(2, 3);
			for (let at = 0; at < 3000; at += 333) service.send(at, 2);
			for (let until = stepMs; until < 8000 + stepMs; until += stepMs) service.engine.advanceTo(until);
			return JSON.stringify([service.work(), service.finished.map(trace => [trace.id, trace.ok, trace.ms])]);
		};
		expect(run(7)).toBe(run(50));
		expect(run(333.25)).toBe(run(50));
		expect(run(8000)).toBe(run(50));
	});
});
