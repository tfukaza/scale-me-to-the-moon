import type { Model } from './experiment';
import { Connections } from '../factory/connections';
import { newRequestLink, RequestLinks } from '../factory/request-links';
import type { Hop, WebEvent } from '../factory/request-path';
import type { Board, Machine } from '../factory/topology';
import type { SlotRow } from '../factory/traffic-playback';
import type { Trace } from '../factory/workload';
import { Engine } from '../game/engine/engine';
import type { Service, ServiceState } from '../game/engine/kernel';
import { steadyService } from '../game/engine/service';
import { Stations } from '../game/engine/stations';
import { ComputeStation, type ComputeFloor } from '../game/stations/compute';
import { Forwarder } from '../game/stations/forwarder';

/** Each exposure is 8 MB; the uplink's bandwidth dial is in MB/s. */
export const exposureMegabytes = 8;
/** Calibrating one exposure keeps one thread busy for a second. */
export const calibrationMs = 1000;
/** Paced clients send four exposures every 250 ms; a sharp burst sends all sixteen at once. */
const pacedGroup = 4, pacedEveryMs = 250, batchSize = 16;
/** The playback pace: slow enough to watch one exposure cross the link. */
const packetTiming = { pace: 1 / 4, speeds: [1, 4, 16] } as const;
/** How often the level samples its meters, and how long the acknowledgement of a finished exposure takes to return. */
const sampleMs = 50, replyMs = 4;
const onTheWay = 'On the way';

interface Receipt {
	id: number;
	arrival: number;
	transmitted?: number;
	completed?: number;
	result: string;
}
interface PathShape {
	/** Uplink speed in MB/s. */
	readonly bandwidth: number;
	/** Send buffer slots, including the exposure being sent. */
	readonly buffer: number;
	/** The most exposures the service holds, waiting or running. */
	readonly depth: number;
	readonly threads: number;
	readonly deadline: number;
}
type PathEvent = WebEvent | { kind: 'offer'; count: number };

/**
 * Exposures travelling from the observatory's uplink to the calibration service, as requests on the engine. The
 * uplink is a cable that sends one exposure at a time behind a send buffer; the service is a compute station
 * that admits up to `depth` requests and calibrates them on its threads in arrival order. Every exposure is
 * recorded in the engine's `Traffic`, so the floor shows it waiting in the buffer, crossing the link, queueing
 * and running.
 */
class ExposurePath {
	readonly receipts: Receipt[] = [];
	/** The most exposures the send buffer and the service held at once, measured as each one arrived. */
	peakBuffer = 0;
	peakServer = 0;
	private readonly engine: Engine<PathEvent, undefined, ServiceState>;
	private readonly service: Service;
	private readonly links: RequestLinks;
	private readonly web: Stations<ComputeFloor, Service>;
	private readonly fiber: Machine;

	constructor(private readonly shape: PathShape, private readonly fiberId: string, private readonly appId: string, installed?: Board) {
		const find = (id: string, label: string) => installed?.nodes.find(node => node.id === id) ?? { id, label, x: 0, y: 0 };
		this.fiber = { ...find(fiberId, 'Uplink'), kind: 'client', level: 1 };
		// One thread finishes one exposure per `calibrationMs`.
		const app: Machine = { ...find(appId, 'Node.js'), kind: 'app', level: 1, baseCapacity: shape.threads * 1000 / calibrationMs };
		// The model is the uplink and the service it feeds, whatever else the floor holds.
		const board: Board = { nodes: [this.fiber, app], links: [[fiberId, appId]], authorPrimary: false, replicaShare: 0 };
		const graph = new Connections(board);
		// The cable's own buffer counts the exposures waiting behind the one being sent.
		const uplink = { ...newRequestLink(), bandwidth: shape.bandwidth, buffer: shape.buffer - 1 };
		this.links = new RequestLinks(board, { [fiberId + '>' + appId]: uplink }, 1000);
		this.engine = new Engine<PathEvent, undefined, ServiceState>({
			open: () => undefined,
			close: index => {
				this.links.finish((index + 1) * sampleMs);
				this.engine.traffic.roll();
			},
			handle: (at, event) => this.handle(at, event),
		}, 7143, { intervalMs: sampleMs });
		this.service = steadyService(this.engine);
		const traffic = this.engine.traffic, forwarder = new Forwarder(), compute = new ComputeStation();
		this.web = new Stations<ComputeFloor, Service>({
			board, graph, links: this.links, traffic,
			route: () => graph,
			cursor: () => 0,
			online: () => true,
			deadline: () => Infinity,
			schedule: (at, event) => {
				// The uplink took the exposure: `at` is when its last byte reaches the service.
				if (event.kind === 'arrival') this.receipts[event.trace.id - 1].transmitted = at;
				this.engine.schedule(at, event);
			},
			process: (trace, node, at, hop) => this.reach(trace, node, at, hop),
			finish: (trace, at, ok) => traffic.end(trace.id, at, !ok),
			sent: cable => traffic.count(cable),
			replied: link => traffic.countReply(link.from + '>' + link.to),
			cables: {
				// The bandwidth is in MB/s: an exposure takes its size of it, the acknowledgement next to nothing.
				size: (_wire, _packet, reply) => reply ? 0 : exposureMegabytes,
				// Sending is the whole crossing: the service has the exposure when its last byte leaves the uplink.
				distance: (_wire, _packet, reply) => reply ? replyMs : 0,
				sendBuffer: () => true,
			},
			threads: () => shape.threads,
			admissionLimit: () => shape.depth,
		}, node => node.id === appId ? compute : forwarder);
	}

