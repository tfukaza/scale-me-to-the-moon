import { packPage } from '../../game/resources/packing-slip';
import { RowStore, type Order } from '../../game/resources/rows';
import { lookup } from '../../game/resources/lookup';
import { Relationships, writeBatch } from '../../game/resources/storage-access';
import { Trial, type Wiring } from './records-core';

export interface RangeData {
	accounts: number;
	days: number;
	take: number;
}
export interface WalkData {
	crowd: number;
	expected: string;
	mutual: number;
	late?: boolean;
}
export interface FieldData {
	rows: number;
	fields: readonly (readonly string[])[];
	rename?: boolean;
}
type Request = 'item' | 'owner' | 'history' | 'neighbors' | 'checkout' | 'match';
export interface Queries {
	op: 'read';
	fields?: FieldData;
	history?: RangeData;
	graph?: WalkData;
	search?: { width: number; total: number };
	sequence: readonly Request[];
	repeat: number;
	gap: number;
	interrupt?: number;
	documents?: number;
}
interface Result {
	page?: { wanted: number[]; got: number[]; monthStart: number };
	text: string;
	correct: boolean;
}
type Read = { work: number; pad?: number } & (Result | { inspect(): Result });

type Activity = { id: number; account: number; bucket: number; time: number };
const newest: Order<Activity>[] = [{ field: 'time', descending: true }, { field: 'id' }];

/** Execute a range query with the same account number regardless of physical layout. */
function latest(t: Trial, w: Wiring, data: RangeData): Read {
	const group = w.key === 'month' ? 'bucket' : w.key === 'group' ? 'account' : 'id';
	const rows = new RowStore<Activity>({
		id: 'id',
		group,
		buckets: 1,
		order: w.sorted ? newest : [{ field: 'id' }],
	});
	const counts = new Map<number, number>();
	for (let account = 0; account < data.accounts; account++)
		for (let time = 0; time < data.days; time++) {
			const id = time * data.accounts + account;
			const row = { id, account, time, bucket: Math.floor(time / 30) * data.accounts + account };
			rows.seed(row);
			const total = (counts.get(row[group]) ?? 0) + 1;
			counts.set(row[group], total);
			t.max('size', total);
		}
	let examined = 0,
		work = 0,
		visits = 0;
	const result: Activity[] = [];
	for (let month = Math.floor((data.days - 1) / 30); month >= 0 && result.length < data.take; month--) {
		const partitioned = group === 'bucket';
		const plan = rows.read({
			field: partitioned ? 'bucket' : 'account',
			value: partitioned ? month * data.accounts : 0,
			order: newest,
			limit: data.take - result.length,
		});
		visits += plan.nodes.length;
		examined += plan.rows;
		for (const units of plan.work) work += 2 * units;
		result.push(...plan.found);
		if (!partitioned || !w.extend) break;
	}
	return {
		work,
		pad: w.archive === 'separate' ? 3 : 2,
		page: {
			wanted: Array.from({ length: data.take }, (_, i) => data.days - i),
			got: result.map((r) => r.time + 1),
			monthStart: w.key === 'month' ? Math.floor((data.days - 1) / 30) * 30 + 1 : 1,
		},
		correct:
			result.length === data.take && result.every((r, i) => r.account === 0 && r.time === data.days - i - 1),
		text: 'Account 0 · ' + visits + ' lookups · ' + examined + ' rows checked · ' + result.length + ' returned',
	};
}

function walk(w: Wiring, data: WalkData): Read {
	const network = new Relationships();
	network.connect('Jo', 'Bo');
	network.connect('Jo', 'Cy');
	if (!data.late) network.connect('Bo', 'Rae');
	network.connect('Cy', 'Rae');
	for (let i = 0; i < data.crowd; i++) network.connect('Bo', 'Guest ' + i);
	if (data.late) network.connect('Bo', 'Rae');
	for (let i = 0; i < 96; i++) network.connect('A' + i, 'B' + i);
	const { result, mutual, work } = network.query('Jo', w.hops, w.walk, w.cap);
	const found = w.hops === 1 ? result.join(' + ') : result[0];
	return {
		correct: found === data.expected && mutual === data.mutual,
		work: work * 2,
		pad: w.graph === 'separate' ? 4 : 2,
		text: found + ' · ' + mutual + ' mutual · ' + work + ' steps',
	};
}

