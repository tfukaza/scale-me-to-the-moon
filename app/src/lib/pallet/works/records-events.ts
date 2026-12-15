import { inspectOrder, piece, requestSlip } from '../../game/resources/order';
import { fill, lookup } from '../../game/resources/cache';
import { messageHopMs } from '../../game/traffic';
import { LockReservations } from '../../game/resources/locks';
import { Log } from '../../game/resources/log';
import { RowStore } from '../../game/resources/rows';
import { storedRow, tagAt, Trial, type Tags, type Wiring } from './records-core';

export interface Inserts {
	op: 'insert';
	total: number;
	existing: number;
	gap: number;
	unit: number;
	kit?: {
		part: number;
		group?: number;
		atSave?: boolean;
		deadline: number;
		tank?: { part: number; tags: Tags };
	};
}

/** The acknowledgement callback sees exactly the rows visible at that simulated instant. */
export function insertRows(t: Trial, w: Wiring, input: Inserts) {
	const kit = input.kit;
	type Row = { id: number; group: number; part: number; embedded: number };
	const storage = new RowStore<Row>(
		{ id: 'id', group: 'id', buckets: 1, order: [] },
		w.index
			? { id: 'id', group: 'group', buckets: 1, order: [{ field: 'id', descending: true }] }
			: undefined,
	);
	for (let id = 0; id < input.existing; id++)
		storage.seed({ id, group: id % 10, part: kit?.part ?? 0, embedded: 0 });
	for (let k = 0; k < input.total; k++) {
		const id = k + input.existing;
		const at = k * input.gap;
		t.at(at, () => {
			const group = kit?.tank ? tagAt(kit.tank.tags, id) : 0;
			const family = kit?.group;
			const tag = kit?.tank
				? 'Tank ' + group
				: family !== undefined
					? 'Family ' + (group + 1)
					: 'Group ' + group;
			const request = kit && requestSlip(at, 'Create', 'Blueprint', id + ' · ' + tag, [piece(kit.part, id)]);
			const lookupList = () =>
				storage.secondary?.read({
					field: 'group',
					value: group,
					order: [{ field: 'id', descending: true }],
					limit: family === undefined ? 1 : 3,
				}).found;
			function snapshot(rows: readonly Row[] | undefined) {
				if (family === undefined || !rows) return;
				const parts = rows.map((r) => piece(family, r.id, 1, 'secondary'));
				return {
					label: 'Family list',
					text: 'Newest codes · ' + (t.now - at) + ' ms after submission',
					order: inspectOrder(parts, parts).order,
				};
			}
			t.mark(at, 1, 'work', id, 'New row ' + id + ' · ' + tag, 0);
			let secondary = false;
			storage.write(
				{ id, group, part: kit?.part ?? 0, embedded: kit?.tank && w.copy ? 1 : 0 },
				w.secondary === 'later',
				(_, units, finish) => {
					const cost = input.unit * units;
					const start = t.lanes.reserve(2, t.now, cost);
					t.mark(
						start,
						2,
						secondary ? 'copy' : 'write',
						id,
						(secondary ? 'Group entry ' : 'Primary key ') + id + ' · ' + cost + ' ms',
						1,
						start + cost,
					);
					secondary = true;
					t.at(start + cost, () => {
						finish();
						const row = storage.secondary?.get(id);
						if (row && kit?.group !== undefined) {
							const wanted = [piece(kit.part, id), piece(kit.group, id)];
							const actual = [piece(row.part, row.id), piece(kit.group, row.id, 1, 'secondary')];
							const result = inspectOrder(wanted, actual);
							t.count('indexed', Number(result.slip.complete));
							const entry = t.mark(
								t.now,
								2,
								'copy',
								id,
								'Code ' + id + ' listed at ' + (t.now - at) + ' ms · family fins ready',
							);
							Object.assign(entry, result);
							entry.request = request;
							entry.input = snapshot(lookupList());
						} else if (row) {
							t.count('indexed');
							t.mark(t.now, 2, 'copy', id, tag + ' now contains key ' + id);
						}
					});
				},
				() => {
					const row = storage.primary.get(id);
					const direct = row?.id === id;
					const list = lookupList();
					const entry = list?.[0];
					const listed = entry?.id === id;
					const elapsed = t.now - at;
					t.max('ack', elapsed);
					if (kit) {
						const wanted = [piece(kit.part, id)];
						const actual = row ? [piece(row.part, row.id)] : [];
						const found = inspectOrder(wanted, actual);
						t.count('direct', Number(found.slip.complete));
						if (kit.group !== undefined && kit.atSave) {
							wanted.push(piece(kit.group, id));
							if (entry?.id === id) actual.push(piece(kit.group, entry.id, 1, 'secondary'));
						}
						const order = inspectOrder(wanted, actual, elapsed, kit.deadline);
						t.count('listed', Number(kit.atSave ? order.slip.complete : listed));
						const label = kit.group !== undefined ? 'Code ' + id : 'Blueprint ' + id;
						const status = w.index
							? listed
								? ' · listed'
								: ' · list pending'
							: kit.tank
								? ' · no tank index'
								: ' · no family index';
						const receipt = t.mark(t.now, 0, 'reply', id, label + ' · ' + elapsed + ' ms' + status, 2);
						Object.assign(receipt, order);
						receipt.request = request;
						receipt.input = snapshot(list);
						if (kit.tank && row) {
							receipt.input = storedRow(id, actual, kit.tank.part, row.group, row.embedded);
							receipt.text += ' · ' + tag;
						}
						return;
					}
					t.count('direct', Number(direct));
					t.count('listed', Number(listed));
					t.mark(
						t.now,
						0,
						'reply',
						id,
						'Saved in ' +
							elapsed +
							' ms · ' +
							(direct ? 'key visible' : 'key missing') +
							(w.index ? (listed ? ' · listed' : ' · list behind') : ''),
						2,
					);
				},
				() => {},
			);
		});
	}
}