	get now() { return this.engine.now; }
	get traffic() { return this.engine.traffic; }
	/** `count` exposures reach the uplink together at `at`. */
	offer(at: number, count: number) { this.engine.schedule(at, { kind: 'offer', count }); }
	advanceTo(until: number) { this.engine.advanceTo(until); }
	/** Exposures in the send buffer now, including the one being sent. */
	buffered(at = this.engine.now) { return this.links.occupancy(this.fiberId, this.appId, at); }
	/** Exposures the service holds now, waiting or running. */
	inSystem(at = this.engine.now) {
		let held = 0;
		for (const end of this.service.machine(this.appId).held ?? []) if (end > at) held++;
		return held;
	}

	private handle(at: number, event: PathEvent) {
		if (event.kind !== 'offer') return this.web.dispatch(at, event);
		for (let i = 0; i < event.count; i++) {
			const receipt: Receipt = { id: this.receipts.length + 1, arrival: at, result: 'Refused at send buffer' };
			this.receipts.push(receipt);
			const trace: Trace = { id: receipt.id, kind: 'read', key: receipt.id, start: at, steps: [], version: 0, expected: 0,
				ms: 0, ok: false };
			this.web.enter(trace, this.fiber, at);
			if (receipt.transmitted !== undefined) receipt.result = onTheWay;
			this.peakBuffer = Math.max(this.peakBuffer, this.buffered(at));
		}
	}

	/** An exposure's last byte reaches the service, which admits it or refuses it. */
	private reach(trace: Trace, node: Machine, at: number, hop: Hop) {
		const receipt = this.receipts[trace.id - 1];
		const granted = this.web.arrive(trace, node, at, hop, this.service);
		this.peakServer = Math.max(this.peakServer, this.inSystem(at));
		if (!granted) {
			receipt.result = 'Refused at server';
			return;
		}
		receipt.completed = granted.end;
		receipt.result = granted.end <= this.shape.deadline ? 'On time' : 'Finished after deadline';
	}
}

/**
 * Sixteen exposures travel from the observatory's uplink to a calibration service: see `ExposurePath`. The dials
 * are the uplink's speed and send buffer and the service's queue slots and worker threads.
 */
