import { Connections } from './connections';
import { RequestLinks } from './request-links';
import type { WebEvent } from './request-path';
import { serviceCapacity, type Board, type Machine } from './topology';
import { AppModules, initialRecord, type AppModuleSpec } from './app-modules';
import type { Trace } from './workload';
import { Engine } from '../game/engine/engine';
import type { Service, ServiceState } from '../game/engine/kernel';
import { steadyService } from '../game/engine/service';
import { Stations } from '../game/engine/stations';
import { httpStation, type HttpExchange, type HttpFloor, type StorageBinding } from '../game/stations/http';
import type { PacketKind } from '../game/traffic';

export interface HttpDesign {
	board?: Board;
	/** Endpoint ownership and storage bindings on player-installed hosts. */
	endpoints?: Readonly<Record<string,string>>;
	hostStorage?: Readonly<Record<string,StorageBinding>>;
	storage?: 'local' | 'remote' | StorageBinding;
	appModules?: Readonly<Record<string, readonly AppModuleSpec[]>>;
	gateway?: boolean;
	matchEndpoints?: boolean;
	/** Per-gateway admission limit for redirect arrivals per second. */
	admission?: Readonly<Record<string,number>>;
}
export type HttpRequest = Pick<HttpExchange, 'path' | 'key' | 'method'>;
export interface HttpReceipt extends HttpExchange {
	/** The request's packet on the floor. */
	id: number;
	kind: PacketKind;
	/** Every machine the request and its reply have reached so far, in order. */
	hops: string[];
	start: number;
	end?: number;
	/** The HTTP status the client received. */
	status?: number;
}
export function matchingReply(reply?: HttpReceipt) {
	return !!reply && reply.end !== undefined && reply.status === 200 && reply.record === reply.key;
}
type Event = WebEvent | { kind: 'request'; trace: Trace };

/** A number that tells packets for different records apart on the floor. */
function keyNumber(key: string) {
	let hash = 0x811c9dc5;
	for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193) >>> 0;
	return hash;
}

/**
 * A small installed HTTP service used by the wiring lessons and their floor bays. Requests cross the installed
 * cables as packets on an `Engine`; what each machine does with one is its HTTP station.
 */
export class HttpService {
	readonly board: Board = { nodes: [], links: [], authorPrimary: true, replicaShare: 0 };
	readonly processed = new Map<string, number>();
	private readonly receipts = new Map<number, HttpReceipt>();
	private readonly records = new Set([initialRecord]);
	private readonly databases = new Map<string,Set<string>>();
	private readonly appModules = new Map<string, AppModules>();
	private readonly storage?: StorageBinding;
	private readonly entry?: Machine;
	private readonly graph: Connections;
	private readonly lanes: RequestLinks;
	private readonly web: Stations<HttpFloor, Service>;
	private readonly engine = new Engine<Event, undefined, ServiceState>({
		open: () => undefined,
		close: second => {
			this.lanes.finish((second + 1) * 1000);
			this.engine.traffic.roll();
		},
		handle: (at, event) => this.handle(at, event),
	}, 7143);
	private readonly service: Service = steadyService(this.engine);
	onReply?: (request: HttpReceipt) => void;
	inFlight = 0;
	delivered = 0;
	lost = 0;
	totalLatency = 0;

