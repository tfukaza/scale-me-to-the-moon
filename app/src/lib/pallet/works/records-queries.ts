import {
	inspectOrder,
	inspectPage,
	piece,
	referenceWell,
	requestSlip,
	type Piece,
	type RecordKey,
	type RequestSlip,
} from '../../game/resources/order';
import { packPage } from '../../game/resources/packing-slip';
import { RowStore, type Order } from '../../game/resources/rows';
import { lookup } from '../../game/resources/lookup';
import { Relationships, writeBatch } from '../../game/resources/storage-access';
import { storedRow, tagAt, Trial, valueMs, type Tags, type Wiring } from './records-core';
import type { Mark } from './types';

export interface RangeData {
	accounts: number;
	days: number;
	take: number;
	/** A daily receipt is identified by its crew and flight day. */
	kit?: { crew: number; part: number };
}
export interface WalkData {
	crowd: number;
	expected?: string;
	kit?: {
		query: 'direct' | 'shared';
		source: string;
		left: string;
		right: string;
		link: string;
		wanted: readonly string[];
	};
	mutual: number;
	late?: boolean;
}
export interface FieldData {
	rows: number;
	fields: readonly (readonly string[])[];
	rename?: boolean;
	/** Model-specific fields and a component shared by every row with the same owner. */
	kit?: { shared: number; base?: number; tags?: Tags; parts: Readonly<Record<string, number>> };
}
type Request = 'item' | 'owner' | 'history' | 'neighbors' | 'checkout' | 'match';
export interface Queries {
	op: 'read';
	fields?: FieldData;
	history?: RangeData;
	graph?: WalkData;
	search?: { width: number; total: number; kit?: { keys: readonly [number, number]; model: number } };
	sequence: readonly Request[];
	repeat: number;
	gap: number;
	interrupt?: number;
	bundle?: { order: number; stock: number };
	documents?: number;
}
type Result = {
	issue?: (at: number) => RequestSlip;
	rollback?: boolean;
	selection?: { address: string; stamps: readonly RecordKey[] };
	packageId?: number;
	input?: Mark['input'];
	page?: { wanted: number[]; got: number[]; monthStart: number };
	text: string;
} & (
	| { correct: boolean; kit?: undefined }
	| { correct?: undefined; kit: { wanted: Piece[]; actual: Piece[]; ordered?: boolean } }
);
type Read = { work: number; pad?: number } & (Result | { inspect(): Result });

type Activity = { id: number; account: number; bucket: number; time: number };
const newest: Order<Activity>[] = [{ field: 'time', descending: true }, { field: 'id' }];
const rowMs = 24;
const pickupCost = ' (+' + rowMs + ' ms)';

/** Execute a range query with the same account number regardless of physical layout. */
function latest(t: Trial, w: Wiring, data: RangeData): Read {
	const crew = data.kit?.crew ?? 0;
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
			value: partitioned ? month * data.accounts + crew : crew,
			order: newest,
			limit: data.take - result.length,
		});
		visits += plan.nodes.length;
		examined += plan.rows;
		for (const units of plan.work) work += 2 * units;
		result.push(...plan.found);
		if (!partitioned || !w.extend) break;
	}
	const pad = w.archive === 'separate' ? 3 : 2;
	if (data.kit) {
		const part = data.kit.part;
		const monthStart = w.key === 'month' ? Math.floor((data.days - 1) / 30) * 30 : 0;
		const stamp = (owner: number, day: number) => owner + '/' + day;
		const wanted = Array.from({ length: data.take }, (_, i) => piece(part, stamp(crew, data.days - i)));
		const actual = result.map((r) =>
			piece(part, stamp(r.account, r.time + 1), 1, r.time < monthStart ? 'secondary' : 'primary'),
		);
		const current = actual.filter((p) => p.via === 'primary');
		return {
			work,
			pad,
			issue: (at) => requestSlip(at, 'Read', 'Receipt', 'Crew ' + crew + ' · newest ' + data.take),
			kit: { wanted, actual, ordered: true },
			input: {
				label: monthStart ? 'This month' : 'First page',
				text:
					'Crew ' +
					crew +
					' · ' +
					current.length +
					' pulled from ' +
					(monthStart ? 'this month' : 'the first lookup'),
				order: inspectOrder(current, current).order,
			},
			text:
				'Crew ' +
				crew +
				' · ' +
				visits +
				(visits === 1 ? ' lookup · ' : ' lookups · ') +
				examined +
				' rows checked · ' +
				actual.length +
				'/' +
				data.take +
				' receipts' +
				(monthStart ? ' · ' + (actual.length - current.length) + ' from last month' : '') +
				' · largest group ' +
				(t.metrics.get('size') ?? 0),
		};
	}
	return {
		work,
		pad,
		page: {
			wanted: Array.from({ length: data.take }, (_, i) => data.days - i),
			got: result.map((r) => r.time + 1),
			monthStart: w.key === 'month' ? Math.floor((data.days - 1) / 30) * 30 + 1 : 1,
		},
		correct:
			result.length === data.take && result.every((r, i) => r.account === 0 && r.time === data.days - i - 1),
		text:
			'Account 0 · ' + visits + ' lookups · ' + examined + ' rows checked · ' + result.length + ' returned',
	};
}

