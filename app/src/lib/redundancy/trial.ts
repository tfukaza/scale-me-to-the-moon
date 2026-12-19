import { reserveService, type Processor } from '../factory/machine-service';
import { RequestLinks, type RequestLink } from '../factory/request-links';
import { RequestPath, type WebEvent, type Hop } from '../factory/request-path';
import type { Trace } from '../factory/workload';
import { Engine } from '../game/engine/engine';
import { Connections, forwardingTarget } from '../factory/connections';
import { PublicIngress } from '../factory/public-ingress';
import { hourly, machines, serviceCapacity, type Machine } from '../factory/topology';
import { targetFault, type FaultReading, type TargetFault } from './fault';
import { Publication, type CopyShipment, type WriteConfirmation } from '../factory/publication';
import type { Design, Drill } from './scenarios';

export const tripAt = 6,
	recoverAt = 18,
	finishAt = 24;
export const qualificationVersion = (drill: Drill) => drill.budget === undefined ? 5 : 6;
export const drillGradingVersion = (drill?: Drill) => drill?.budget === undefined ? 3 : 4;
const linkId = (a: string, b: string) => a + '>' + b;
const siteOf = (d: Design, id: string) => d.sites[id] ?? 'Site A';
export function faultTargets(d: Design, drill: Drill, practice = false) {
	const graph = new Connections(d.board);
	const serving = new Set<string>();
	const wires = new Set<string>();
	const visiting = new Set<string>();
	const visit = (n: Machine): boolean => {
		if (serving.has(n.id)) return true;
		if (visiting.has(n.id)) return false;
		visiting.add(n.id);
		let used = n.kind === 'primary' || n.kind === 'replica';
		for (const dest of graph.from(n.id))
			if (visit(dest)) {
				used = true;
				wires.add(linkId(n.id, dest.id));
			}
		visiting.delete(n.id);
		if (used) serving.add(n.id);
		return used;
	};
	for (const n of d.board.nodes) if (n.kind === 'client') visit(n);
	const targets: TargetFault[] = [];
	const add = (id: string, label: string) => targets.push(targetFault(id, label, tripAt, recoverAt - tripAt));
	for (const n of d.board.nodes) {
		const category =
			n.kind === 'app'
				? 'app'
				: n.kind === 'primary'
					? 'writer'
					: n.kind === 'replica' ? 'replica'
					: ['balance', 'router', 'client'].includes(n.kind)
						? 'ingress'
						: undefined;
		if (practice || (serving.has(n.id) && category && drill.faults.includes(category))) add(n.id, n.label);
	}
	for (const [a, b] of d.board.links) {
		const source = graph.machine(a);
		const destination = graph.machine(b);
		if (!source || !destination) continue;
		const replication = drill.replicationLinks && serving.has(a) && source.kind === 'primary' &&
			destination.kind === 'replica' && graph.from(a).includes(destination);
		if (
			practice || replication ||
			(drill.storageLinks && wires.has(linkId(a, b)) && source.kind === 'app' &&
				(destination.kind === 'primary' || destination.kind === 'replica')) ||
			(drill.faults.includes('ingress') &&
				wires.has(linkId(a, b)) &&
				['client', 'router', 'balance'].includes(source.kind))
		)
			add(linkId(a, b), source.label + ' → ' + destination.label);
	}
	if (drill.sites)
		for (const site of new Set(
			d.board.nodes.filter((n) => practice || serving.has(n.id)).map((n) => siteOf(d, n.id)),
		))
			add(site, site);
	return targets;
}

export function capacityAfterAppLoss({ board }: Pick<Design, 'board'>) {
	const graph = new Connections(board);
	const apps = new Set<Machine>();
	const visited = new Set<string>();
	function visit(node: Machine) {
		if (visited.has(node.id)) return;
		visited.add(node.id);
		if (node.kind === 'app') {
			if (graph.from(node.id).some(storage => (storage.kind === 'primary' || storage.kind === 'replica') &&
				!graph.repliesBlocked(node.id, storage.id))) apps.add(node);
			return;
		}
		for (const next of graph.next(node.id)) if (!graph.repliesBlocked(node.id, next.id)) visit(next);
	}
	for (const node of board.nodes) if (node.kind === 'client') visit(node);
	const levels = Array.from(apps, app => app.level);
	return (levels.reduce((sum, level) => sum + level, 0) - Math.max(0, ...levels)) * machines.app.capacity;
}

