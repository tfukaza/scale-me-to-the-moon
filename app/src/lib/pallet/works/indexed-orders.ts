import { fill, live, lookup } from '../../game/resources/cache';
import { inspectOrder, inspectPage, piece, requestSlip } from '../../game/resources/order';
import { RowStore } from '../../game/resources/rows';
import { Reservations } from '../../game/resources/reservations';
import { messageHopMs as hop } from '../../game/traffic';
import { fit, type Port } from './fitting';
import { reviewIndexed } from './indexed-evidence';
import { Trial, type Goal } from './records-core';
import type { Application, Mark, OrderCard } from './types';

export type Blueprint = { id: number; maker: number; cone: number; revision: number; date: number };
type Stamp = 'maker' | 'cone';
type Search = { at: number; by: Stamp; value: number; take: number; expected: readonly Blueprint[] };
type Lookup = { at: number; id: number; expected: Blueprint };
type Save = { at: number; operation: 'Create' | 'Update'; row: Blueprint; expected: Blueprint };
export interface IndexPlan {
	index: 'none' | Stamp;
	buckets: 1 | 4;
	unit: number;
	shelf: boolean;
	purge: boolean;
}
export interface IndexedCard extends OrderCard {
	sockets: readonly Port<IndexPlan>[];
	initial: readonly Blueprint[];
	orders: readonly (Search | Lookup | Save)[];
	limit: number;
	goals: readonly Goal[];
}
const latest = [{ field: 'date', descending: true }, { field: 'id' }] as const;
const stamp = (name: Stamp, n: number) => (name === 'maker' ? 'Maker ' : 'Cone ') + n;
const part = (r: Blueprint, via: 'primary' | 'secondary' | 'cache' = 'primary') =>
	piece(0, r.id + '/' + r.cone, r.revision, via);

/** Each request asks for the snapshot at storage admission. Page candidates
 * come from the actual row index. The separate packing list only grades delivery. */