function walk(w: Wiring, data: WalkData): Read {
	const network = new Relationships();
	const { source, left, right, link } = data.kit ?? { source: 'Jo', left: 'Bo', right: 'Cy', link: 'Rae' };
	network.connect(source, left);
	network.connect(source, right);
	if (!data.late) network.connect(left, link);
	network.connect(right, link);
	for (let i = 0; i < data.crowd; i++) network.connect(left, 'Guest ' + i);
	if (data.late) network.connect(left, link);
	for (let i = 0; i < 96; i++) network.connect('A' + i, 'B' + i);
	const { result, mutual, work } = network.query(source, w.hops, w.walk, w.cap);
	if (data.kit) {
		// One destination per capsule. Each distinct common neighbor earns one fin.
		const pack = (ids: readonly string[], paths: number) => [
			...ids.map((id) => piece(3, id)),
			...Array.from({ length: paths }, () => piece(1, ids[0])),
		];
		const ids = w.hops === 1 ? result : result.slice(0, 1);
		const query = data.kit.query;
		return {
			issue: (at) =>
				requestSlip(
					at,
					'Read',
					'Blueprint',
					source + (query === 'shared' ? ' · best shared fit' : ' · direct fits'),
				),
			kit: { wanted: pack(data.kit.wanted, data.mutual), actual: pack(ids, mutual) },
			work: work * 2,
			pad: w.graph === 'separate' ? 4 : 2,
			text:
				source +
				' → ' +
				(ids.join(' + ') || 'no fit') +
				' · ' +
				mutual +
				' shared links · ' +
				work +
				' steps',
		};
	}
	const found = w.hops === 1 ? result.join(' + ') : result[0];
	return {
		correct: found === data.expected && mutual === data.mutual,
		work: work * 2,
		pad: w.graph === 'separate' ? 4 : 2,
		text: found + ' · ' + mutual + ' mutual · ' + work + ' steps',
	};
}

function both(t: Trial, w: Wiring, data: NonNullable<Queries['search']>): Read {
	const { total, width, kit } = data;
	const rows = Array.from({ length: total }, (_, i) => [i % width, Math.floor(i / width) % width]);
	const probe = w.probe ?? (w.joined || w.intersect ? 'both' : 'first');
	const first = probe === 'second' ? 1 : 0;
	const method =
		probe === 'none' ? 'scan' : probe !== 'both' ? 'filter' : w.joined ? 'composite' : 'intersect';
	const plan = lookup(
		rows,
		kit ? [...kit.keys] : [0, 0],
		method,
		(r) => String(r[first]),
		(r) => String(r[1 - first]),
	);
	// A fitted paired index takes space even when the reader supplies one key.
	const shelves = w.joined ? 3 : 2;
	t.max('indexes', shelves);
	if (kit) {
		const label = {
			scan: 'Scan',
			filter: first === 0 ? 'Cone list' : 'Nozzle list',
			intersect: 'Intersect',
			composite: 'Paired lookup',
		}[method];
		const stamps = [{ part: 0, key: kit.keys[0] }, { part: 2, key: kit.keys[1] }];
		const filters = stamps.map(({ part, key }) => piece(part, key));
		const model = (id: number) => piece(kit.model, id);
		const wanted = rows.flatMap(([a, b], id) => (a === kit.keys[0] && b === kit.keys[1] ? [model(id)] : []));
		// Preserve row boundaries. A nozzle from one candidate cannot repair another.
		const sample = plan.candidates.slice(0, 3);
		const wells = sample.flatMap((id) =>
			rows[id].map((key, i) => ({
				wanted: filters[i],
				actual: piece(i === 0 ? 0 : 2, key),
				fits: key === kit.keys[i],
			})),
		);
		return {
			selection: { address: 'catalog · match both stamps', stamps },
			work: Math.ceil(plan.work),
			kit: { wanted, actual: plan.found.map(model) },
			input: {
				label: 'Fetched parts',
				text:
					'First ' +
					sample.length +
					' of ' +
					plan.fetched +
					' fetched · ' +
					(plan.fetched - plan.found.length) +
					' discarded. Each pair needs cone ' +
					kit.keys[0] +
					' and nozzle ' +
					kit.keys[1] +
					'.',
				order: { wells, actual: wells.map((w) => w.actual), wanted: wells.map((w) => w.wanted) },
			},
			text:
				label +
				' · ' +
				plan.entries +
				' index entries · ' +
				plan.fetched +
				' fetched · ' +
				plan.found.length +
				' capsules',
		};
	}
	return {
		work: Math.ceil(plan.work),
		correct:
			plan.found.length === Math.ceil(total / (width * width)) &&
			plan.found.every((i) => i % (width * width) === 0),
		text: plan.entries + ' index entries · ' + plan.fetched + ' fetched · ' + plan.found.length + ' matches',
	};
}