export interface Updates {
	op: 'replay';
	down: number;
	up: number;
	events: readonly { at: number; id: number; version: number; part?: number }[];
	kit?: { at: number; id: number; version: number; part: number; deadline: number };
}

export function replay(t: Trial, w: Wiring, data: Updates) {
	const log = new Log<Updates['events'][number]>(w.retention);
	const kit = data.kit;
	const index = new RowStore<{ id: number; version: number; part: number }>({
		id: 'id',
		group: 'id',
		order: [],
		buckets: 1,
	});
	const consume = (skip: boolean) => {
		log.consume('history', Infinity, (event) => {
			const { id, version } = event;
			if (skip) {
				t.count('skipped');
				t.mark(t.now, 2, 'drop', id, 'Resume at tail · skipped v' + version, 1, undefined, version);
				return true;
			}
			const start = t.lanes.reserve(3, t.now, 20);
			t.mark(
				t.now,
				2,
				'read',
				id,
				'Read event from ' + event.at + ' ms · v' + version,
				1,
				undefined,
				version,
			);
			t.at(start + 20, () => {
				if (w.dedup && index.primary.get(id)?.version === version) {
					t.mark(t.now, 3, 'read', id, 'Already indexed v' + version, 2, undefined, version);
					return;
				}
				index.seed({ id, version, part: event.part ?? 0 });
				t.count('writes');
				t.metrics.set('version', index.primary.get(id)!.version);
				const saved = t.mark(t.now, 3, 'write', id, 'Search now returns v' + version, 2, undefined, version);
				if (kit) {
					const dispatched = piece(event.part ?? 0, id, version);
					const row = index.primary.get(id)!;
					saved.stage = 'Stored';
					saved.request = requestSlip(event.at, 'Update', 'Blueprint', String(id), [dispatched]);
					Object.assign(saved, inspectOrder([dispatched], [piece(row.part, row.id, row.version)]));
				}
			});
			return true;
		});
	};
	t.at(data.down, () => t.mark(t.now, 2, 'off', 0, 'Reader offline', undefined, data.up));
	for (const event of data.events)
		t.at(event.at, () => {
			log.append(event, event.id);
			t.mark(t.now, 1, 'write', event.id, 'Appended v' + event.version, 0, undefined, event.version);
			if (event.at < data.down || event.at >= data.up) consume(false);
		});
	t.at(data.up, () => {
		log.expire(t.now, (r) => {
			t.count('expired');
			t.mark(t.now, 1, 'drop', r.id, 'Expired entry from ' + r.at + ' ms');
		});
		const retained = log.snapshot().retained;
		t.count('retained', retained);
		t.mark(t.now, 2, 'work', 0, 'Reconnected · ' + retained + ' retained');
		consume(!w.resume);
	});
	if (kit) {
		t.at(kit.at, () => {
			const start = t.lanes.reserve(3, t.now, 20);
			const request = requestSlip(kit.at, 'Read', 'Blueprint', String(kit.id));
			t.mark(start, 3, 'read', kit.id, 'Look up blueprint ' + kit.id, 0, start + 20);
			t.at(
				start,
				() => {
					const row = index.primary.get(kit.id);
					const wanted = piece(kit.part, kit.id, kit.version);
					const actual = row ? [piece(row.part, row.id, row.version)] : [];
					const check = inspectOrder([wanted], actual, start + 20 - kit.at, kit.deadline - kit.at);
					t.count('delivered', Number(check.slip.complete && !check.slip.late));
					const reply = t.mark(
						start + 20,
						0,
						'reply',
						kit.id,
						'Blueprint ' +
							kit.id +
							(row ? ' · v' + row.version : ' · missing') +
							' · ' +
							(t.metrics.get('writes') ?? 0) +
							' index writes',
						3,
					);
					Object.assign(reply, check);
					reply.request = request;
				},
				'sample',
			);
		});
	}
}