function both(t: Trial, w: Wiring, data: NonNullable<Queries['search']>): Read {
	const { total, width } = data;
	const rows = Array.from({ length: total }, (_, i) => [i % width, Math.floor(i / width) % width]);
	const plan = lookup(
		rows,
		[0, 0],
		w.joined ? 'composite' : w.intersect ? 'intersect' : 'filter',
		(r) => String(r[0]),
		(r) => String(r[1]),
	);
	t.max('indexes', plan.indexes);
	return {
		work: Math.ceil(plan.work),
		correct:
			plan.found.length === Math.ceil(total / (width * width)) &&
			plan.found.every((i) => i % (width * width) === 0),
		text: plan.entries + ' index entries · ' + plan.fetched + ' fetched · ' + plan.found.length + ' matches',
	};
}

/** The copied label and the shared owner row use the same single-row write lane. */
function pages(t: Trial, w: Wiring, data: FieldData) {
	type Item = { id: number; owner: number; label: number; fields: string };
	const rows = new RowStore<Item>({
		id: 'id',
		group: w.index ? 'owner' : 'id',
		buckets: 1,
		order: [{ field: 'id' }],
	});
	const linked = new Map<number, readonly string[]>();
	const owners = new Map([[1, 1]]);
	for (let i = 0; i < data.rows; i++) {
		const specs = data.fields[i % data.fields.length];
		if (w.shape === 'linked') linked.set(i, specs);
		rows.seed({
			id: i,
			owner: 1,
			label: w.copy ? 1 : 0,
			fields:
				w.shape === 'linked'
					? ''
					: (w.shape === 'fixed' ? specs.filter((s) => s === 'pages' || s === 'author') : specs).join(','),
		});
	}
	if (data.rename) {
		const writes = 1 + (w.copy ? data.rows : 0);
		for (let i = 0; i < writes; i++) {
			const done = t.lanes.reserve(2, 0, 3) + 3;
			t.at(done, () => {
				if (!i) owners.set(1, 2);
				else rows.seed({ ...rows.primary.get(i - 1)!, label: 2 });
				if (i < 2 || i === writes - 1)
					t.mark(done, 2, 'write', i, i ? 'Updated copy ' + i : 'Changed shared name', 1, undefined, 2);
				t.max('ack', done);
			});
		}
		t.mark(0, 1, 'work', 1, 'Edit one name · ' + writes + ' writes required', 0);
	}
	return (i: number, list: boolean): Read => {
		if (list) {
			const plan = rows.read({ field: 'owner', value: 1, order: [{ field: 'id' }], limit: 5 });
			return {
				work: 2 * plan.rows + 4,
				correct: plan.found.length === Math.min(5, data.rows),
				text: 'Owner 1 · ' + plan.rows + ' rows examined · ' + plan.found.length + ' matches',
			};
		}
		const id = data.rename ? data.rows - 1 - (i % data.rows) : i % data.rows;
		const item = rows.primary.get(id)!;
		const fields = linked.get(id)?.join(',') ?? item.fields;
		const slots = w.shape === 'wide' ? 6 : fields ? fields.split(',').length : 0;
		const fetches = 1 + Number(linked.has(id)) + Number(!item.label);
		return {
			work: 24 * fetches + 4 * slots,
			// Item shape fixes the service cost. Its name can change while the request waits.
			inspect() {
				const row = rows.primary.get(id)!;
				const label = row.label || owners.get(row.owner);
				return {
					correct: fields === data.fields[id % data.fields.length].join(',') && label === (data.rename ? 2 : 1),
					text: 'Item ' + id + ' · ' + fetches + ' rows · ' + (fields || 'no specs') + ' · name v' + label,
				};
			},
		};
	};
}

