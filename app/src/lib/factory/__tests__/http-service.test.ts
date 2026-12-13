import { describe, expect, it } from 'vitest';
import { HttpService, matchingReply, type HttpDesign, type HttpReceipt, type HttpRequest } from '../http-service';
import type { Board, Machine } from '../topology';

const machine = (id: string, kind: Machine['kind'], label: string): Machine => ({ id, kind, label, x: 0, y: 0, level: 1 });
function makeBoard(nodes: Machine[], ...links: [string, string][]): Board {
	return { nodes, links: links.map(([from, to]) => [from, to, from + '>' + to]), authorPrimary: true, replicaShare: 0 };
}
const installed = () => makeBoard(
	[machine('c', 'client', 'Fiber'), machine('gw', 'router', 'Gateway'), machine('a', 'app', 'App'), machine('d', 'primary', 'Database')],
	['c', 'gw'], ['gw', 'a'], ['a', 'd']);
const get = (key: string, path = '/posts'): HttpRequest => ({ path, key, method: 'GET' });
const post = (key: string): HttpRequest => ({ path: '/posts', key, method: 'POST' });
const told = (receipt: HttpReceipt) => [receipt.status, receipt.end, receipt.hops.join('>')];

describe('HttpService', () => {
	it('stores a posted record in the app and reads it back', () => {
		const service = new HttpService({ storage: 'local' });
		const written = service.request(post('hello'));
		const missing = service.request(get('nothing'));
		service.advanceTo(1000);
		const read = service.request(get('hello'));
		service.advanceTo(2000);
		expect(written.status).toBe(200);
		expect(matchingReply(written)).toBe(true);
		expect(written.hops).toEqual(['Client', 'Web app', 'Client']);
		expect(matchingReply(read)).toBe(true);
		// A missing record is still a reply: the client receives the 404.
		expect(missing.status).toBe(404);
		expect(matchingReply(missing)).toBe(false);
		expect(service).toMatchObject({ delivered: 3, lost: 0, inFlight: 0 });
		expect(service.entries).toBe(2);
	});

	it('carries a request through the gateway to the database and the reply back the same way', () => {
		const service = new HttpService({ storage: 'remote', gateway: true });
		const written = service.request(post('hello'));
		service.advanceTo(1000);
		expect(written.hops).toEqual(['Client', 'HTTP gateway', 'Web app', 'Database', 'Web app', 'HTTP gateway', 'Client']);
		expect(written).toMatchObject({ status: 200, record: 'hello', reached: 'app' });
		expect([...service.processed]).toEqual([['gateway', 1], ['app', 1], ['db', 1]]);
		const legs = service.traffic.legs.map(leg => leg.cable + (leg.reply ? ' reply' : ''));
		expect(legs).toEqual(['client>gateway', 'gateway>app', 'app>db', 'app>db reply', 'gateway>app reply', 'client>gateway reply']);
		expect(service.traffic.stays.map(stay => stay.node)).toEqual(['gateway', 'app', 'db']);
	});

	it('answers 503 from a closed storage module', () => {
		const board = makeBoard([machine('c', 'client', 'Fiber'), machine('a', 'app', 'App')], ['c', 'a']);
		const design = (open: boolean): HttpDesign => ({ board, hostStorage: { a: { kind: 'module', id: 'sqlite' } },
			appModules: { a: [{ id: 'sqlite', kind: 'sqlite', open }] } });
		const closed = new HttpService(design(false)), open = new HttpService(design(true));
		const refused = closed.request(post('hello')), stored = open.request(post('hello'));
		closed.advanceTo(1000);
		open.advanceTo(1000);
		expect(refused.status).toBe(503);
		expect(stored.status).toBe(200);
	});

	it('answers 503 at once when the client has no cable, and loses nothing', () => {
		const service = new HttpService({ board: makeBoard([machine('c', 'client', 'Fiber'), machine('a', 'app', 'App')]), storage: 'local' });
		const receipt = service.request(get('hello'), 250);
		service.advanceTo(1000);
		expect(told(receipt)).toEqual([503, 250, 'Fiber']);
		expect(service).toMatchObject({ delivered: 1, lost: 0 });
	});

	it('routes by endpoint only when the gateway matches endpoints', () => {
		const reached = (matchEndpoints: boolean) => {
			const service = new HttpService({ gateway: true, matchEndpoints });
			const receipts = ['/api/search', '/api/feed'].map(path => service.request(get(path, path)));
			service.advanceTo(1000);
			return receipts.map(receipt => [receipt.reached, receipt.status]);
		};
		expect(reached(true)).toEqual([['search', 200], ['app', 200]]);
		// Without matching, everything goes to the gateway's first output, which does not serve search.
		expect(reached(false)).toEqual([['app', 404], ['app', 200]]);
	});

	it('uses the endpoints of installed hosts', () => {
		const board = makeBoard(
			[machine('c', 'client', 'Fiber'), machine('gw', 'router', 'Gateway'), machine('one', 'app', 'One'), machine('two', 'app', 'Two')],
			['c', 'gw'], ['gw', 'one'], ['gw', 'two']);
		const service = new HttpService({ board, matchEndpoints: true, endpoints: { one: '/api/feed', two: '/api/search' } });
		const search = service.request(get('s', '/api/search')), other = service.request(get('o', '/api/other'));
		service.advanceTo(1000);
		expect([search.reached, search.status]).toEqual(['two', 200]);
		// No host owns the path: the gateway falls back to its first output, which answers 404.
		expect([other.reached, other.status]).toEqual(['one', 404]);
	});

	it('lets a gateway admit redirects up to its limit each second and answer 429 beyond it', () => {
		const service = new HttpService({ board: installed(), storage: 'remote', admission: { gw: 2 } });
		const first = [0, 1, 2, 3, 4].map(() => service.request(get('opening-post', '/redirect'), 0));
		const articles = [0, 1, 2].map(() => service.request(get('opening-post', '/article'), 0));
		const second = [0, 1, 2].map(() => service.request(get('opening-post', '/redirect'), 1000));
		service.advanceTo(2000);
		expect(first.map(receipt => receipt.status)).toEqual([200, 200, 429, 429, 429]);
		// The limit counts redirects only, and starts again each second.
		expect(articles.map(receipt => receipt.status)).toEqual([200, 200, 200]);
		expect(second.map(receipt => receipt.status)).toEqual([200, 200, 429]);
		// A refused request turns round at the gateway without being worked on.
		expect(first[2].hops).toEqual(['Fiber', 'Gateway', 'Fiber']);
		expect(service.processed.get('gw')).toBe(7);
		expect(service.traffic.stays.filter(stay => stay.node === 'gw')).toHaveLength(7);
		expect(service).toMatchObject({ delivered: 11, lost: 0 });
	});

	it('answers 503 from the sender when a cable has no room for another request', () => {
		const service = new HttpService({ board: installed(), storage: 'remote' });
		const burst = Array.from({ length: 41 }, () => service.request(get('opening-post', '/redirect'), 0));
		service.advanceTo(1000);
		const refused = burst.filter(receipt => receipt.status === 503);
		expect(refused.length).toBeGreaterThan(0);
		expect(refused.every(receipt => receipt.end === 0 && receipt.hops.join() === 'Fiber')).toBe(true);
		expect(burst.filter(receipt => receipt.status === 200)).toHaveLength(41 - refused.length);
		expect(service).toMatchObject({ delivered: 41, lost: 0, inFlight: 0 });
	});

	it('loses a reply that a cable refuses to carry back', () => {
		const board = installed();
		board.links[1] = ['gw', 'a', 'gw>a', 'block'];
		const service = new HttpService({ board, storage: 'remote' });
		const replies: HttpReceipt[] = [];
		service.onReply = receipt => replies.push(receipt);
		const receipt = service.request(get('opening-post'));
		service.advanceTo(1000);
		expect(receipt.end).toBeDefined();
		expect(receipt.status).toBeUndefined();
		expect(replies).toEqual([]);
		expect(service).toMatchObject({ delivered: 0, lost: 1, inFlight: 0 });
	});

	it('gives the same receipts whatever the step size', () => {
		const run = (stepMs: number) => {
			const service = new HttpService({ board: installed(), storage: 'remote', admission: { gw: 3 } });
			const receipts: HttpReceipt[] = [];
			for (let at = 0; at < 3000; at += 125) {
				receipts.push(service.request(at % 500 ? get('opening-post', '/redirect') : post('post-' + at), at));
				receipts.push(service.request(get('post-0'), at + 60));
			}
			while (service.time < 4000) service.advanceTo(Math.min(4000, service.time + stepMs));
			return { receipts: receipts.map(told), legs: service.traffic.legs.length, processed: [...service.processed] };
		};
		const whole = run(1000);
		expect(whole.receipts.every(([status]) => status !== undefined)).toBe(true);
		for (const stepMs of [1, 7, 50, 333.25]) expect(run(stepMs), stepMs + ' ms').toEqual(whole);
	});

	it('leaves a request sent exactly at the stopping time for the next advance', () => {
		const service = new HttpService({ storage: 'local' });
		const receipt = service.request(post('hello'), 1000);
		service.advanceTo(1000);
		expect(receipt.hops).toEqual([]);
		expect(service.flow.size).toBe(0);
		service.advanceTo(2000);
		expect(receipt.status).toBe(200);
		expect([...service.flow]).toEqual([['client>app', 1]]);
	});

	it('reads its queue from the machine the requests wait at', () => {
		const service = new HttpService({ storage: 'local' });
		for (let i = 0; i < 12; i++) service.request(post('p' + i), 0);
		service.advanceTo(10);
		expect(service.queue('app')).toBeGreaterThan(0);
		expect(service.queue('client')).toBe(0);
		expect(service.queue('nowhere')).toBe(0);
		service.advanceTo(1000);
		expect(service.queue('app')).toBe(0);
	});
});
