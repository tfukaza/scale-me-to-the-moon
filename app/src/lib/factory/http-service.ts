import { createWorld } from '../game/world';
import { ReturnDelivery } from '../game/return-delivery';
import { Connections, type InstalledHop } from './connections';
import { reserveService } from './machine-service';
import { newRequestLink, RequestLinks } from './request-links';
import { WebTransport } from './web-transport';
import { serviceCapacity, type Board, type Machine } from './topology';
import { AppModules, initialRecord, type AppModuleSpec } from './app-modules';

type StorageBinding = { kind: 'remote' } | { kind: 'module'; id: string };
export interface HttpDesign {
	storage?: 'local' | 'remote' | 'closed' | StorageBinding;
	appModules?: Readonly<Record<string, readonly AppModuleSpec[]>>;
	link?: string;
	gateway?: boolean;
	matchEndpoints?: boolean;
	publicOnly?: boolean;
}
export interface HttpRequest {
	path: string;
	key: string;
	method: 'GET' | 'POST';
}
export interface HttpReceipt extends HttpRequest {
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
	readonly flow = new Map<string, number>();
	readonly replyFlow = new Map<string, number>();
	readonly processed = new Map<string, number>();
	private readonly processors = new Map<string, { free: number }>();
	private readonly records = new Set([initialRecord]);
	private readonly appModules = new Map<string, AppModules>();
	private readonly storage?: StorageBinding;
	private readonly graph: Connections;
	private readonly lanes: RequestLinks;
	private readonly transport: WebTransport;
	private readonly world = createWorld<null, Event, null>({
		initial: () => null, view: () => null, handle: (_, event) => this.dispatch(event),
	}, 7143);
	private readonly replies = new ReturnDelivery<HttpReceipt, InstalledHop, null>({
		send: (_, wire, at) => this.transport.transfer(wire, at, Infinity, true),
		receive: (request, wire) => {
			if (!this.graph.canReply(wire)) return false;
			this.count(this.replyFlow, wire.from + '>' + wire.to);
			request.hops.push(this.graph.machine(wire.from)!.label);
			return true;
		},
		schedule: (request, index, due) => this.world.schedule(due, { kind: 'reply', request, index }),
		finish: (request, at, delivered) => {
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
		this.graph = new Connections(this.board);
		const databaseLane = newRequestLink();
		if (design.link === 'Slow database link') databaseLane.bandwidth = 8;
		this.lanes = new RequestLinks(this.board, { 'app>db': databaseLane }, 1000);
		this.transport = new WebTransport(this.graph, this.lanes);
	}
	floor() {
		return { board: this.board, flow: this.flow, replyFlow: this.replyFlow,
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
		const request: HttpReceipt = { ...input, start: at, hops: [], wires: [], crossed: false };
		this.inFlight++;
		this.world.schedule(at, { kind: 'arrive', request, node: 'client' });
		return request;
	}
	advanceTo(at: number) { this.world.advanceTo(at); this.lanes.finish(at); }
	private count(counts: Map<string, number>, key: string) { counts.set(key, (counts.get(key) ?? 0) + 1); }
	private forward(request: HttpReceipt, from: string, to: string) {
		const wire = this.graph.hop(from, to);
		const due = this.transport.transfer(wire, this.time, Infinity);
		if (due === null) return this.respond(request, 503);
		request.wires.push(wire);
		this.count(this.flow, from + '>' + to);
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
			if (node.kind === 'client') return this.forward(request, node.id, this.design.gateway ? 'gateway' : 'app');
			const slot = reserveService({ processor: this.processors.get(node.id) }, this.time, serviceCapacity(node), Infinity, 1);
			if (typeof slot === 'string') return this.respond(request, 503);
			this.world.schedule(slot.end, { kind: 'serve', request, node: node.id });
			return;
		}
		this.count(this.processed, node.id);
		if (node.kind === 'router') {
			if (this.design.publicOnly && !['/api/feed', '/api/search'].includes(request.path)) {
				this.rejected++;
				return this.respond(request, 403);
			}
			return this.forward(request, node.id, this.design.matchEndpoints && request.path === '/api/search' ? 'search' : 'app');
		}
		if (node.kind === 'app') {
			request.reached = node.id;
			request.crossed = !!this.design.gateway;
			if (this.design.matchEndpoints !== undefined)
				return this.respond(request, request.path === (node.id === 'search' ? '/api/search' : '/api/feed') ? 200 : 404);
			if (this.storage?.kind === 'remote') return this.forward(request, node.id, 'db');
			if (this.storage?.kind === 'module') {
				const status = this.appModules.get(node.id)?.storage(this.storage.id)?.access(request.method, request.key) ?? 503;
				if (status === 200) request.record = request.key;
				return this.respond(request, status);
			}
		}
		if (request.method === 'POST') this.records.add(request.key);
		if (this.records.has(request.key)) request.record = request.key;
		this.respond(request, request.record ? 200 : 404);
	}
}