export const burst: Model = (s, board) => {
	const bandwidth = Number(s.bandwidth ?? 128), buffer = Number(s.buffer ?? 16);
	const depth = Number(s.depth ?? 16), threads = Number(s.threads ?? 16);
	const fiberId = s.fiberId ?? 'fiber', appId = s.appId ?? 'app';
	const paced = s.arrivals === 'Paced';
	const deadline = Number(s.deadline ?? 2000);
	const costs = [
		['Uplink speed', bandwidth + ' MB/s', bandwidth / 32],
		['Send buffer', buffer + ' slots', buffer / 4],
		['Queue slots', depth + ' slots', depth / 4],
		['Worker threads', threads + ' threads', threads / 2],
	] as const;
	const lease = costs.reduce((sum, [, , credits]) => sum + credits, 0);
	const shape: PathShape = { bandwidth, buffer, depth, threads, deadline };
	const path = new ExposurePath(shape, fiberId, appId, board);
	const receipts = path.receipts, traffic = path.traffic;
	if (paced) for (let group = 0; group < batchSize / pacedGroup; group++) path.offer(group * pacedEveryMs, pacedGroup);
	else path.offer(0, batchSize);
	let time = 0;

	function step(at: number) {
		path.advanceTo(at + sampleMs);
		time = path.now;
	}
	const done = (r: Receipt) => r.completed !== undefined && r.completed <= time;
	const metrics = () => {
		const finished = receipts.filter(done);
		const timely = finished.filter(r => r.completed! <= deadline).length;
		const shown = receipts.filter(r => r.arrival < time);
		const sendRejected = shown.filter(r => r.transmitted === undefined).length;
		const appRejected = shown.filter(r => r.result === 'Refused at server').length;
		const drain = finished.reduce((last, r) => Math.max(last, r.completed!), 0);
		return { finished, timely, sendRejected, appRejected, drain, offered: shown.length,
			transmitted: shown.filter(r => r.transmitted !== undefined && r.transmitted <= time).length };
	};
	const slots = new Map<string, readonly SlotRow[]>([
		// The uplink sends one exposure at a time; Node.js runs one per worker thread.
		[fiberId, [{ label: 'Send buffer', capacity: buffer, serviceSlots: 1 }]],
		[appId, [{ label: 'Queue slots', capacity: depth, serviceSlots: threads }]],
	]);
	const nodes: Machine[] = board?.nodes ?? [];

	return { roles: ['Observatory camera'], timing: packetTiming,
		practice: (_, count) => {
			// A quick try on a fresh copy of the same installation: `count` exposures at once.
			const trial = new ExposurePath(shape, fiberId, appId, board);
			trial.offer(0, count);
			// Every exposure the buffer took has reached the service by then, and the service decides on arrival.
			trial.advanceTo(Math.min(count, buffer) * exposureMegabytes * 1000 / bandwidth + 1);
			const calibrated = trial.receipts.filter(r => r.completed !== undefined && r.completed <= deadline).length;
			const refused = trial.receipts.filter(r => r.completed === undefined).length;
			return [calibrated + '/' + count + ' exposures calibrated within ' + deadline / 1000 + ' s · ' + refused + ' refused'];
		},
		step, apply() {},
		metrics: () => {
			const m = metrics();
			return {
				'Packets admitted': m.offered - m.sendRejected, 'Requests completed': m.timely, 'Packets transmitted': m.transmitted,
				'Rejected at adapter': m.sendRejected, 'Rejected at server': m.appRejected, 'Finished after deadline': m.finished.length - m.timely,
				// Measured just after each arrival, so the exposure that arrived is counted.
				'Peak adapter backlog': path.peakBuffer,
				'Peak server backlog': path.peakServer,
				'Last completion (s)': m.drain / 1000, 'Lease credits': lease,
				'Deadline headroom (ms)': m.finished.length === batchSize ? Math.round(deadline - m.drain) : 0,
			};
		},
		evidence: () => {
			const miss = receipts.find(receipt => receipt.result !== 'On time' && receipt.result !== onTheWay);
			const over = Number(s.creditLimit ?? Infinity) < lease;
			const trace = { title: 'Packet path', columns: ['Request', 'Offered', 'Reached server', 'Reply', 'Outcome'],
				rows: receipts.map(r => ['Request ' + r.id, r.arrival + ' ms', r.transmitted === undefined ? '—' : Math.round(r.transmitted) + ' ms',
					r.completed === undefined ? '—' : Math.round(r.completed) + ' ms', r.result]),
				issue: miss && 'Request ' + miss.id + ' · ' + miss.result };
			const invoice = { title: 'Resource lease', columns: ['Resource', 'Installed', 'Credits'],
				rows: [...costs.map(([name, units, credits]) => [name, units, String(credits)]), ['Total', 'Active installation', String(lease)]],
				issue: over ? 'All leased resources cost ' + lease + ' credits against the ' + s.creditLimit + '-credit budget.' : undefined };
			return over && !miss ? [invoice, trace] : [trace, invoice];
		},
		visuals: () => {
			const m = metrics();
			return [
				{ label: 'Send buffer', detail: path.buffered() + '/' + buffer + ' waiting · ' + m.sendRejected + ' refused',
					status: m.sendRejected ? 'missed' : 'waiting' },
				{ label: 'Uplink', detail: m.transmitted + '/' + m.offered + ' sent at ' + bandwidth + ' MB/s', transfers: m.transmitted },
				{ label: 'Node.js', detail: path.inSystem() + '/' + depth + ' admitted · ' + threads + ' worker threads · ' + m.appRejected + ' refused',
					status: m.appRejected ? 'missed' : 'waiting' },
				{ label: 'Operator', detail: m.timely + '/' + batchSize + ' calibrated within ' + deadline / 1000 + ' s · ' + (m.finished.length - m.timely) + ' late' },
			];
		},
		floor: () => ({
			board: board ?? { nodes, links: [], authorPrimary: false, replicaShare: 0 },
			flow: traffic.flow, replyFlow: traffic.replyFlow, traffic,
			queue: (node: Machine) => node.id === fiberId ? path.buffered() : node.id === appId ? path.inSystem() : 0,
			condition: () => '',
			slots: (id: string) => slots.get(id),
		}),
	};
};
