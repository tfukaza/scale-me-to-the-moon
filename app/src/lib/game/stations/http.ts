import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Floor, Kernel, Service, ServiceState } from '../engine/kernel';
import type { Admission, Station } from '../engine/station';
import { serveInTurn } from './processor';

/** Where a web host keeps its records: a database it is wired to, or a storage module of its own. */
export type StorageBinding = { kind: 'remote' } | { kind: 'module'; id: string };

/** What an HTTP request asks for, and what the host that handled it found. */
export interface HttpExchange {
	readonly path: string;
	readonly key: string;
	readonly method: 'GET' | 'POST';
	/** The record the reply carries. */
	record?: string;
	/** The host that handled the request. */
	reached?: string;
}

/** Storage inside a host, such as an embedded database file. It answers with an HTTP status. */
interface HostStorage { access(method: HttpExchange['method'], key: string): number }

/** What a floor of HTTP services supplies: what each request asks for and how each machine is set up. */
export interface HttpFloor extends Floor {
	/** The HTTP request the packet carries. */
	exchange(trace: Trace): HttpExchange;
	/** The most requests for `path` that machine `id` lets in during one second, where it has a limit. */
	limit?(id: string, path: string): number | undefined;
	/** Whether a gateway sends each request to the host that owns its path. Otherwise it uses its first output. */
	routesByPath: boolean;
	/** The path host `id` owns, on a floor whose hosts each serve one endpoint. */
	endpoint?(id: string): string;
	storage(id: string): StorageBinding | undefined;
	/** The storage module called `name` inside host `id`. */
	module(id: string, name: string): HostStorage | undefined;
	/** The records machine `id` holds. */
	records(id: string): Set<string>;
}
type K = Kernel<HttpFloor>;

/** Answers the request with an HTTP status. An error status is still a reply the client receives. */
function answer(k: K, trace: Trace, at: number, status: number) {
	trace.status = status;
	k.path.reply(trace, at);
}

/** Sends the request on, or answers 503 when there is nowhere to send it or the cable will not take it. */
function forward(k: K, trace: Trace, from: Machine, to: Machine | undefined, at: number, reason: string) {
	// A request that has visited more machines than the floor holds is going round a loop.
	if (!to || trace.steps.length > k.board.nodes.length || !k.path.offer(trace, from, to, at, { role: 'web', reason }))
		answer(k, trace, at, 503);
}

/** Stores what is posted and answers with the record asked for, or 404 when there is none. */
function readOrWrite(k: K, trace: Trace, node: Machine, at: number) {
	const exchange = k.exchange(trace), records = k.records(node.id);
	if (exchange.method === 'POST') records.add(exchange.key);
	if (records.has(exchange.key)) exchange.record = exchange.key;
	answer(k, trace, at, exchange.record ? 200 : 404);
}

/** Counts one more request into this second's window. False when the window already holds `limit`. */
function withinLimit(state: ServiceState, second: number, limit: number) {
	const window = state.admitted;
	if (window?.second !== second) {
		state.admitted = { second, count: 1 };
		return true;
	}
	if (window.count >= limit) return false;
	window.count++;
	return true;
}

abstract class HttpMachine implements Station<K, Service> {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: K, capacity: Service): Admission {
		return serveInTurn(trace, node, at, capacity);
	}
	abstract serve(trace: Trace, node: Machine, at: number, hop: Hop, k: K): void;
}

/** Where clients' requests enter the floor. */
export class HttpClient extends HttpMachine {
	serve(trace: Trace, node: Machine, at: number, _hop: Hop, k: K) {
		forward(k, trace, node, k.route(at).next(node.id)[0], at, 'Send request');
	}
}

/**
 * A gateway or load balancer. It lets in requests up to its limit for their path and answers 429 beyond it, then
 * passes each request to the host that owns its path, or to its first output where hosts own no paths.
 */
export class HttpGateway extends HttpMachine {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, k: K, capacity: Service): Admission {
		const limit = k.limit?.(node.id, k.exchange(trace).path);
		if (limit !== undefined && !withinLimit(capacity.machine(node.id), capacity.second(), limit))
			return { failure: node.label + ' is at its admission limit.', wait: 0, status: 429 };
		return serveInTurn(trace, node, at, capacity);
	}

	serve(trace: Trace, node: Machine, at: number, _hop: Hop, k: K) {
		const outputs = k.route(at).next(node.id), endpoint = k.endpoint, path = k.exchange(trace).path;
		const owner = k.routesByPath && endpoint ? outputs.find(host => endpoint(host.id) === path) : undefined;
		forward(k, trace, node, owner ?? outputs[0], at, 'Forward web request');
	}
}

/**
 * A web host. Where hosts own endpoints it answers for its own path and 404 for any other. Otherwise it reads or
 * writes the record in its storage: a database it is wired to, a module of its own, or its own memory.
 */
export class HttpHost extends HttpMachine {
	serve(trace: Trace, node: Machine, at: number, _hop: Hop, k: K) {
		const exchange = k.exchange(trace);
		exchange.reached = node.id;
		if (k.endpoint) return answer(k, trace, at, exchange.path === k.endpoint(node.id) ? 200 : 404);
		const storage = k.storage(node.id);
		if (storage?.kind === 'remote') {
			const database = k.route(at).from(node.id).find(target => target.kind === 'primary');
			return forward(k, trace, node, database, at, 'Query database');
		}
		if (storage?.kind === 'module') {
			const status = k.module(node.id, storage.id)?.access(exchange.method, exchange.key) ?? 503;
			if (status === 200) exchange.record = exchange.key;
			return answer(k, trace, at, status);
		}
		readOrWrite(k, trace, node, at);
	}
}

/** A database: it stores what is posted and returns the record asked for. */
export class HttpDatabase extends HttpMachine {
	serve(trace: Trace, node: Machine, at: number, _hop: Hop, k: K) {
		readOrWrite(k, trace, node, at);
	}
}

const client = new HttpClient(), gateway = new HttpGateway(), host = new HttpHost(), database = new HttpDatabase();
/** The station for each machine of an HTTP floor. */
export function httpStation(node: Machine): Station<K, Service> {
	if (node.kind === 'client') return client;
	if (node.kind === 'router' || node.kind === 'balance') return gateway;
	return node.kind === 'app' ? host : database;
}