type Verdict = 'accepted' | 'outbid' | 'closed' | 'busy' | 'invalid';
interface Entry {
	owner: number;
	value: number;
	expires: number;
	sold?: boolean;
}
interface Change {
	at: number;
	key: number;
	actor: number;
	value: number;
	action: 'hold' | 'buy' | 'raise';
	expect: Verdict;
}
export interface Changes {
	op: 'guard';
	kit?: { part: number; receipt: number };
	initial: Entry;
	lease: number;
	changes: readonly Change[];
	reads?: readonly { at: number; key: number; expected: number }[];
	final: readonly { key: number; owner: number; value: number; sold?: boolean }[];
}

/** Compare the record visible at the configured boundary, then publish all fields in one commit. */
function predicate(w: Wiring, request: Change, row: Entry, when: number): Verdict {
	const expired = w.clock && when >= row.expires;
	switch (request.action) {
		case 'raise':
			return expired ? 'closed' : request.value > row.value ? 'accepted' : 'outbid';
		case 'hold':
			return row.sold || (row.owner && !expired) ? 'busy' : 'accepted';
		case 'buy':
			return row.sold || expired || !row.owner || (w.token && row.value !== request.value)
				? 'invalid'
				: 'accepted';
	}
}

export function conditional(t: Trial, w: Wiring, input: Changes) {
	const kit = input.kit;
	const locks = new LockReservations();
	const ledger = new Map<number, Entry>();
	const copies = new Map<number, { value: number; expires: number }>();
	// The open rack shows the last two touches. The cache itself can hold more.
	const edition = (price: number) => (price === input.initial.value ? 1 : 2);
	const rack = () =>
		Array.from(copies, ([key, row]) => ({ key: key % 3, version: edition(row.value) })).slice(-2);
	for (const { at, key, expected } of input.reads ?? []) {
		t.at(
			at,
			() => {
				const hit = w.cache ? lookup(copies, key, at) : undefined;
				const value = hit?.value ?? (ledger.get(key) ?? input.initial).value;
				const pad = hit ? 3 : 2;
				const read = t.mark(
					at,
					pad,
					'read',
					key,
					'Key ' + key + ' · ' + (hit ? 'cache hit' : 'storage read') + ' · ' + value,
					1,
					undefined,
					edition(value),
				);
				if (hit) read.shelf = rack();
				if (!hit) {
					t.count('fetches');
					if (w.cache) {
						fill(copies, key, { value, expires: at + 6000 }, at, 16);
						t.mark(
							at,
							3,
							'copy',
							key,
							'Cached key ' + key + ' · ' + value,
							2,
							undefined,
							edition(value),
						).shelf = rack();
					}
				}
				const inspected =
					kit &&
					inspectOrder(
						[piece(kit.part, key, expected)],
						[piece(kit.part, key, value, hit ? 'cache' : 'primary')],
					);
				const current = inspected?.slip.complete ?? value === expected;
				t.count('fresh', Number(current));
				const shipment = t.mark(
					at + messageHopMs,
					0,
					current ? 'reply' : 'drop',
					key,
					'Key ' + key + ' · returned ' + value + (current ? '' : ' · expected ' + expected),
					pad,
				);
				if (inspected && kit) {
					Object.assign(shipment, inspected);
					shipment.request = requestSlip(at, 'Read', 'Receipt', 'Lot ' + key);
					if (!hit && (t.metrics.get('fetches') ?? 0) > 1) t.sample('fetches', shipment);
					const saved = (ledger.get(key) ?? input.initial).value;
					const price = piece(kit.part, key, saved);
					shipment.input = {
						label: 'Bid book',
						text: 'Lot ' + key + ' · ' + saved + ' at ' + at + ' ms',
						order: inspectOrder([price], [price]).order,
					};
					shipment.text =
						'Lot ' +
						key +
						' · ' +
						(hit ? 'Redis' : 'PostgreSQL') +
						' returned ' +
						value +
						(current ? '' : ' · expected ' + expected);
				}
			},
			'sample',
		);
	}
	let end = 0;
	for (const [i, request] of input.changes.entries()) {
		const { at, key, actor, value } = request;
		const lock = w.lock === 'all' ? 0 : w.lock === 'key' ? key : w.lock === 'actor' ? actor : i;
		const finish = locks.reserve(String(lock), at, 36, Infinity)!;
		end = Math.max(end, finish);
		const start = finish - 36;
		t.mark(at, 1, 'work', key, request.action + ' ' + value + ' · actor ' + actor + ' · key ' + key, 0);
		if (start > at)
			t.mark(at, 1, 'wait', key, 'Group ' + lock + ' busy for ' + (start - at) + ' ms', undefined, start);
		// Read after commits that release the same lock at this instant.
		t.at(
			start,
			() => {
				const seen = ledger.get(key) ?? input.initial;
				const staleBid = request.action === 'raise' && value <= seen.value;
				const reply = (answer: Verdict) => {
					const delay = t.now - at;
					const inspected =
						kit &&
						inspectOrder(
							[piece(kit.receipt, key + ' · ' + request.expect)],
							[piece(kit.receipt, key + ' · ' + answer)],
							delay,
							200,
						);
					const correct = inspected?.slip.complete ?? answer === request.expect;
					t.count('errors', Number(!correct));
					t.count('timely', Number(correct && delay <= 200));
					const slip = t.mark(
						t.now,
						0,
						correct ? 'reply' : 'drop',
						key,
						'Actor ' +
							actor +
							' · ' +
							answer +
							' in ' +
							delay +
							' ms' +
							(correct ? '' : ' · expected ' + request.expect),
						staleBid ? 1 : 2,
					);
					if (inspected && kit) {
						Object.assign(slip, inspected);
						slip.request = requestSlip(at, 'Update', 'Receipt', 'Lot ' + key + ' · bidder ' + actor, [
							piece(kit.part, key, value),
						]);
						const snapshot = piece(kit.part, key, seen.value);
						slip.input = {
							label: 'At pickup',
							text: 'Lot ' + key + ' · ' + seen.value + ' at ' + start + ' ms · bid ' + value,
							order: inspectOrder([snapshot], [snapshot]).order,
						};
						slip.text =
							'Lot ' +
							key +
							' · bid ' +
							value +
							' · ' +
							answer +
							' at ' +
							t.now +
							' ms' +
							(correct ? '' : ' · expected ' + request.expect);
						if (answer === 'outbid') {
							if (staleBid) slip.text += ' · saw ' + seen.value + ' · skipped DB check';
							else {
								slip.text +=
									' · saw ' +
									seen.value +
									' at pickup · DB checked against ' +
									(ledger.get(key) ?? input.initial).value;
								t.sample('checks', slip);
							}
						}
					}
				};
				t.mark(start, 1, 'read', key, 'Key ' + key + ' · saw ' + seen.value + ' at ' + start + ' ms');
				if (staleBid) {
					t.at(start + 4, () => reply('outbid'));
					return;
				}
				t.count('checks');
				t.at(finish, () => {
					const current = ledger.get(key) ?? input.initial;
					// A price update always compares the stored amount at commit. The deadline is independent.
					const row = w.commit || request.action === 'raise' ? current : seen;
					const verdict = predicate(w, request, row, w.commit ? finish : start);
					if (verdict === 'accepted') {
						ledger.set(key, {
							owner: actor,
							value,
							sold: request.action === 'buy',
							expires: request.action === 'hold' ? finish + input.lease : current.expires,
						});
					}
					const saved = ledger.get(key) ?? input.initial;
					t.mark(
						finish,
						2,
						verdict === 'accepted' ? 'write' : 'read',
						key,
						'Key ' +
							key +
							' · owner ' +
							saved.owner +
							' · value ' +
							saved.value +
							' · expiry ' +
							saved.expires,
						1,
					);
					if (verdict === 'accepted' && w.invalidate && copies.delete(key)) {
						const purge = t.mark(finish, 3, 'work', key, 'Commit evicted key ' + key, 2);
						purge.purge = true;
						purge.shelf = rack();
					}
					reply(verdict);
				});
			},
			'sample',
		);
	}
	// Verify every expected row after the last queued decision, independently of replies.
	t.at(end + 1, () => {
		for (const expected of input.final) {
			const r = ledger.get(expected.key) ?? input.initial;
			const correct =
				r.owner === expected.owner && r.value === expected.value && !!r.sold === !!expected.sold;
			t.count('wrong', Number(!correct));
			if (!correct)
				t.mark(
					t.now,
					2,
					'drop',
					expected.key,
					'Readback · owner ' + r.owner + ', expected ' + expected.owner,
				);
		}
	});
}
