import { inspectOrder, piece, requestSlip } from '../../game/resources/order';
import { fill, lookup } from '../../game/resources/cache';
import { messageHopMs } from '../../game/traffic';
import { LockReservations } from '../../game/resources/locks';
import { RowStore } from '../../game/resources/rows';
import { storedRow, tagAt, Trial, valueMs, type Tags, type Wiring } from './records-core';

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
			const embedded = kit?.tank && w.copy ? 1 : 0;
			let secondary = false;
			storage.write(
				{ id, group, part: kit?.part ?? 0, embedded },
				w.secondary === 'later',
				(_, units, finish) => {
					// Only the primary row carries the component. An index stores its tag.
					const clone = !secondary && embedded ? valueMs : 0;
					const cost = input.unit * units + clone;
					const start = t.lanes.reserve(2, t.now, cost);
					t.mark(
						start,
						2,
						secondary ? 'copy' : 'write',
						id,
						(secondary ? 'Group entry ' : 'Primary key ') +
							id +
							(clone ? ' + embedded tank' : '') +
							' · ' +
							cost +
							' ms',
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
						t.max('ack', elapsed, receipt);
						// A receiver can observe a late or incomplete list. The
						// responsible control is the receipt gate or storage.
						if (family !== undefined && !storage.secondary) {
							receipt.diagnosis = { pad: 2, summary: receipt.text };
							t.sample('indexed', receipt);
							t.sample('listed', receipt);
						} else if (kit.atSave && !listed) {
							receipt.diagnosis = { pad: 1, summary: receipt.text };
							t.sample('listed', receipt);
						} else if (order.slip.late) {
							const waited = family !== undefined && listed && w.secondary === 'together';
							receipt.diagnosis = { pad: waited ? 1 : 2, summary: receipt.text };
						}
						return;
					}
					t.max('ack', elapsed);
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

export { replay, type Updates } from './records-replay';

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
		function ship(value: number, hit: boolean, done: number) {
			const pad = hit ? 3 : 2;
			const inspected =
				kit &&
				inspectOrder(
					[piece(kit.part, key, expected)],
					[piece(kit.part, key, value, hit ? 'cache' : 'primary')],
					done + messageHopMs - at,
					200,
				);
			const current = inspected?.slip.complete ?? value === expected;
			t.count('fresh', Number(current));
			const shipment = t.mark(
				done + messageHopMs,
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
					text: 'Lot ' + key + ' · ' + saved + ' at ' + t.now + ' ms',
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
		}
		function fetchPrice() {
			// Snapshot reads of distinct lots can overlap. Repeated demand for
			// the same row contends even when it comes from concurrent misses.
			const arrival = t.now;
			t.service(key, arrival, valueMs, (begin, done) => {
				const seen = ledger.get(key) ?? input.initial;
				const value = seen.value;
				t.count('fetches');
				const read = t.mark(
					begin,
					2,
					'read',
					key,
					'Key ' + key + ' · storage read · ' + value,
					w.cache ? 3 : 1,
					done,
					edition(value),
				);
				read.arrived = arrival;
				if (!w.cache) return ship(value, false, done);
				t.at(done, () =>
					t.cacheVisit(key, 'fill', (_, from) => {
						// Eviction removes a stored copy, not an outstanding read.
						// A fill publishes the snapshot fetched, even if a bid raced it.
						fill(copies, key, { value, expires: t.now + 6000 }, t.now, 16);
						const copy = t.mark(
							t.now,
							3,
							'copy',
							key,
							'Cached key ' + key + ' · ' + value,
							from,
							undefined,
							edition(value),
						);
						copy.shelf = rack();
						ship(value, false, t.now);
						return copy;
					}),
				);
			});
		}
		if (!w.cache) t.at(at, fetchPrice);
		else
			t.at(
				at,
				() => {
					t.cacheVisit(key, 'lookup', (end, from) => {
						const hit = lookup(copies, key, t.now);
						const read = t.mark(
							t.now,
							3,
							'read',
							key,
							'Key ' + key + (hit ? ' · cache hit · ' + hit.value : ' · cache miss'),
							from,
							end,
							hit ? edition(hit.value) : undefined,
						);
						read.shelf = rack();
						if (hit) ship(hit.value, true, end);
						else t.at(end, fetchPrice);
						return read;
					});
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
					if (verdict === 'accepted' && w.invalidate && copies.has(key))
						t.cacheVisit(key, 'purge', (_, from) => {
							copies.delete(key);
							const purge = t.mark(t.now, 3, 'work', key, 'Commit evicted key ' + key, from);
							purge.purge = true;
							purge.shelf = rack();
							return purge;
						});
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
