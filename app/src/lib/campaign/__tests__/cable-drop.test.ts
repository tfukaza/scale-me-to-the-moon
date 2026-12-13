import { describe, expect, it } from 'vitest';
import { attach, cableDrop, dropOnCable, install, makeInstallation, type Tool } from '../equipment';

function floor() {
	const board = makeInstallation();
	const fiber = install(board, 'fiber', 80, 304), app = install(board, 'app', 240, 304), db = install(board, 'db', 624, 304);
	attach(board, fiber, app);
	attach(board, app, db);
	return { board, fiber, app, db, publicCable: board.links[0], queryCable: board.links[1] };
}
const pairs = (links: readonly (readonly [string, string, ...unknown[]])[]) => links.map(([from, to]) => from + '>' + to);

describe('cableDrop', () => {
	it('lets equipment that relays the cable take it over', () => {
		const { board, publicCable, queryCable } = floor();
		for (const tool of ['gateway', 'router', 'firewall', 'cdn', 'cluster'] satisfies Tool[])
			expect(cableDrop(board, tool, publicCable), tool).toBe('cut');
		expect(cableDrop(board, 'pool', queryCable)).toBe('cut');
	});

	it('hangs Redis off the app and keeps the database cable for misses', () => {
		const { board, queryCable } = floor();
		expect(cableDrop(board, 'cache', queryCable)).toBe('branch');
	});

	it('keeps Redis away from a cable that does not start at an app', () => {
		const { board, app, db } = floor();
		const pool = install(board, 'pool', 432, 304);
		attach(board, app, pool);
		attach(board, pool, db);
		expect(cableDrop(board, 'cache', board.links[3])).toBeUndefined();
	});

	it('never puts compute or storage in series', () => {
		const { board, publicCable, queryCable } = floor();
		for (const tool of ['app', 'worker', 'encode', 'db', 'replica', 'mysql', 'object'] satisfies Tool[]) {
			expect(cableDrop(board, tool, publicCable), tool).toBeUndefined();
			expect(cableDrop(board, tool, queryCable), tool).toBeUndefined();
		}
	});

	it('leaves a cable whose traffic the equipment does not take', () => {
		const { board, publicCable, queryCable } = floor();
		// The public cable is there for web requests, which a queue or a pooler would strand.
		expect(cableDrop(board, 'queue', publicCable)).toBeUndefined();
		expect(cableDrop(board, 'pool', publicCable)).toBeUndefined();
		expect(cableDrop(board, 'gateway', queryCable)).toBeUndefined();
	});

	it('puts a queue between an app and its worker', () => {
		const { board, app } = floor();
		const worker = install(board, 'worker', 432, 112);
		attach(board, app, worker);
		expect(cableDrop(board, 'queue', board.links[2])).toBe('cut');
	});

	it('leaves a machine that is already cabled as the player wired it', () => {
		const { board, db, queryCable } = floor();
		const pool = install(board, 'pool', 432, 112);
		expect(cableDrop(board, 'pool', queryCable, pool.id)).toBe('cut');
		attach(board, pool, db);
		expect(cableDrop(board, 'pool', queryCable, pool.id)).toBeUndefined();
	});
});

describe('dropOnCable', () => {
	it('cuts PgBouncer into the query cable with fresh cable ids', () => {
		const { board, queryCable } = floor();
		const pool = install(board, 'pool', 432, 304);
		expect(dropOnCable(board, pool, queryCable)).toBe('cut');
		expect(pairs(board.links)).toEqual(['fiber1>app1', 'app1>pool1', 'pool1>db1']);
		expect(board.links.map((link) => link[2])).toEqual(['wire-1', 'wire-3', 'wire-4']);
	});

	it('adds one cable for Redis and keeps the rest', () => {
		const { board, queryCable } = floor();
		const cache = install(board, 'cache', 432, 304);
		expect(dropOnCable(board, cache, queryCable)).toBe('branch');
		expect(pairs(board.links)).toEqual(['fiber1>app1', 'app1>db1', 'app1>cache1']);
		expect(board.links[2][2]).toBe('wire-3');
	});

	it('changes nothing when the equipment cannot join', () => {
		const { board, publicCable } = floor();
		const second = install(board, 'app', 160, 304);
		expect(dropOnCable(board, second, publicCable)).toBeUndefined();
		expect(pairs(board.links)).toEqual(['fiber1>app1', 'app1>db1']);
	});
});