/** Immutable query plans can be reused across a burst. Every request pays for its own work. */
export function readRequests(t: Trial, w: Wiring, q: Queries) {
	const items = q.fields && pages(t, w, q.fields);
	const recent = q.history && latest(t, w, q.history);
	const links = q.graph && walk(w, q.graph);
	const matches = q.search && both(t, w, q.search);
	const rented = new Set<number>();
	const controller = q.documents === undefined ? 1 : 0;
	const total = q.repeat * q.sequence.length;
	let orders = 0;
	for (let i = 0; i < total; i++) {
		const action = q.sequence[i % q.sequence.length];
		const key = Math.floor(i / q.sequence.length);
		const at = (q.fields?.rename ? 200 : 0) + i * q.gap;
		t.at(at, () => {
			function query(): Read {
				switch (action) {
					case 'history':
						return recent!;
					case 'neighbors':
						return links!;
					case 'match':
						return matches!;
					case 'item':
						return { ...items!(key, false), pad: w.shape === 'document' ? q.documents : undefined };
					case 'owner':
						return items!(key, true);
					case 'checkout': {
						const fault = orders++ === q.interrupt;
						const batch = writeBatch(['order', 'stock'], w.atomic, fault ? 1 : 2);
						if (batch.committed.length === 1) t.count('partial');
						return {
							work: 16 * batch.steps,
							correct: batch.committed.length === (fault ? 0 : 2),
							text: (fault ? 'Interrupted · ' : '') + (batch.committed.join(' + ') || 'Rolled back'),
						};
					}
				}
			}
			const plan = query(),
				pad = plan.pad ?? 2;
			if (!rented.has(pad)) {
				rented.add(pad);
				t.count('lease', pad === 2 || pad === q.documents ? 12 : 10);
			}
			const start = t.lanes.reserve(pad, at + 4, plan.work);
			const reply = start + plan.work + 4;
			const delay = reply - at;
			t.mark(at, controller, 'work', key, 'Request ' + (i + 1) + ' · ' + action, controller === 0 ? undefined : 0);
			if (start > at + 4)
				t.mark(at + 4, pad, 'wait', key, 'Queued for ' + (start - at - 4) + ' ms', controller, start);
			t.at(
				start,
				() => {
					const result = 'inspect' in plan ? plan.inspect() : plan;
					t.mark(
						start,
						pad,
						action === 'checkout' ? 'write' : 'read',
						key,
						result.text,
						controller,
						start + plan.work,
					);
					const detail = result.correct
						? 'Correct'
						: action === 'checkout'
							? 'Partial checkout'
							: action === 'owner'
								? 'Wrong list'
								: result.text;
					const delivery = t.mark(
						reply,
						0,
						result.correct || (result.page && controller === 1) ? 'reply' : 'drop',
						key,
						'Request ' + (i + 1) + ' · ' + action + ' · ' + detail + ' · ' + delay + ' ms',
						pad,
					);
					if (result.page && controller === 1) {
						const page = result.page;
						const slip = (delivery.slip = packPage(
							page.wanted,
							page.got,
							(day) => (day < page.monthStart ? 'secondary' : 'primary'),
							delay,
							200,
						));
						const missing = slip.bays.find((b) => b.via === 'missing');
						delivery.text =
							'Device ' +
							(key + 1) +
							' · ' +
							delay +
							' ms' +
							(slip.late ? ' total · ' + (delay - 200) + ' ms late' : '') +
							' · ' +
							slip.matched +
							'/' +
							slip.bays.length +
							' events' +
							(missing
								? ' · Missing day ' + missing.id + ' in the previous month'
								: ' · Days ' + page.got[0] + ' to ' + page.got.at(-1));
					}
					t.count('correct', Number(result.correct));
					t.max('latency', delay);
					t.count('timely', Number(result.correct && delay <= 200));
				},
				'sample',
			);
		});
	}
}