/** The copied label and the shared owner row use the same single-row write lane. */
function pages(t: Trial, w: Wiring, data: FieldData, writesInFlight: Mark[]) {
	type Item = { id: number; owner: number; label: number; fields: string };
	const kit = data.kit;
	const order: Order<Item>[] = kit ? [{ field: 'id', descending: true }] : [{ field: 'id' }];
	const rows = new RowStore<Item>({
		id: 'id',
		group: w.index ? 'owner' : 'id',
		buckets: 1,
		order,
	});
	const linked = new Map<number, readonly string[]>();
	const tags = kit?.tags ?? [1];
	const edited = tags[0];
	const owners = new Map(tags.map((key) => [key, 1]));
	const copies: number[] = [];
	for (let i = 0; i < data.rows; i++) {
		const owner = tagAt(tags, i);
		if (data.rename && w.copy && owner === edited) copies.push(i);
		const specs = data.fields[i % data.fields.length];
		if (w.shape === 'linked') linked.set(i, specs);
		rows.seed({
			id: i,
			owner,
			label: w.copy ? 1 : 0,
			fields:
				w.shape === 'linked'
					? ''
					: (w.shape === 'fixed'
							? specs.filter((s) =>
									kit
										? (w.columns?.includes(kit.parts[s]) ?? data.fields[0].includes(s))
										: s === 'pages' || s === 'author',
								)
							: specs
						).join(','),
		});
	}
	if (data.rename) {
		const writes = 1 + copies.length;
		const writeMs = valueMs;
		t.count('editWrites', writes);
		const later = !!kit && w.secondary === 'later';
		// A background refresh submits its next copy only when the preceding
		// update finishes. Reads can therefore arrive between two updates.
		function submit(i: number) {
			const begin = t.lanes.reserve(2, t.now, writeMs);
			const done = begin + writeMs;
			// The drive follows every reservation. Keep the receipt and its
			// inspection stops sampled at commit, never at service start.
			writesInFlight.push({
				at: begin,
				until: done,
				pad: 2,
				diskLane: 0,
				op: 'write',
				key: i,
				stockKey: edited,
				version: 2,
				text: i ? 'Updating row ' + copies[i - 1] : 'Updating master ' + edited,
				batch: { index: i, total: writes },
			});
			t.at(done, () => {
				if (!i) owners.set(edited, 2);
				else rows.seed({ ...rows.primary.get(copies[i - 1])!, label: 2 });
				if (i < 2 || i === writes - 1) {
					const text = kit
						? i
							? 'Updated kit ' + copies[i - 1]
							: 'Changed tank ' + edited + ' master'
						: i
							? 'Updated copy ' + i
							: 'Changed shared name';
					t.mark(done, 2, 'write', i, text, 1, undefined, 2).completesService = true;
				}
				if (!later || !i) t.max('ack', done);
				if (kit && (later ? !i : i === writes - 1)) {
					const part = piece(kit.shared, edited, 2);
					const actual = piece(kit.shared, edited, owners.get(edited));
					t.count('pendingAtAck', writes - i - 1);
					const receipt = t.mark(
						done,
						0,
						'reply',
						edited,
						'Tank ' + edited + ' v2 confirmed at ' + done + ' ms · ' + (writes - i - 1) + ' copies pending',
						2,
					);
					// The update has its own promise. The read deadline applies
					// only to the later kit and list requests.
					Object.assign(receipt, inspectOrder([part], [actual]));
					receipt.request = requestSlip(0, 'Update', 'Blueprint', '· tank ' + edited, [part]);
					// Only the master and copies already written held up this receipt.
					receipt.diagnosis = {
						pad: 2,
						summary: 'Tank ' + edited + ' · ' + (i + 1) + (i ? ' writes × ' : ' write · ') + writeMs + ' ms',
					};
					t.sample('ack', receipt);
				}
				if (later && i + 1 < writes) submit(i + 1);
			});
		}
		if (later) submit(0);
		else for (let i = 0; i < writes; i++) submit(i);
		t.mark(
			0,
			1,
			'work',
			edited,
			(kit ? 'Replace tank ' + edited : 'Edit one name') +
				' · ' +
				writes +
				(writes === 1 ? ' write required' : ' writes required'),
			0,
		);
	}
	return (i: number, list: boolean): Read => {
		const id = data.rename ? data.rows - 1 - (i % data.rows) : i % data.rows;
		const requested = tagAt(tags, id);
		if (list) {
			const plan = rows.read({ field: 'owner', value: requested, order, limit: 5 });
			if (kit && kit.base !== undefined) {
				const part = kit.base;
				// Build the customer order from the independent catalog, not the query plan.
				const wanted: Piece[] = [];
				for (let k = data.rows - 1; k >= 0 && wanted.length < 5; k--)
					if (tagAt(tags, k) === requested) wanted.push(piece(part, k));
				const actual = plan.found.map((row) => piece(part, row.id, 1, w.index ? 'secondary' : 'primary'));
				return {
					work: 2 * plan.rows + 4,
					selection: { address: 'catalog · newest five', stamps: [{ part: kit.shared, key: requested }] },
					kit: { wanted, actual },
					text:
						'Tank ' +
						requested +
						' · ' +
						(w.index ? 'Index' : 'Scan') +
						' · ' +
						plan.rows +
						' rows checked · ' +
						actual.length +
						' newest cones',
				};
			}
			return {
				work: 2 * plan.rows + 4,
				correct: plan.found.length === Math.min(5, data.rows),
				text: 'Owner 1 · ' + plan.rows + ' rows examined · ' + plan.found.length + ' matches',
			};
		}
		const item = rows.primary.get(id)!;
		const fields = linked.get(id)?.join(',') ?? item.fields;
		const slots =
			w.shape === 'fixed' && w.columns
				? w.columns.length
				: w.shape === 'wide'
					? 6
					: fields
						? fields.split(',').length
						: 0;
		const fetches = 1 + Number(linked.has(id)) + Number(kit ? !!w.pickup : !item.label);
		return {
			work: rowMs * fetches + 4 * slots,
			// Item shape fixes the service cost. Its name can change while the request waits.
			inspect() {
				const row = rows.primary.get(id)!;
				if (kit) {
					const wanted = data.fields[id % data.fields.length].map((field) => piece(kit.parts[field], id));
					const actual = fields
						? fields
								.split(',')
								.map((field) => piece(kit.parts[field], row.id, 1, linked.has(id) ? 'secondary' : 'primary'))
						: [];
					if (kit.base !== undefined) {
						wanted.push(piece(kit.base, id));
						actual.push(piece(kit.base, row.id));
					}
					const master = w.pickup ? (owners.get(row.owner) ?? 0) : 0;
					const revision = Math.max(master, row.label);
					wanted.push(piece(kit.shared, requested, data.rename && requested === edited ? 2 : 1));
					const input = storedRow(id, actual, kit.shared, row.owner, row.label, linked.has(id));
					if (revision)
						actual.push(piece(kit.shared, row.owner, revision, master > row.label ? 'secondary' : 'primary'));
					const tank = 'tank ' + row.owner;
					const source =
						master > row.label
							? (row.label ? 'Row v' + row.label : 'Tag') + ' → master v' + master + pickupCost
							: row.label
								? 'Row v' + row.label + (master ? ' · same master' + pickupCost : '')
								: 'Tag only · missing';
					const work =
						fetches +
						(fetches === 1 ? ' row' : ' rows') +
						(slots ? ' · ' + slots + (slots === 1 ? ' slot' : ' slots') : '');
					return {
						kit: { wanted, actual },
						packageId: id,
						input,
						text: 'Kit ' + id + ' · ' + tank + ' · ' + source + ' · ' + work,
					};
				}
				const label = row.label || owners.get(row.owner);
				return {
					correct:
						fields === data.fields[id % data.fields.length].join(',') && label === (data.rename ? 2 : 1),
					text: 'Item ' + id + ' · ' + fetches + ' rows · ' + (fields || 'no specs') + ' · name v' + label,
				};
			},
		};
	};
}

