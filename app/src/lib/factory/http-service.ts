import { createWorld } from '../game/world';
import { ReturnDelivery } from '../game/return-delivery';
import { Connections, type InstalledHop } from './connections';
import { reserveService } from './machine-service';
import { newRequestLink, RequestLinks } from './request-links';
import { WebTransport } from './web-transport';
import { serviceCapacity, type Board, type Machine } from './topology';
import { AppModules, initialRecord, type AppModuleSpec } from './app-modules';
import { Traffic, type PacketKind } from '../game/traffic';

type StorageBinding = { kind: 'remote' } | { kind: 'module'; id: string };
export interface HttpDesign {
	board?: Board;
	/** Endpoint ownership and storage bindings on player-installed hosts. */
	endpoints?: Readonly<Record<string,string>>;
	hostStorage?: Readonly<Record<string,StorageBinding>>;
	storage?: 'local' | 'remote' | 'closed' | StorageBinding;
	appModules?: Readonly<Record<string, readonly AppModuleSpec[]>>;
	link?: string;
	gateway?: boolean;
	matchEndpoints?: boolean;
	publicOnly?: boolean;
	servePublicRoutes?: boolean;
	/** Per-gateway admission limit for redirect arrivals per second. */
	admission?: Readonly<Record<string,number>>;
}
export interface HttpRequest {
	path: string;
	key: string;
	method: 'GET' | 'POST';
}
export interface HttpReceipt extends HttpRequest {
	/** The request's packet on the floor. */
	id: number;
	kind: PacketKind;
	hops: string[];
	wires: InstalledHop[];
	start: number;
	end?: number;
	status?: number;
	record?: string;
	reached?: string;
	crossed: boolean;
}
export function matchingReply(reply?: HttpReceipt) {
	return !!reply && reply.end !== undefined && reply.status === 200 && reply.record === reply.key;
}
type Event = { kind: 'arrive' | 'serve'; request: HttpReceipt; node: string }
	| { kind: 'reply'; request: HttpReceipt; index: number };

/** A small installed HTTP service used by the wiring lessons and their floor bays. */
export class HttpService {
	readonly board: Board = { nodes: [], links: [], authorPrimary: true, replicaShare: 0 };
	/** Every request and reply as it crosses cables and waits at machines. */
	readonly traffic = new Traffic();
	/** Messages per cable during the last advance. */
	get flow() { return this.traffic.flow; }
	get replyFlow() { return this.traffic.replyFlow; }
	readonly processed = new Map<string, number>();
	private readonly admitted = new Map<string,{second:number;count:number}>();
	private readonly processors = new Map<string, { free: number }>();
	private readonly records = new Set([initialRecord]);
	private readonly databases = new Map<string,Set<string>>();
	private readonly appModules = new Map<string, AppModules>();
	private readonly storage?: StorageBinding;
	private readonly graph: Connections;
	private readonly lanes: RequestLinks;
	private readonly transport: WebTransport;
	private readonly world = createWorld<null, Event, null>({
		initial: () => null, view: () => null, handle: (_, event) => this.dispatch(event),
	}, 7143);
	private readonly replies = new ReturnDelivery<HttpReceipt, InstalledHop, null>({
		send: (request, wire, at) => this.transport.transfer(wire, at, Infinity, true, request),
		receive: (request, wire) => {
			if (!this.graph.canReply(wire)) return false;
			this.traffic.countReply(wire.from + '>' + wire.to);
			request.hops.push(this.graph.machine(wire.from)!.label);
			return true;
		},
		schedule: (request, index, due) => this.world.schedule(due, { kind: 'reply', request, index }),
		finish: (request, at, delivered) => {
			this.traffic.end(request.id, at, !delivered);
			if (!delivered) request.status = undefined;
			request.end = at;
			this.inFlight--;
			if (delivered) {
				this.delivered++;
				this.totalLatency += at - request.start;
				this.onReply?.(request);
			} else this.lost++;
		},
	});
	onReply?: (request: HttpReceipt) => void;
	inFlight = 0;
	delivered = 0;
	lost = 0;
	rejected = 0;
	totalLatency = 0;