type TrialEvent = WebEvent
	| { kind: 'offer'; write: boolean }
	| { kind: 'ingress'; trace: Trace; to: string }
	| { kind: 'copy'; copy: CopyShipment }
	| { kind: 'confirm'; trace: Trace; confirmation: WriteConfirmation };

export interface Sample {
	path: string[];
	reply: string[];
	detail: string;
	ms: number;
	second: number;
	ok: boolean;
	write: boolean;
}
export interface DrillResult extends FaultReading {
	passed: boolean;
	rate: number;
	total: number;
	timely: number;
	allRate: number;
	lost: number;
	writes: number;
	longestWriteGap: number;
	worstQueue: number;
	lateReads: number;
	rejectedReads: number;
	failedReads: number;
	firstIssue: string;
	success?: Sample;
	failure?: Sample;
}

export class RedundancyTrial {
	/** The clock and event queue. Each simulated second is one of its intervals. */
	private readonly engine: Engine<TrialEvent, undefined, Processor>;
	/** Every request and reply as it crosses cables and waits at machines. */
	get traffic() { return this.engine.traffic; }
	get flow() { return this.traffic.flow; }
	get replyFlow() { return this.traffic.replyFlow; }
	readonly events: string[] = [];
	readonly journal: import('../measure/run').RunEvent[] = [];
	private readonly graph: Connections;
	private readonly wires: Record<string, RequestLink> = {};
	private path!: RequestPath;
	/** The cables of the second under way, which replication crosses like any other message. */
	private links!: RequestLinks;
	private readonly ingress = new PublicIngress(2);
	private readonly fibers: Machine[];
	private readonly storage: Publication;
	private readonly ready = new Map<string, number>();
	private readonly queueRejected = new Map<string, number>();
	private readonly probes = new Map<string, { from: string; to: string; known: boolean; count: number }>();
	private readonly cursors = new Map<string, number>();
	private readonly faultMembers = new Set<string>();
	private lastWrite: number;
	private onTimeReads = 0;
	private allReads = 0;
	private lastIssue = '';