/** Immutable query plans can be reused across a burst. Every request pays for its own work. */
export function readRequests(t: Trial, w: Wiring, q: Queries) {
	const writesInFlight: Mark[] = [];
	const items = q.fields && pages(t, w, q.fields, writesInFlight);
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
						if (q.bundle) {
							const order = piece(q.bundle.order, key);
							const stock = piece(q.bundle.stock, key);
							const reserved = piece(q.bundle.stock, key, 2);
							const batch = writeBatch([order, reserved], w.atomic, fault ? 1 : 2);
							const actual = [...batch.committed];
							if (actual.length < 2) actual.push(stock);
							if (batch.committed.length === 1) t.count('partial');
							return {
								work: 16 * batch.steps,
								rollback: fault,
								issue: (time) => requestSlip(time, 'Create', 'Package', 'Order ' + key, [order, reserved]),
								kit: { wanted: fault ? [stock] : [order, reserved], actual },
								text:
									'Order ' +
									key +
									(fault
										? ' · interrupted · ' +
											(batch.committed.length ? 'order saved without stock' : 'rolled back · original stock')
										: ' · saved with stock v2'),
							};
						}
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
			t.mark(
				at,
				controller,
				'work',
				key,
				'Request ' + (i + 1) + ' · ' + action,
				controller === 0 ? undefined : 0,
			);
			const operation = action === 'checkout' ? 'write' : 'read';
			if (start > at + 4) {
				const wait = t.mark(at + 4, pad, 'wait', key, 'Queued for ' + (start - at - 4) + ' ms', controller, start);
				wait.waitingFor = operation;
			}
			t.at(
				start,
				() => {
					const result = 'inspect' in plan ? plan.inspect() : plan;
					t.mark(start, pad, operation, key, result.text, controller, start + plan.work);
					const inspected =
						result.kit &&
						(result.kit.ordered ? inspectPage : inspectOrder)(
							result.kit.wanted,
							result.kit.actual,
							delay,
							200,
						);
					const correct = inspected?.slip.complete ?? result.correct ?? false;
					const detail = correct
						? 'Correct'
						: action === 'checkout'
							? 'Partial checkout'
							: action === 'owner'
								? 'Wrong list'
								: result.text;
					const delivery = t.mark(
						reply,
						0,
						correct || (result.page && controller === 1) ? 'reply' : 'drop',
						key,
						'Request ' + (i + 1) + ' · ' + action + ' · ' + detail + ' · ' + delay + ' ms',
						pad,
					);
					if (inspected) {
						Object.assign(delivery, inspected);
						if (result.issue) delivery.request = result.issue(at);
						else if (result.selection)
							delivery.request = {
								at,
								operation: 'Read',
								object: 'Blueprint',
								address: result.selection.address,
								order: { actual: [], wanted: [], wells: result.selection.stamps.map(referenceWell) },
							};
						else if (result.packageId !== undefined)
							delivery.request = requestSlip(at, 'Read', 'Package', String(result.packageId));
						if (result.rollback) delivery.stage = 'Ledger';
						if (result.kit?.ordered && action === 'history') t.sample('size', delivery);
						delivery.input = result.input;
						delivery.text =
							result.text +
							((result.issue || result.selection) && start > at + 4
								? ' · waited ' + (start - at - 4) + ' ms'
								: '') +
							' · ' +
							delay +
							' ms';
						t.count('stale', inspected.stale.length);
						if (result.packageId !== undefined && inspected.stale.length) {
							const { wanted, actual } = inspected.order.wells[inspected.stale[0]];
							if (actual && wanted && actual.part === q.fields?.kit?.shared) {
								delivery.diagnosis = {
									pad,
									summary: 'Tank ' + actual.key + ' · Copy v' + actual.revision + ' · need v' + wanted.revision,
								};
								t.sample('stale', delivery);
							}
						}
						if (inspected.slip.complete && inspected.slip.late && result.packageId !== undefined) {
							const queued = start - at - 4;
							delivery.diagnosis = {
								pad,
								summary: 'Kit ' + result.packageId + ' · ' +
									(queued > 0 ? queued + ' ms queued · ' : '') + delay + ' ms total',
							};
						}
					}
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
					t.count('correct', Number(correct));
					t.max('latency', delay);
					t.count('timely', Number(correct && delay <= 200));
					if (q.fields?.kit) {
						t.count(action + 'Offered');
						t.count(action + 'Timely', Number(correct && delay <= 200));
					}
				},
				'sample',
			);
		});
	}
	return writesInFlight;
}