	constructor(private readonly design: HttpDesign) {
		const preset = design.storage;
		const embeddedPreset = preset === 'local' || preset === 'closed';
		this.storage = embeddedPreset ? { kind: 'module', id: 'sqlite' }
			: preset === 'remote' ? { kind: 'remote' } : preset;
		const node = (id: string, kind: Machine['kind'], label: string, x: number, y = 0) => {
			const machine: Machine = { id, kind, label, x, y, level: 1 };
			this.board.nodes.push(machine);
			this.processors.set(id, { free: 0 });
			if (kind !== 'app') return;
			const specs = design.appModules?.[id] ?? (id === 'app' && embeddedPreset
				? [{ id: 'sqlite', kind: 'sqlite', open: preset === 'local' }] : undefined);
			if (!specs?.length) return;
			const modules = new AppModules(specs);
			this.appModules.set(id, modules);
			machine.modules = modules.snapshot();
		};
		const wire = (from: string, to: string, blocked = false) => {
			this.board.links.push([from, to, from + '>' + to, blocked ? 'block' : undefined]);
		};
		if (design.board) {
			this.board = design.board;
			for (const host of this.board.nodes) {
				this.processors.set(host.id,{free:0});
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
		wire(design.gateway ? 'gateway' : 'client', 'app', design.link === 'Broken app return');
		if (design.matchEndpoints !== undefined) {
			node('search', 'app', 'Search service', 280, 150);
			wire('gateway', 'search');
		}
		if (this.storage?.kind === 'remote') {
			node('db', 'primary', 'Database', 420);
			if (design.link !== 'Disconnected') wire('app', 'db');
		}
		}
		this.graph = new Connections(this.board);
		const databaseLane = newRequestLink();
		if (design.link === 'Slow database link') databaseLane.bandwidth = 8;
		this.lanes = new RequestLinks(this.board, { 'app>db': databaseLane }, 1000);
		this.transport = new WebTransport(this.graph, this.lanes, this.traffic);
	}
	floor() {
		return { board: this.board, flow: this.flow, replyFlow: this.replyFlow, traffic: this.traffic,
			queue: (node: Machine) => this.queue(node.id), condition: () => '' };
	}
	get time() { return this.world.timeMs; }
	get entries() {
		return this.storage?.kind === 'module'
			? this.appModules.get('app')?.storage(this.storage.id)?.entries ?? 0 : this.records.size;
	}
	setStorageModuleOpen(host: string, id: string, open: boolean) {
		if (this.inFlight) return false;
		const machine = this.graph.machine(host);
		const modules = this.appModules.get(host);
		const storage = modules?.storage(id);
		if (!machine || !modules || !storage) return false;
		storage.setOpen(open);
		machine.modules = modules.snapshot();
		return true;
	}
	queue(id: string) {
		const machine = this.graph.machine(id);
		return machine ? Math.max(0, Math.ceil(((this.processors.get(id)?.free ?? 0) - this.time) * serviceCapacity(machine) / 1000)) : 0;
	}
	request(input: HttpRequest, at = this.time) {
		const request: HttpReceipt = { ...input, id: this.world.allocateId(), kind: input.method === 'POST' ? 'edit' : 'read',
			start: at, hops: [], wires: [], crossed: false };
		this.inFlight++;
		const client = this.board.nodes.find(n => n.kind === 'client');
		if (client) this.world.schedule(at, { kind: 'arrive', request, node: client.id });
		else { request.end = at; this.inFlight--; this.lost++; }
		return request;
	}
	/** Runs to `at`. The cable meters then cover this advance. */
	private count(counts: Map<string, number>, key: string) { counts.set(key, (counts.get(key) ?? 0) + 1); }
	advanceTo(at: number) {
		this.world.advanceTo(at);
		this.lanes.finish(at);
		this.traffic.advance(at);
		this.traffic.roll();
	}
	private forward(request: HttpReceipt, from: string, to: string) {
		if (!to || request.hops.length > this.board.nodes.length) return this.respond(request,503);
		const wire = this.graph.hop(from, to);
		const due = this.transport.transfer(wire, this.time, Infinity, false, request);
		if (due === null) return this.respond(request, 503);
		request.wires.push(wire);
		this.traffic.count(from + '>' + to);
		this.world.schedule(due, { kind: 'arrive', request, node: to });
	}
	private respond(request: HttpReceipt, status: number) {
		request.status = status;
		this.replies.send(request, request.wires, request.wires.length - 1, this.time, null);
	}
	private dispatch(event: Event) {
		const request = event.request;
		if (event.kind === 'reply') {
			this.replies.arrive(request, request.wires, event.index, this.time, null);
			return;
		}
		const node = this.graph.machine(event.node)!;
		if (event.kind === 'arrive') {
			request.hops.push(node.label);
			const limit=this.design.admission?.[node.id];
			if(limit!==undefined && request.path==='/redirect') {
				const second=Math.floor(this.time/1000);
				const count=this.admitted.get(node.id);
				if(!count || count.second!==second) this.admitted.set(node.id,{second,count:1});
				else if(count.count>=limit) return this.respond(request,429);
				else count.count++;
			}
			if (node.kind === 'client') return this.forward(request, node.id, this.graph.next(node.id)[0]?.id ?? '');
			const slot = reserveService({ processor: this.processors.get(node.id) }, this.time, serviceCapacity(node), Infinity, 1);
			if (typeof slot === 'string') {
				this.traffic.stay(request, node.id, this.time, this.time, this.time, { rejected: true });
				return this.respond(request, 503);
			}
			this.traffic.stay(request, node.id, this.time, slot.start, slot.end);
			this.world.schedule(slot.end, { kind: 'serve', request, node: node.id });
			return;
		}
		this.count(this.processed, node.id);
		if (node.kind === 'router' || node.kind === 'balance') {
			if (this.design.publicOnly && !['/api/feed', '/api/search'].includes(request.path)) {
				this.rejected++;
				return this.respond(request, 403);
			}
			const choices=this.graph.next(node.id);
			const next=this.design.matchEndpoints ? choices.find(n=>(this.design.endpoints?.[n.id] ?? (n.id==='search'?'/api/search':'/api/feed'))===request.path) : undefined;
			return this.forward(request,node.id,next?.id ?? choices[0]?.id ?? '');
		}
		if (node.kind === 'app') {
			request.reached = node.id;
			request.crossed = !!this.design.gateway;
			if (this.design.servePublicRoutes)
				return this.respond(request, ['/api/feed', '/api/search'].includes(request.path) ? 200 : 404);
			if (this.design.matchEndpoints !== undefined)
				return this.respond(request, request.path === (this.design.endpoints?.[node.id] ?? (node.id === 'search' ? '/api/search' : '/api/feed')) ? 200 : 404);
			const storage=this.design.hostStorage?.[node.id] ?? this.storage;
			if (storage?.kind === 'remote') return this.forward(request,node.id,this.graph.from(node.id).find(n=>n.kind==='primary')?.id ?? '');
			if (storage?.kind === 'module') {
				const status = this.appModules.get(node.id)?.storage(storage.id)?.access(request.method, request.key) ?? 503;
				if (status === 200) request.record = request.key;
				return this.respond(request, status);
			}
		}
		const records=this.databases.get(node.id) ?? this.records;
		if (request.method === 'POST') records.add(request.key);
		if (records.has(request.key)) request.record = request.key;
		this.respond(request, request.record ? 200 : 404);
	}
}
