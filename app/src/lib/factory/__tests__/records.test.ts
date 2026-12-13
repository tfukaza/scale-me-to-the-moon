import { describe, expect, it } from 'vitest';
import { Records, newStorage, streamedCopies } from '../records';
import type { Board, Machine } from '../topology';

const machine = (id: string, kind: Machine['kind'], extra: Partial<Machine> = {}): Machine =>
	({ id, label: id, kind, x: 0, y: 0, level: 1, ...extra });
/** A writer `db` and copies wired from it. Copies named in `cabled` replicate over their cable. */
function floor(copies: readonly string[], cabled: readonly string[] = copies): Board {
	return {
		nodes: [machine('db', 'primary'), ...copies.map(id => machine(id, 'replica', { sourceId: 'db', replicationCable: cabled.includes(id) }))],
		links: copies.map(id => ['db', id, 'db>' + id]), authorPrimary: false, replicaShare: 0,
	};
}
const node = (board: Board, id: string) => board.nodes.find(n => n.id === id)!;

describe('Records', () => {
	it('hands out a new version for every edit and never reuses one it has reserved', () => {
		const records = new Records(newStorage());
		const db = machine('db', 'primary');
		expect(records.read(db, 7)).toEqual({ version: 1 });
		expect(records.write('db', 7, 0, 'First').version).toBe(2);
		expect(records.reserveVersion('db', 7)).toBe(3);
		// The reserved edit has not arrived yet, and the next direct edit still gets a later version.
		expect(records.write('db', 7, 10).version).toBe(4);
		expect(records.put('db', 7, { version: 3 }, 20)).toBe(false);
		expect(records.read(db, 7)?.version).toBe(4);
	});

	it('gives a replica what is two seconds old, two seconds after it is installed', () => {
		const records = new Records(newStorage());
		const board = floor(['copy'], []);
		records.write('db', 0, 0);
		records.advance(0, board);
		expect(records.read(node(board, 'copy'), 0)).toBeUndefined();
		records.advance(1000, board);
		expect(records.read(node(board, 'copy'), 0)).toBeUndefined();
		records.advance(2000, board);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(2);
		records.write('db', 0, 2500);
		records.advance(4000, board);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(2);
		records.advance(5000, board);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(3);
	});

	it('sends a cabled copy its changes as a transfer and waits for it to land before sending more', () => {
		const records = new Records(newStorage(), streamedCopies);
		const board = floor(['copy']);
		const sent: number[] = [];
		const send = (_source: string, _target: string, at: number) => { sent.push(at); return at + 350; };
		records.write('db', 0, 0);
		records.advance(100, board, undefined, undefined, send);
		expect(sent).toEqual([100]);
		expect(records.read(node(board, 'copy'), 0)).toBeUndefined();
		// The transfer is still on its way: nothing more leaves, and the copy holds nothing yet.
		records.write('db', 0, 200);
		records.advance(300, board, undefined, undefined, send);
		expect(sent).toEqual([100]);
		records.advance(450, board, undefined, undefined, send);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(2);
		expect(sent).toEqual([100, 450]);
	});

	it('lets a host land a transfer at the moment it is due, or lose it when its cable went down', () => {
		const records = new Records(newStorage(), streamedCopies);
		const board = floor(['copy']);
		const send = (_source: string, _target: string, at: number) => at + 350;
		records.write('db', 0, 0);
		records.advance(0, board, undefined, undefined, send);
		expect(records.deliver('copy', 349)).toBe(false);
		expect(records.deliver('copy', 350)).toBe(true);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(2);
		expect(records.deliver('copy', 400)).toBe(false);
		records.write('db', 0, 500);
		records.advance(1000, board, undefined, undefined, send);
		expect(records.deliver('copy', 1350, false)).toBe(false);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(2);
		// The writer sends again on the next round, because the copy still lacks the edit.
		records.advance(2000, board, undefined, undefined, send);
		expect(records.deliver('copy', 2350)).toBe(true);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(3);
		expect(records.deliver('nobody', 2350)).toBe(false);
	});

	it('sends nothing while the cable refuses the transfer', () => {
		const records = new Records(newStorage(), streamedCopies);
		const board = floor(['copy']);
		let up = false;
		const send = (_source: string, _target: string, at: number) => up ? at + 350 : null;
		records.advance(0, board, undefined, undefined, send);
		expect(records.deliver('copy', 350)).toBe(false);
		up = true;
		records.advance(1000, board, undefined, undefined, send);
		expect(records.deliver('copy', 1350)).toBe(true);
		expect(records.read(node(board, 'copy'), 0)).toEqual({ version: 1 });
	});

	it('lets a copy confirm one record at once, and keeps it when an older transfer lands', () => {
		const records = new Records(newStorage(), streamedCopies);
		const board = floor(['copy']);
		const send = (_source: string, _target: string, at: number) => at + 350;
		records.advance(0, board, undefined, undefined, send);
		// A transfer with version 1 is on its way when the edit is confirmed.
		records.write('db', 0, 100);
		expect(records.confirm('db', 'copy', 0)).toBe(true);
		expect(records.deliver('copy', 350)).toBe(true);
		expect(records.read(node(board, 'copy'), 0)?.version).toBe(2);
		// Once a transfer carries the edit, nothing is kept aside for it.
		records.advance(1000, board, undefined, undefined, send);
		expect(records.deliver('copy', 1350)).toBe(true);
		expect(records.state.readers.copy.confirmed).toBeUndefined();
		expect(records.confirm('db', 'copy', 0)).toBe(true);
		expect(records.confirm('db', 'stranger', 0)).toBe(false);
		expect(records.confirm('copy', 'db', 0)).toBe(false);
	});

	it('remembers the newest version a client was told is saved', () => {
		const records = new Records(newStorage());
		records.acknowledge(4, 'db', 3);
		records.acknowledge(4, 'db', 2);
		expect(records.state.acknowledged).toEqual({ 4: { db: 3 } });
		expect(records.state.publication).toEqual({ 4: 'db' });
	});

	it('promotes an initialized copy, reports what it lacks and carries the version count on', () => {
		const records = new Records(newStorage(), streamedCopies);
		const board = floor(['copy', 'cold']);
		const up = new Set(['copy']);
		const send = (_source: string, target: string, at: number) => up.has(target) ? at + 350 : null;
		records.advance(0, board, undefined, undefined, send);
		records.deliver('copy', 350);
		records.acknowledge(0, 'db', records.write('db', 0, 500).version);
		records.advance(1000, board, undefined, undefined, send);
		records.deliver('copy', 1350);
		// The next edit is acknowledged but never reaches a copy.
		records.acknowledge(0, 'db', records.write('db', 0, 1500).version);
		// A copy that never received a transfer cannot take over.
		expect(records.failover(board, node(board, 'cold'), 'db')).toBe(false);
		expect(records.failover(board, node(board, 'copy'), 'db')).toBe(true);
		expect(records.state.lastFailover).toEqual({ source: 'db', target: 'copy', lost: [{ key: 0, acknowledged: 3, recovered: 2 }] });
		expect(node(board, 'copy').kind).toBe('primary');
		expect(node(board, 'db')).toMatchObject({ kind: 'replica', sourceId: 'copy' });
		expect(board.links[0].slice(0, 2)).toEqual(['copy', 'db']);
		// Version 3 was handed out by the former writer and is not handed out again.
		expect(records.write('copy', 0, 2000).version).toBe(4);
	});
});