	private result: DrillResult;
	constructor(
		readonly design: Design,
		readonly drill: Drill,
		readonly fault: TargetFault,
		readonly seed = 7143,
		private readonly practiceTraffic?: { role: string; count: 1 | 5; replies: string[] },
	) {
		this.lastWrite = fault.start - 1;
		this.engine = new Engine<TrialEvent, undefined, Processor>({
			open: sec => { this.second(sec); return undefined; },
			close: sec => {
				this.traffic.roll();
				this.observeBoundary(sec + 1);
			},
			handle: (at, event) => this.dispatch(event, at),
		}, seed, { durationMs: finishAt * 1000, linkLoss: drill.linkLoss });
		this.graph = new Connections(design.board);
		this.fibers = design.board.nodes.filter((n) => n.kind === 'client');
		const writer = design.board.nodes.find((n) => n.kind === 'primary')!;
		this.storage = new Publication(writer, this.graph.from(writer.id).filter((n) => n.kind === 'replica'), design, {
			down: (id, at) => this.down(id, at),
			cable: (a, b, at) => this.cable(a, b, at),
			sent: copy => this.shipCopy(copy),
		});
		for (const n of design.board.nodes) {
			if (n.id === fault.target || siteOf(design, n.id) === fault.target) this.faultMembers.add(n.id);
			for (const dest of this.graph.from(n.id))
				if (n.kind === 'balance' && n.healthChecks !== false && dest.kind === 'app') {
					this.probes.set(linkId(n.id, dest.id), { from: n.id, to: dest.id, known: true, count: 0 });
				}
		}
		this.result = {
			...fault,
			arrivals: 0,
			replies: 0,
			passed: false,
			rate: 0,
			allRate: 0,
			total: 0,
			timely: 0,
			lost: 0,
			writes: 0,
			longestWriteGap: 0,
			worstQueue: 0,
			lateReads: 0,
			rejectedReads: 0,
			failedReads: 0,
			firstIssue: '',
		};
	}
	get time() {
		return this.engine.interval;
	}
	get done() {
		return this.engine.done;
	}
	/** Simulates the rest of the current second. */
	step() {
		if (this.done) return;
		this.advanceTo((this.time + 1) * 1000);
	}
	/**
	 * Simulates up to `until` ms, possibly stopping inside a second. A second that ends exactly there is closed
	 * and the next has not begun.
	 */
	advanceTo(until: number) {
		this.engine.advanceTo(until);
	}
	finish() {
		while (!this.done) this.step();
		return this.snapshot();
	}
	private log(sec: number, msg: string, kind: import('../measure/run').EventKind = 'device', target?: string) {
		this.journal.push({ at: sec, label: msg, kind, target, critical: kind === 'device' || kind === 'impact' || kind === 'detection' });
		this.events.push(sec + ' s · ' + msg);
	}
	private down(id: string, at: number) {
		return at >= this.fault.start * 1000 && at < this.fault.end * 1000 && this.faultMembers.has(id);
	}
	private cable(a: string, b: string, at: number) {
		return (
			!this.down(a, at) &&
			!this.down(b, at) &&
			!(at >= this.fault.start * 1000 && at < this.fault.end * 1000 && this.fault.target === linkId(a, b))
		);
	}
	condition(id: string) {
		if (this.down(id, this.engine.now)) return 'Offline';
		if (this.storage.promoted && id === this.storage.original) return 'Fenced';
		for (const p of this.probes.values())
			if (p.to === id && !p.known) return 'Out of rotation at ' + this.graph.machine(p.from)!.label;
		return '';
	}
	queue(n: Machine) {
		return this.ready.get(n.id) ?? 0;
	}
	queueFeedback(n: Machine) {
		if (n.kind !== 'app') return undefined;
		const serviceTime = 1000 / (machines.app.capacity * n.level);
		const remaining = Math.max(0, (this.engine.states.get(n.id)?.free ?? 0) - this.engine.now);
		return { waiting: Math.max(0, Math.ceil(remaining / serviceTime) - 1), rejected: this.queueRejected.get(n.id) ?? 0 };
	}
	lineDown(installation: string) {
		const wire = this.design.board.links.find((l) => l[2] === installation);
		return !!wire && !this.cable(wire[0], wire[1], this.engine.now);
	}
	private probe(sec: number) {
		const d = this.design;
		if (d.probe && sec % d.probe) return;
		for (const p of this.probes.values()) {
			if (this.down(p.from, sec * 1000)) continue;
			const up = this.cable(p.from, p.to, sec * 1000) && !this.graph.repliesBlocked(p.from, p.to);
			p.count = up === p.known ? 0 : p.count + 1;
			if (p.count >= (up ? d.successes : d.misses)) {
				p.known = up;
				p.count = 0;
				this.log(
					sec,
					this.graph.machine(p.to)!.label + (up ? ' rejoined rotation.' : ' removed from rotation.'), up ? 'recovery' : 'detection', p.to,
				);
			}
		}
	}
	private entryPath(n: Machine, at: number): boolean {
		if (this.down(n.id, at)) return false;
		if (n.kind === 'app') return true;
		return this.graph.from(n.id).some((dest) => {
			if (dest.kind === 'app')
				return !(
					at >= this.fault.start * 1000 &&
					at < this.fault.end * 1000 &&
					this.fault.target === linkId(n.id, dest.id)
				);
			return this.cable(n.id, dest.id, at) && this.entryPath(dest, at);
		});
	}
	private hasWriterPath(id: string, at: number) {
		const visit = (node: Machine): boolean => {
			if (node.kind === 'app')
				return this.graph.from(node.id).some(dest => dest.id === id &&
					this.cable(node.id, id, at) && !this.graph.repliesBlocked(node.id, id));
			return this.graph.next(node.id).some(dest => this.cable(node.id, dest.id, at) &&
				!this.graph.repliesBlocked(node.id, dest.id) &&
				(this.probes.get(linkId(node.id, dest.id))?.known ?? true) && visit(dest));
		};
		return this.fibers.some(fiber => !this.down(fiber.id, at) && visit(fiber));
	}
	private observeBoundary(sec: number) {
		if (sec === this.fault.start || sec === this.fault.end)
			this.log(sec, this.fault.label + (sec === this.fault.start ? ' failed.' : ' restored.'), sec === this.fault.start ? 'device' : 'recovery', this.fault.target);
		this.probe(sec);
	}
	private second(sec: number) {
		this.ready.clear();
		const links = new RequestLinks(this.design.board, this.wires, (sec + 1) * 1000);
		this.path = new RequestPath({
			graph: this.graph, links,
			online: (id, at) => !this.down(id, at), cableOnline: (wire, at) => this.cable(wire.from, wire.to, at),
			deadline: () => Infinity, schedule: (at, event) => this.engine.schedule(at, event),
			process: (trace, node, at, hop) => this.forward(trace, node, at, hop),
			finish: (trace, at, ok) => {
				if (ok && trace.kind === 'edit') this.storage.acknowledge(trace.version);
				this.end(trace, at, trace.failure);
			},
			traffic: this.traffic,
			linkLoss: this.engine.linkLoss,
			sent: key => this.traffic.count(key),
			replied: wire => this.traffic.countReply(linkId(wire.from, wire.to)),
		}, { processed: (trace, node, at) => this.process(trace, node, at) });
		this.links = links;
		const storageEvent = this.storage.tick(sec * 1000, sec > this.fault.start, id => this.hasWriterPath(id, sec * 1000));
		if (storageEvent) this.log(sec, storageEvent);
		this.ingress.begin(this.design.board, (n) => this.entryPath(n, sec * 1000), sec);
		if (sec === this.fault.start)
			for (const n of this.fibers)
				if (this.down(n.id, sec * 1000)) this.ingress.cut(n.id, sec, this.fault.end - sec);
		if (this.practiceTraffic) {
			if (!sec) for (let i = 0; i < this.practiceTraffic.count; i++) this.engine.schedule(0, { kind: 'offer', write: this.practiceTraffic.role === 'Author' });
		} else if (sec < finishAt - 1) {
			for (let i = 0; i < this.drill.demand; i++) {
				const at = sec * 1000 + ((i + this.engine.random() * 0.5) * 1000) / this.drill.demand;
				this.engine.schedule(at, { kind: 'offer', write: false });
			}
			const traffic = this.drill.writeTraffic;
			if (traffic && (traffic.seconds === 'all' || traffic.seconds.includes(sec)))
				this.engine.schedule(sec * 1000 + traffic.offsetMs, { kind: 'offer', write: true });
		}
	}
	private offer(at: number, write: boolean) {
		if (at >= this.fault.start * 1000 && at < this.fault.end * 1000) this.result.arrivals++;
		if (!write) {
			this.allReads++;
			if (at >= this.fault.start * 1000 && at < this.fault.end * 1000) this.result.total++;
		}
		const r: Trace = { id: this.engine.allocateId(), kind: write ? 'edit' : 'read', key: 0, start: at, steps: [],
			expected: this.storage.acknowledged, path: [], version: 0, ms: 0, ok: false };
		const entry = this.ingress.admit(at);
		if (!entry) {
			if (this.ingress.lastRejectedLine) r.steps.push({ name: this.ingress.lastRejectedLine, node: this.ingress.lastRejectedLine, wait: 0 });
			const issue =
				this.ingress.lastRejection === 'dns'
					? 'DNS has no reachable public entry.'
					: this.ingress.lastRejection === 'queue'
						? 'Public fiber queue full.'
						: 'Cached address still points to the unavailable ingress path.';
			this.end(r, at, issue + ' Failed dependency · ' + this.fault.label + '.', this.ingress.lastRejection === 'queue');
			return;
		}
		this.engine.schedule(entry.arrival, { kind: 'ingress', trace: r, to: entry.id });
	}
	private forward(r: Trace, n: Machine, at: number, hop: Hop) {
		const step = { name: n.label, node: n.id, wait: 0 };
		r.steps.push(step);
		if (this.down(n.id, at)) {
			this.end(r, at, n.label + ' offline.');
			return;
		}
		let processor = this.engine.states.get(n.id);
		if (!processor) this.engine.states.set(n.id, processor = { free: 0 });
		const wait = Math.max(0, processor.free - at);
		const queued = Math.ceil(wait * serviceCapacity(n) / 1000);
		step.wait = wait;
		this.ready.set(n.id, Math.max(this.ready.get(n.id) ?? 0, queued));
		this.result.worstQueue = Math.max(this.result.worstQueue, queued);
		const slot = reserveService(processor, at, serviceCapacity(n), at + 240);
		if (typeof slot === 'string') {
			this.traffic.stay(r, n.id, at, at, at, { rejected: true });
			this.queueRejected.set(n.id, (this.queueRejected.get(n.id) ?? 0) + 1);
			this.end(r, at, n.label + ' queue full.', true);
			return;
		}
		const end = slot.end;
		this.traffic.stay(r, n.id, at, slot.start, end);
		this.engine.schedule(end, { kind: 'processed', trace: r, hop });
	}
	private process(r: Trace, n: Machine, end: number) {
		if (this.down(n.id, end)) {
			this.end(r, end, n.label + ' lost power during service.');
			return;
		}
		if (n.kind === 'primary' || n.kind === 'replica') {
			this.store(r, n, end);
			return;
		}
		const wired = this.graph.from(n.id);
		let next: Machine | undefined;
		if (n.kind === 'app') {
			next = wired.find((dest) => dest.id === this.storage.writer && this.cable(n.id, dest.id, end));
			if (!next && r.kind === 'read')
				next = wired.find(
					(dest) =>
						this.storage.read(dest.id) !== undefined &&
						dest.kind === 'replica' &&
						this.cable(n.id, dest.id, end),
				);
		} else {
			const pool = wired.filter((dest) =>
				dest.kind === 'app'
					? this.probes.get(linkId(n.id, dest.id))?.known ?? true
					: this.cable(n.id, dest.id, end) && this.entryPath(dest, end),
			);
			const cursor = this.cursors.get(n.id) ?? 0;
			next = forwardingTarget(pool, cursor);
			this.cursors.set(n.id, cursor + 1);
		}
		if (!next) {
			this.end(
				r,
				end,
				n.label + (n.kind === 'app' ? ' has no wired available database.' : ' has no eligible backend.'),
			);
			return;
		}
		this.path.hop(r, n, next, end, { role: 'web', reason: 'Forward request' });
	}
	private dispatch(event: TrialEvent, at: number) {
		switch (event.kind) {
			case 'offer': return this.offer(at, event.write);
			case 'ingress': return this.forward(event.trace, this.graph.machine(event.to)!, at,
				{ node: event.to, role: 'web', reason: 'Public fiber' });
			case 'copy':
				this.storage.arrive(event.copy, at);
				return;
			case 'confirm':
				if (!this.storage.confirm(event.confirmation, at))
					return this.end(event.trace, at, 'Replica acknowledgement unavailable.');
				return this.path.reply(event.trace, at);
			default: return this.path.dispatch(at, event);
		}
	}
	/**
	 * The writer's changes leave for a copy along the replication cable, which always runs from the first writer:
	 * a promoted copy sends back along it. The copy shows them once it has applied them.
	 */
	private shipCopy(copy: CopyShipment) {
		const back = copy.reader === this.storage.original;
		const from = back ? copy.reader : copy.writer, to = back ? copy.writer : copy.reader;
		const crossed = this.links.send(from, to, copy.sent, copy.due, back);
		if (crossed === null) return false;
		const packet = this.traffic.background();
		this.traffic.leg(packet, from, to, copy.sent, crossed, back);
		this.traffic.stay(packet, copy.reader, crossed, crossed, copy.due);
		this.traffic.end(packet.id, copy.due, false);
		this.engine.schedule(copy.due, { kind: 'copy', copy });
		return true;
	}
	private store(r: Trace, n: Machine, at: number) {
		if (r.kind === 'edit') {
			const result = this.storage.write(n.id, at);
			if (result.error) return this.end(r, at, result.error);
			r.version = result.version;
			if (result.confirmation) {
				this.engine.schedule(at + 12, { kind: 'confirm', trace: r, confirmation: result.confirmation });
				return;
			}
		} else r.version = this.storage.read(n.id) ?? 0;
		this.path.reply(r, at);
	}
	private end(r: Trace, at: number, error = '', queueFull = false) {
		const ms = Math.ceil(at - r.start);
		this.traffic.end(r.id, at, !!error);
		let slowest: Trace['steps'][number] | undefined;
		if (ms > 200) for (const step of r.steps) if (step.wait > (slowest?.wait ?? 0)) slowest = step;
		const detail =
			error ||
			(ms > 200
				? 'Reply late after queueing at ' + (slowest?.name ?? 'the service') + '.'
				: r.version < r.expected
					? 'Stale version returned.'
					: (r.kind === 'edit')
						? 'Edit ' + r.version + ' acknowledged.'
						: 'Published version ' + r.version + ' returned.');
		const ok = !error && ms <= 200 && r.version >= r.expected;
		this.practiceTraffic?.replies.push(detail + ' · ' + ms + ' ms');
		const outage = r.start >= this.fault.start * 1000 && r.start < this.fault.end * 1000;
		if (outage && !error && at < this.fault.end * 1000) this.result.replies++;
		if (r.kind === 'read' && ok) this.onTimeReads++;
		if (!outage) return;
		const second = Math.floor(r.start / 1000);
		const slot = ok ? 'success' : 'failure';
		this.result[slot] ??= {
			path: r.steps.map(step => step.node!),
			reply: error ? [] : r.steps.map(step => step.node!).reverse(),
			detail,
			ms,
			second,
			ok,
			write: (r.kind === 'edit'),
		};
		if (!ok && !this.lastIssue) {
			this.lastIssue = detail;
			this.log(at / 1000, (r.kind === 'edit' ? 'Author' : 'Reader') + ' · ' + detail, 'impact');
		}
		if (r.kind === 'read' && error) {
			if (queueFull) this.result.rejectedReads++;
			else this.result.failedReads++;
		}
		if (r.kind === 'read' && !error && ms > 200) this.result.lateReads++;
		if (r.kind === 'edit') {
			if (ok) {
				this.result.writes++;
				this.result.longestWriteGap = Math.max(this.result.longestWriteGap, second - this.lastWrite - 1);
				this.lastWrite = second;
			}
		} else if (ok) this.result.timely++;
	}
	snapshot(): DrillResult {
		const r = this.result;
		const lost = this.storage.lostEdits;
		const rate = r.total ? (100 * r.timely) / r.total : 0;
		const gap = r.arrivals > r.total
			? Math.max(r.longestWriteGap, Math.min(this.time, this.fault.end) - this.lastWrite - 1)
			: 0;
		const allRate = this.allReads ? (100 * this.onTimeReads) / this.allReads : 0;
		const passed =
			this.done &&
			rate >= 90 &&
			allRate >= 90 &&
			(!this.drill.writes || (r.writes > 0 && gap <= 2 && lost === 0));
		const firstIssue = lost
			? 'The promoted copy is missing an acknowledged edit.'
			: this.lastIssue || (gap > 2 && this.drill.writes ? 'Writes did not resume within two seconds.' : '');
		return { ...r, lost, rate, allRate, passed, longestWriteGap: gap, firstIssue };
	}
}
export function qualificationFaults(design: Design, drill: Drill) {
	const targets = faultTargets(design, drill);
	const faults: ReturnType<typeof targetFault>[] = [];
	const phases = drill.probes ? Math.max(1, Math.min(design.probe, finishAt - recoverAt - 1)) : 1;
	for (const fault of targets) {
		for (let phase = 0; phase < phases; phase++) {
			const shifted = targetFault(fault.target, fault.label, fault.start + phase, fault.end - fault.start);
			faults.push(shifted);
		}
	}
	return faults;
}
export function qualify(design: Design, drill: Drill) {
	return gradeCases(design, drill, qualificationFaults(design, drill).map(fault => new RedundancyTrial(design, drill, fault).finish()));
}
export function gradeCases(design: Design, drill: Drill, results: DrillResult[]) {
	results.sort(
		(a, b) =>
			Number(a.passed) - Number(b.passed) ||
			b.lost - a.lost ||
			a.rate - b.rate ||
			b.longestWriteGap - a.longestWriteGap,
	);
	const lease = hourly(design.board);
	const withinBudget = drill.budget === undefined || lease <= drill.budget;
	return { version: qualificationVersion(drill), results, lease, withinBudget,
		passed: withinBudget && !!results.length && results.every((r) => r.passed) };
}