	constructor(design: HttpDesign) {
		const preset = design.storage;
		this.storage = preset === 'local' ? { kind: 'module', id: 'sqlite' } : preset === 'remote' ? { kind: 'remote' } : preset;
		const node = (id: string, kind: Machine['kind'], label: string, x: number, y = 0) => {
			const machine: Machine = { id, kind, label, x, y, level: 1 };
			this.board.nodes.push(machine);
			if (kind !== 'app') return;
			const specs = design.appModules?.[id] ?? (id === 'app' && preset === 'local'
				? [{ id: 'sqlite', kind: 'sqlite' as const, open: true }] : undefined);
			if (!specs?.length) return;
			const modules = new AppModules(specs);
			this.appModules.set(id, modules);
			machine.modules = modules.snapshot();
		};
		const wire = (from: string, to: string) => {
			this.board.links.push([from, to, from + '>' + to, undefined]);
		};
		if (design.board) {
			this.board = design.board;
			for (const host of this.board.nodes) {
				if (host.kind === 'primary') this.databases.set(host.id,new Set([initialRecord]));
				const specs = design.appModules?.[host.id];
				if (specs) this.appModules.set(host.id,new AppModules(specs));
			}
		} else {
			node('client', 'client', 'Client', 0);
			if (design.gateway) {
				node('gateway', 'router', 'HTTP gateway', 140);
				wire('client', 'gateway');
			}
			node('app', 'app', design.matchEndpoints !== undefined ? 'Feed service' : 'Web app', 280);
			wire(design.gateway ? 'gateway' : 'client', 'app');
			if (design.matchEndpoints !== undefined) {
				node('search', 'app', 'Search service', 280, 150);
				wire('gateway', 'search');
			}
			if (this.storage?.kind === 'remote') {
				node('db', 'primary', 'Database', 420);
				wire('app', 'db');
			}
		}
		this.entry = this.board.nodes.find(n => n.kind === 'client');
		this.graph = new Connections(this.board);
		this.lanes = new RequestLinks(this.board, {}, 1000);
		const traffic = this.engine.traffic;
		this.web = new Stations<HttpFloor, Service>({
			board: this.board, graph: this.graph, links: this.lanes, traffic,
			route: () => this.graph,
			cursor: () => 0,
			online: () => true,
			deadline: () => Infinity,
			schedule: (at, event) => this.engine.schedule(at, event),
			process: (trace, machine, at, hop) => {
				this.receipts.get(trace.id)?.hops.push(machine.label);
				this.web.arrive(trace, machine, at, hop, this.service);
			},
			finish: (trace, at, ok) => this.finish(trace, at, ok),
			sent: cable => traffic.count(cable),
			replied: (link, trace) => {
				traffic.countReply(link.from + '>' + link.to);
				const sender = trace && this.graph.machine(link.from);
				if (sender) this.receipts.get(trace.id)?.hops.push(sender.label);
			},
			exchange: trace => this.receipts.get(trace.id)!,
			// The limit applies to redirect requests, the traffic the redirect lesson floods a gateway with.
			limit: (id, path) => path === '/redirect' ? design.admission?.[id] : undefined,
			routesByPath: !!design.matchEndpoints,
			...(design.matchEndpoints !== undefined && {
				endpoint: (id: string) => design.endpoints?.[id] ?? (id === 'search' ? '/api/search' : '/api/feed'),
			}),
			storage: id => design.hostStorage?.[id] ?? this.storage,
			module: (id, name) => this.appModules.get(id)?.storage(name),
			records: id => this.databases.get(id) ?? this.records,
		}, httpStation);
	}
	/** Every request and reply as it crosses cables and waits at machines. */
	get traffic() { return this.engine.traffic; }
	/** Messages per cable during the last second. */
	get flow() { return this.traffic.flow; }
	get replyFlow() { return this.traffic.replyFlow; }
	floor() {
		return { board: this.board, flow: this.flow, replyFlow: this.replyFlow, traffic: this.traffic,
			queue: (node: Machine) => this.queue(node.id), condition: () => '' };
	}
	get time() { return this.engine.now; }
	get entries() {
		return this.storage?.kind === 'module'
			? this.appModules.get('app')?.storage(this.storage.id)?.entries ?? 0 : this.records.size;
	}
	queue(id: string) {
		const machine = this.graph.machine(id);
		return machine ? Math.max(0, Math.ceil((this.service.machine(id).free - this.time) * serviceCapacity(machine) / 1000)) : 0;
	}
	/** A client sends `input` at `at`. The receipt fills in as the request travels and its reply returns. */
	request(input: HttpRequest, at = this.time) {
		const receipt: HttpReceipt = { ...input, id: this.engine.allocateId(), kind: input.method === 'POST' ? 'edit' : 'read',
			start: at, hops: [] };
		if (!this.entry) {
			receipt.end = at;
			this.lost++;
			return receipt;
		}
		this.inFlight++;
		this.receipts.set(receipt.id, receipt);
		const trace: Trace = { id: receipt.id, kind: input.method === 'POST' ? 'edit' : 'read', key: keyNumber(input.key),
			start: at, steps: [], version: 0, expected: 0, ms: 0, ok: false };
		this.engine.schedule(at, { kind: 'request', trace });
		return receipt;
	}
	/** Runs up to `at`. What happens exactly at `at` belongs to the next advance. */
	advanceTo(at: number) { this.engine.advanceTo(at); }

	private handle(at: number, event: Event) {
		if (event.kind === 'request') {
			const entry = this.entry!;
			this.receipts.get(event.trace.id)?.hops.push(entry.label);
			event.trace.steps.push({ name: entry.label, node: entry.id, kind: entry.kind, wait: 0 });
			return this.web.enter(event.trace, entry, at);
		}
		if (event.kind === 'processed') this.processed.set(event.hop.node, (this.processed.get(event.hop.node) ?? 0) + 1);
		this.web.dispatch(at, event);
	}
	/** The request is over: its reply reached the client, or was lost on the way. */
	private finish(trace: Trace, at: number, ok: boolean) {
		const receipt = this.receipts.get(trace.id);
		if (!receipt) return;
		this.receipts.delete(trace.id);
		this.engine.traffic.end(trace.id, at, !ok);
		receipt.status = ok ? trace.status : undefined;
		receipt.end = at;
		this.inFlight--;
		if (!ok) {
			this.lost++;
			return;
		}
		this.delivered++;
		this.totalLatency += at - receipt.start;
		this.onReply?.(receipt);
	}
}