export function runIndexed(card: Application<IndexedCard>, pins: readonly number[], seed: number) {
	const p = fit<IndexPlan>(
		{ index: 'none', buckets: 1, unit: 2, shelf: false, purge: false },
		card.sockets,
		pins,
	);
	const t = new Trial(seed);
	// Trial.lanes is keyed by disk shard, not by pad. Node's merge
	// processor must not share a queue with PostgreSQL shard 1.
	const processors = new Reservations<number>();
	const store = RowStore.keyed<Blueprint>(
		'id',
		p.index === 'none' ? undefined : { group: p.index, order: latest, buckets: p.buckets },
	);
	for (const row of card.initial) store.seed(row);
	const copies = new Map<number, { row: Blueprint; expires: number }>();
	// Redis exposes the last two live rows in the cache's own LRU order.
	const rack = () => {
		const rows = [];
		for (const [key, { row, expires }] of copies)
			if (live(expires, t.now)) rows.push({ key, version: row.revision, expires });
		return rows.slice(-2);
	};
	const misses = new Map<string, Mark>();
	let review: Mark | undefined,
		hits = 0,
		entries = 0;
	t.count('lease', 48 + (p.unit === 1 ? 8 : 0) + (p.shelf ? 5 : 0));

	function reserve(
		node: number,
		units: number,
		key: number,
		op: 'write' | 'read' | 'copy',
		from: 1 | 3 | undefined,
		version?: number,
	) {
		const work = units * p.unit;
		const start = t.lanes.reserve(node, t.now, work);
		const label = 'Shard ' + (node + 1) + ' · ';
		if (start > t.now) {
			const wait = t.mark(t.now, 2, 'wait', key, label + (start - t.now) + ' ms in queue', from, start);
			wait.workerSlot = node;
			wait.waitingFor = op === 'read' ? 'read' : 'write';
			if (op !== 'read') wait.version = version;
		}
		const action = op === 'write' ? 'store row' : op === 'copy' ? 'update index' : 'read';
		const service = t.mark(
			start,
			2,
			op,
			key,
			label + action + ' · ' + work + ' ms',
			start > t.now ? undefined : from,
			start + work,
			version,
		);
		// Each partition owns its processor. An in-place index update
		// has no incoming hop even if its drive was immediately free.
		service.workerSlot = service.diskLane = node;
		service.queue = { pool: 0, processor: start - t.now, service: work };
		return start + work;
	}

	for (const [key, order] of card.orders.entries()) {
		const { at } = order;
		const request =
			'row' in order
				? requestSlip(at, order.operation, 'Blueprint', order.row.id + ' · Maker ' + order.row.maker, [
						part(order.row),
					])
				: 'by' in order
					? requestSlip(at, 'Read', 'Blueprint', stamp(order.by, order.value) + ' · newest ' + order.take)
					: requestSlip(at, 'Read', 'Blueprint', String(order.id));
		const wanted = 'by' in order ? order.expected.map((r) => part(r)) : [part(order.expected)];
		const metric = 'row' in order ? 'saved' : 'by' in order ? 'pages' : 'clones';
		const ship = (rows: Blueprint[], source: 2 | 3, text: string, indexed = false) => {
			const elapsed = t.now - at;
			const actual = rows.map((r) => part(r, source === 3 ? 'cache' : indexed ? 'secondary' : 'primary'));
			const result = ('by' in order ? inspectPage : inspectOrder)(wanted, actual, elapsed, card.limit);
			const ok = result.slip.complete && !result.slip.late;
			const m = t.mark(
				t.now,
				0,
				'reply',
				key,
				text +
					' · ' +
					elapsed +
					' ms' +
					(!result.slip.complete ? ' · wrong contents' : result.slip.late ? ' · late' : ''),
				1,
			);
			Object.assign(m, result, { request });
			if (!('by' in order)) m.version = rows[0]?.revision;
			if (ok) t.count(metric);
			else if (!misses.has(metric)) misses.set(metric, m);
			if ('by' in order) review = m;
		};

		t.mark(at + hop, 1, 'work', key, request.operation + ' · ' + request.address, 0);
		if ('row' in order) {
			t.at(at + 2 * hop, () => {
				let secondary = false;
				store.write(
					order.row,
					false,
					(node, units, commit) => {
						if (secondary) entries++;
						// Updating a secondary index is local to PostgreSQL.
						const finish = reserve(
							node,
							units,
							key,
							secondary ? 'copy' : 'write',
							secondary ? undefined : 1,
							order.row.revision,
						);
						secondary = true;
						t.at(finish, commit);
					},
					() => {
						const stored = store.primary.get(order.row.id);
						t.mark(t.now + hop, 1, 'reply', key, 'Committed blueprint ' + order.row.id, 2).version =
							stored?.revision;
						if (p.purge && p.shelf && order.operation === 'Update')
							t.at(t.now + hop, () =>
								t.cacheVisit(key, 'purge', (_, from) => {
									const removed = copies.delete(order.row.id);
									const evict = t.mark(
										t.now,
										3,
										'work',
										key,
										(removed ? 'Evicted the previous copy of ' : 'No copy of ') + order.row.id,
										from,
									);
									evict.purge = removed;
									evict.shelf = rack();
									return evict;
								}),
							);
						t.at(t.now + 2 * hop, () =>
							ship(
								stored ? [stored] : [],
								2,
								'ID ' +
									order.row.id +
									(p.index === 'none'
										? ' · one write'
										: ' · also filed by ' + stamp(p.index, order.row[p.index])),
							),
						);
					},
					() => {},
					{
						operation: order.operation,
						reject: () =>
							t.at(t.now + 2 * hop, () =>
								ship([], 2, order.operation === 'Create' ? 'ID already stored' : 'No row to update'),
							),
					},
				);
			});
			continue;
		}
		const cached = !('by' in order) && p.shelf;
		function read(query: Search | Lookup) {
			const page = 'by' in query;
			const indexed = page && query.by === p.index;
			const plan = store.read(
				page
					? { field: query.by, value: query.value, order: latest, limit: query.take }
					: { field: 'id', value: query.id, order: [], limit: 1 },
			);
			const version = page ? undefined : plan.found[0]?.revision;
			let end = t.now;
			for (const [i, node] of plan.nodes.entries())
				end = Math.max(end, reserve(node, plan.work[i], key, 'read', cached ? 3 : 1, version));
			const description = page
				? (indexed
						? stamp(query.by, query.value) +
							' · ' +
							plan.nodes.length +
							(plan.nodes.length === 1 ? ' bucket' : ' buckets')
						: 'Scan') +
					' · ' +
					plan.rows +
					' rows · newest ' +
					plan.found.length
				: 'ID ' + query.id + ' · PostgreSQL';
			// A multi-bucket read pays for all the disk lanes and a merge on Node.js.
			const merge = page ? plan.nodes.length * 2 : 0;
			const respond = () => {
				const back = t.now + hop;
				const start = merge ? processors.reserve(1, back, merge) : back;
				if (start > back) t.mark(back, 1, 'wait', key, 'Waiting to combine buckets', 2, start);
				t.mark(
					start,
					1,
					'reply',
					key,
					description + (merge ? ' · combine in ' + merge + ' ms' : ''),
					start > back ? undefined : cached ? 3 : 2,
					start + merge,
					version,
				);
				t.at(start + merge + hop, () => ship(plan.found, 2, description, indexed));
			};
			if (!cached || page) return t.at(end, respond);
			t.at(end + hop, () => {
				const row = plan.found[0];
				if (!row) {
					t.mark(t.now, 3, 'reply', key, 'No row ' + query.id, 2).shelf = rack();
					return respond();
				}
				t.cacheVisit(key, 'fill', (_, from) => {
					fill(copies, query.id, { row, expires: t.now + 8000 }, t.now, 32);
					const copied = t.mark(t.now, 3, 'copy', key, 'Fill ' + query.id, from, undefined, version);
					copied.shelf = rack();
					respond();
					return copied;
				});
			});
		}
		if (cached)
			t.at(at + 2 * hop, () =>
				t.cacheVisit(key, 'lookup', (end, from) => {
					const copy = lookup(copies, order.id, t.now);
					const hit = t.mark(t.now, 3, 'read', key, copy ? 'Redis hit' : 'Miss · fetch by ID', from, end);
					hit.shelf = rack();
					if (copy) {
						hits++;
						hit.version = copy.row.revision;
						t.mark(end + hop, 1, 'reply', key, 'Redis v' + copy.row.revision, 3).version = copy.row.revision;
						t.at(end + 2 * hop, () =>
							ship([copy.row], 3, 'ID ' + order.id + ' · Redis v' + copy.row.revision),
						);
					} else t.at(end + hop, () => read(order));
					return hit;
				}),
			);
		else t.at(at + 2 * hop, () => read(order));
	}
	const receipt = t.finish(card.goals, 1);
	// The request serial links each handoff. The same blueprint can travel
	// on many independent calls without occupying another shelf position.
	for (const m of receipt.marks) {
		const order = card.orders[m.key];
		if ('by' in order) continue;
		m.stockKey = 'row' in order ? order.row.id : order.id;
		if ('row' in order && m.op === 'work' && m.pad === 1) m.version = order.row.revision;
	}
	receipt.fitted = card.pads.map((_, i) => ({
		offline: i === 3 && !p.shelf,
		diskLanes: i === 2 ? store.primary.nodes.length : undefined,
	}));
	for (const [i, goal] of card.goals.entries()) {
		const miss = misses.get(goal[0]);
		if (miss) receipt.checks[i].focus = receipt.marks.indexOf(miss);
	}
	if (review) receipt.review = { box: review, note: entries + ' index writes · ' + hits + ' cache hits' };
	reviewIndexed(receipt, card.orders);
	return receipt;
}
