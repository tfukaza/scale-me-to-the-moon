import { Log } from '../../game/resources/log';
import { inspectOrder, piece, requestSlip, type RequestSlip } from '../../game/resources/order';
import { RowStore } from '../../game/resources/rows';
import { messageHopMs as hop } from '../../game/traffic';
import type { Trial, Wiring } from './records-core';
import type { Mark } from './types';

export interface Updates {
	op: 'replay';
	down: number;
	up: number;
	events: readonly { at: number; id: number; version: number; part?: number }[];
	kit?: { at: number; id: number; version: number; part: number; deadline: number };
}

interface ReceiptEntry {
	id: number;
	at: number;
	event: Updates['events'][number];
	request?: RequestSlip;
	consumed: boolean;
}

type LogAction = NonNullable<Mark['log']>['action'];
// Both existing 20 ms reservations include the two fiber hops.
const service = 20;

export function replay(t: Trial, w: Wiring, data: Updates) {
	const log = new Log<ReceiptEntry>(w.retention);
	const kit = data.kit;
	const index = new RowStore<{ id: number; version: number; part: number }>({
		id: 'id',
		group: 'id',
		order: [],
		buckets: 1,
	});
	let serial = 0;
	let missing: Mark | undefined;
	// Retain the payloads needed to explain entries displaced by a full
	// partition. Only the shared Log decides which receipts remain.
	const entries = new Map<number, ReceiptEntry>();
	// Each append is a different receipt even when both presses publish
	// the same blueprint revision. The blueprint still selects its partition.
	const retained = () => log.retainedIds().sort((a, b) => a - b);
	function stamp(m: Mark, entry: ReceiptEntry, action: LogAction, ids: number[]) {
		const slot = ids.indexOf(entry.id);
		if (action === 'expire') {
			ids.splice(slot, 1);
			entries.delete(entry.id);
		}
		m.deliveryId = entry.id;
		m.version = entry.event.version;
		m.log = { action, entry: entry.id, slot, retained: ids.length };
		if (kit && !entry.consumed && (action === 'skip' || action === 'expire')) {
			const e = entry.event;
			if (e.id === kit.id && e.version === kit.version && (e.part ?? 0) === kit.part) missing = m;
		}
	}
	function insert(entry: ReceiptEntry) {
		const { id, version, part = 0 } = entry.event;
		const duplicate = index.primary.get(id)?.version === version;
		const skip = w.dedup && duplicate;
		const text = skip ? 'Already indexed v' + version : 'Search now returns v' + version;
		const saved = t.mark(t.now, 3, skip ? 'read' : 'write', id, text, 2, undefined, version);
		saved.deliveryId = entry.id;
		saved.stockKey = id;
		saved.departed = t.now - hop;
		if (skip) {
			t.count('unchanged');
			return;
		}
		index.seed({ id, version, part });
		t.count('writes');
		t.metrics.set('version', version);
		if (duplicate) {
			saved.diagnosis = { pad: 3, summary: 'Blueprint ' + id + ' · wrote v' + version + ' again' };
			t.sample('writes', saved);
		}
		if (entry.request) {
			const row = index.primary.get(id)!;
			saved.stage = 'Stored';
			saved.request = entry.request;
			Object.assign(saved, inspectOrder(entry.request.order.actual, [piece(row.part, row.id, row.version)]));
		}
	}
	function consume(skip: boolean) {
		const ids = retained();
		log.consume('history', Infinity, (entry) => {
			const { id, version } = entry.event;
			if (skip) {
				t.count('skipped');
				const tail = t.mark(t.now, 2, 'work', id, 'Tail skipped receipt #' + entry.id + ' · v' + version);
				stamp(tail, entry, 'skip', ids);
				return true;
			}
			entry.consumed = true;
			const start = t.lanes.reserve(3, t.now, service);
			const wait =
				start > t.now
					? t.mark(t.now + hop, 2, 'wait', id, 'Index busy · ' + (start - t.now) + ' ms', 1, start + hop)
					: undefined;
			const work = t.mark(
				start + hop,
				2,
				'work',
				id,
				'Index receipt #' + entry.id + ' · v' + version,
				wait ? undefined : 1,
				start + service - hop,
				version,
			);
			work.workerSlot = 0;
			work.deliveryId = entry.id;
			const pickup = wait ?? work;
			pickup.departed = t.now;
			stamp(pickup, entry, 'pickup', ids);
			t.at(start + service, () => insert(entry));
			return true;
		});
	}
	t.at(data.down, () => t.mark(t.now, 2, 'off', 0, 'Reader offline', undefined, data.up));
	// Settle the outage before admitting events exactly at reconnect.
	// Otherwise a fresh append consumes the backlog ahead of expiry or tail.
	t.at(data.up, () => {
		const ids = retained();
		log.expire(t.now, (entry) => {
			t.count('expired');
			const age = (t.now - entry.at) / 1000;
			const expired = t.mark(
				t.now,
				1,
				'work',
				entry.event.id,
				'Receipt #' + entry.id + ' expired · ' + age + ' s old',
			);
			stamp(expired, entry, 'expire', ids);
		});
		const count = log.snapshot().retained;
		t.count('retained', count);
		const reconnect = t.mark(t.now, 2, 'work', 0, 'Reconnected · ' + count + ' retained');
		reconnect.diagnosis = { pad: 1, summary: count + ' retained at reconnect' };
		t.sample('retained', reconnect);
		consume(!w.resume);
	});
	for (const event of data.events) {
		t.at(event.at, () => {
			const entry: ReceiptEntry = { id: ++serial, event, at: event.at, consumed: false };
			log.append(entry, event.id);
			const ids = retained();
			if (ids.length <= entries.size) {
				const remaining = new Set(ids);
				for (const old of entries.values()) {
					if (remaining.has(old.id)) continue;
					const lost = t.mark(t.now, 1, 'work', old.event.id, 'Partition full · lost receipt #' + old.id);
					stamp(lost, old, 'expire', [...entries.keys()]);
				}
			}
			entries.set(entry.id, entry);
			const m = t.mark(t.now, 1, 'write', event.id, 'Receipt #' + entry.id + ' · v' + event.version, 0);
			stamp(m, entry, 'append', ids);
			if (kit) {
				// Event times are Kafka admissions. A receipt at zero is preloaded.
				const sent = Math.max(0, t.now - hop);
				const payload = piece(event.part ?? 0, event.id, event.version);
				entry.request = requestSlip(sent, 'Create', 'Receipt', String(entry.id), [payload]);
				m.departed = sent;
				m.request = entry.request;
				m.order = entry.request.order;
				m.stage = 'Ledger';
			}
			if (event.at < data.down || event.at >= data.up) consume(false);
		});
	}
	if (!kit) return;
	t.at(kit.at, () => {
		const start = t.lanes.reserve(3, t.now, service);
		const request = requestSlip(kit.at, 'Read', 'Blueprint', String(kit.id));
		const queued = start > kit.at;
		if (queued)
			t.mark(kit.at + hop, 3, 'wait', kit.id, 'Waiting for Search', 0, start + hop).waitingFor = 'read';
		t.at(
			start,
			() => {
				const row = index.primary.get(kit.id);
				const read = t.mark(
					start + hop,
					3,
					'read',
					kit.id,
					'Look up blueprint ' + kit.id,
					queued ? undefined : 0,
					start + service - hop,
					row?.version,
				);
				// A missing row is an empty result, never a fabricated v1.
				read.stockKey = kit.id;
				read.shelf = [...index.primary.values()].slice(-2).map((r) => ({ key: r.id, version: r.version }));
				const wanted = piece(kit.part, kit.id, kit.version);
				const actual = row ? [piece(row.part, row.id, row.version)] : [];
				const end = start + service;
				const check = inspectOrder([wanted], actual, end - kit.at, kit.deadline - kit.at);
				const delivered = check.slip.complete && !check.slip.late;
				t.count('delivered', Number(delivered));
				const writes = t.metrics.get('writes') ?? 0;
				const text =
					'Blueprint ' +
					kit.id +
					(row ? ' · v' + row.version : ' · missing') +
					' · ' +
					writes +
					(writes === 1 ? ' index write' : ' index writes');
				const reply = t.mark(end, 0, 'reply', kit.id, text, 3, undefined, row?.version);
				reply.request = request;
				Object.assign(reply, check);
				if (!delivered) {
					const reason = !check.slip.complete && missing ? missing : reply;
					const late = check.slip.complete && check.slip.lateByMs;
					reason.diagnosis = {
						pad: reason === reply ? 3 : reason.pad,
						summary: late ? 'Search · ' + late + ' ms late' : reason.text,
					};
					t.sample('delivered', reason);
				}
			},
			'sample',
		);
	});
}
