import { AIWorkload, type WorkObserver, type StoredAnswer } from '../../campaign/ai-workload';
import { equipment } from '../../campaign/equipment';
import type { Target } from '../../campaign/runtime';
import { live } from '../../game/resources/cache';
import { inspectOrder, piece, requestSlip, type Piece } from '../../game/resources/order';
import type { Orders, StationSettings } from './staff-ai';
import { accessProgram, accessPath, type AccessLayout } from './access-layout';
import type { StreamTicket } from './stream-trace';
import { Dock } from './staff-ai-trace';
import type { Fitted, Mark } from './types';

const docs = ['Cone specs', 'Fin draft', 'Nozzle limit', 'Capsule guide'];
const firstToken = 'First token p95 (ms)';
const packs = (stamp: Piece, amount: number) => Array.from({ length: amount }, () => ({ ...stamp }));
const units = (part: number) => (part === 4 ? 20 : 24);

/** Show the two most recently handled answers, never request serials. The
 * observer reports hit/miss at admission and publishes a fill at completion.
 * In particular, reading an answer does not renew its expiry. */
function answerShelf(marks: readonly Mark[], observations: ReadonlyMap<Mark, StoredAnswer>) {
	const visible = new Map<number, StoredAnswer>();
	for (const m of marks) {
		if (m.pad !== 3 || m.stockKey === undefined) continue;
		const key = m.stockKey;
		const row = observations.get(m);
		if (m.purge) visible.delete(key);
		else if (row && (m.op === 'copy' || visible.get(key) === row)) {
			visible.delete(key);
			visible.set(key, row);
		}
		const rows = [];
		for (const item of visible.values())
			if (live(item.expires, m.at) && (m.op !== 'read' || !row || item.key !== key)) rows.push(item);
		// A stored answer selected at admission can still be on the arm
		// after expiry. Its actual lifetime in the cache never changes.
		if (m.op === 'read' && row) rows.push({ ...row, expires: Math.max(row.expires, m.until ?? m.at) });
		m.shelf = rows.slice(-2);
		if (m.op === 'read') m.cacheSlot = row ? m.shelf.length - 1 : -1;
	}
}

export function runOrders(
	load: Orders,
	s: StationSettings,
	goals: readonly Target[],
	seed: number,
	layout?: AccessLayout,
) {
	const { change, orders } = load;
	const search = load.kind === 'search';
	const cache = !!layout?.clone;
	const observations = new Map<Mark, StoredAnswer>();
	const duration = 12000;
	const dock = new Dock(duration);
	const writer = 2;
	const fitted: Fitted[] = search
		? [{}, {}, {}, { offline: !cache }, { offline: !s.log, retainedLog: true }, { offline: !s.index }]
		: [{}, {}, {}, { tier: s.slots, installedSlots: s.slots }, {}, { tier: s.spare, installedSlots: s.spare, offline: !s.spare }];
	const lease =
		equipment.app.price +
		(search
			? equipment.db.price +
				Number(cache) * equipment.cache.price +
				Number(s.index) * equipment.index.price +
				Number(s.log) * equipment.log.price
			: (s.slots + s.spare) * equipment.worker.price);
	const slots = [...Array<string>(s.slots).fill('3'), ...Array<string>(s.spare).fill('5')];
	const requests = orders.map(({ at, stamp, amount }) => ({
		at,
		key: Number(stamp.key),
		label: docs[stamp.part] ?? 'Summary',
		archive: stamp.part === 4,
		output: amount * units(stamp.part),
	}));
	const reads = new Map<
		number,
		{ revoked: boolean; denied: boolean; cached: boolean; revision: number; current: number }
	>();
	const blocked = new Map<number, Mark>();
	const tickets = new Map<number, StreamTicket>();
	const trace: WorkObserver = {
		lost(worker) {
			const pad = Number(worker);
			const healthy = fitted[pad].tier! - 1;
			fitted[pad] = { ...fitted[pad], tier: healthy, offline: healthy === 0 };
			dock.mark({
				pad,
				at: 0,
				key: 0,
				op: healthy ? 'work' : 'off',
				text: 'GPU ' + (pad === 3 ? 'A' : 'B') + ' lost one slot · ' + healthy + ' still available',
			});
		},
		arrive(i, at) {
			const { stamp, amount } = orders[i],
				key = i + 1;
			const label = search
				? docs[stamp.part]
				: '#' + key + ' · ' + (stamp.part === 4 ? amount + ' tanks' : '1 cone');
			const slip = requestSlip(at, 'Read', search ? 'Blueprint' : 'Package', label, [stamp]);
			dock.offer(key, slip, label + ' requested');
			if (!search) {
				tickets.set(i, {
					key, client: 0, request: slip, count: requests[i].output,
					label: (requests[i].archive ? 'Report #' : 'Chat #') + key,
				});
				dock.mark({
					at: at + 4,
					from: 0,
					pad: 1,
					key,
					op: 'work',
					until: at + 44,
					text: 'Server platform · ' + label,
				});
			}
		},
		lookup(i, revoked, denied, cached, revision, current, _end, hit, timing) {
			reads.set(i, { revoked, denied, cached, revision, current });
			const key = i + 1,
				request = dock.request(key),
				stockKey = requests[i].key;
			const path = layout && accessPath(layout, cached, denied);
			const localWork = timing.localWork;
			const split = !layout?.chain && path?.next && timing.cache && localWork?.[1];
			dock.mark({
				at: request.at + 4,
				from: 0,
				pad: 1,
				key,
				stockKey,
				op: 'work',
				until: split ? localWork[0].end : timing.appEnd,
				localWork: split ? [localWork[0]] : localWork,
				accessPath: path && {
					first: path.first,
					next: split ? undefined : path.next,
					refused: !split && path.refused,
					restricted: revoked,
					probe: layout?.chain === 'clone' && path.next ? timing.cache : undefined,
				},
				request,
				stage: 'Processing',
				text: 'Server platform · ' + request.address,
			});
			if (timing.cache) {
				const { start, finish, returned, depart } = timing.cache;
				const mark = dock.mark({
					key,
					stockKey,
					at: start,
					until: finish,
					departed: depart,
					from: 1,
					pad: 3,
					op: 'read',
					version: hit?.version,
					text: hit ? 'Saved answer v' + hit.version : 'No saved answer',
				});
				if (hit) observations.set(mark, hit);
				dock.mark({
					key,
					stockKey,
					at: returned,
					departed: finish,
					from: 3,
					pad: 1,
					op: 'reply',
					version: hit?.version,
					text: hit ? 'Redis · ' + request.address + ' v' + hit.version : 'Redis miss · ' + request.address,
				});
			}
			if (split && timing.cache && path?.next)
				dock.mark({
					at: timing.cache.returned,
					pad: 1,
					key,
					stockKey,
					op: 'work',
					until: split.end,
					localWork: [split],
					accessPath: { first: path.next, refused: denied, restricted: revoked },
					request,
					stage: 'Processing',
					text: 'Miss · check membership',
				});
			if (timing.source) {
				const { start, finish, returned, depart } = timing.source;
				const pad = s.index ? 5 : writer;
				const m = dock.mark({
					key,
					stockKey,
					at: start,
					until: finish,
					departed: depart,
					from: 1,
					pad,
					op: 'read',
					version: revision,
					text: (s.index ? 'Index' : 'Scan') + ' · generate answer for 400 tokens',
				});
				dock.sample('Tokens', m, request.at);
				dock.mark({
					key,
					stockKey,
					at: returned,
					departed: finish,
					from: pad,
					pad: 1,
					op: 'reply',
					version: revision,
					text: (s.index ? 'Index' : 'Scan') + ' · ' + request.address + ' v' + revision,
				});
			}
		},
		purge(key, at, removed) {
			dock.mark({
				at,
				pad: 3,
				from: 1,
				departed: at,
				key,
				stockKey: key,
				op: 'work',
				purge: true,
				text: removed ? 'Discard old nozzle answer' : 'No saved answer to discard',
			});
		},
		blocked(i, at, queue) {
			const key = i + 1, request = dock.request(key);
			const reason = queue ? 'No live GPU on this queue' : 'Neither filter takes this part';
			const hit = dock.mark({
				key, at, request, from: queue ? 1 : undefined, pad: queue ? Number(queue) : 1,
				op: queue ? 'wait' : 'drop', until: queue ? duration : undefined,
				text: request.address + ' · ' + reason,
			});
			tickets.get(i)!.queue = hit;
			blocked.set(key, hit);
			dock.sample('Correct outcomes', hit);
		},
		reserved(i, queue, worker, start, prefillEnd, end, workerSlot, stream) {
			const key = i + 1,
				request = dock.request(key),
				arrive = request.at + 48;
			const pad = Number(worker),
				from = Number(queue);
			const ticket = tickets.get(i)!;
			ticket.stream = stream;
			const waiting = dock.mark({
				at: arrive,
				key,
				from: 1,
				pad: from,
				op: 'wait',
				until: Math.min(start, duration),
				urgent: !requests[i].archive,
				text: request.address + ' · ' + (start - arrive) + ' ms in queue',
			});
			ticket.queue = waiting;
			if (stream.lastReceived >= duration) {
				waiting.diagnosis = { pad: from, summary: request.address + ' · last token at ' + stream.lastReceived + ' ms misses close' };
				dock.sample('Correct outcomes', waiting);
			}
			if (start + 4 >= duration) return;
			ticket.service = dock.mark({
				at: start + 4,
				request,
				workerSlot,
				serviceEnd: end,
				decodeAt: prefillEnd,
				key,
				from,
				pad,
				departed: start,
				op: 'work',
				until: Math.min(duration, end),
				text:
					'GPU ' +
					(pad === 3 ? 'A' : 'B') +
					' · ' +
					requests[i].output +
					' tokens · slot held until ' +
					end +
					' ms',
			});
			if (stream.firstReceived >= duration) return;
			const delay = stream.firstReceived - request.at;
			const text = ticket.label + ' · first token after ' + delay + ' ms · ' +
				(stream.lastReceived - stream.firstReceived) + ' ms left';
			ticket.first = dock.mark({
				at: stream.firstReceived, key, pad: ticket.client, op: 'reply',
				from: pad, departed: stream.firstSent, stage: 'Processing',
				text, diagnosis: { pad, summary: text },
			});
			if (!requests[i].archive) dock.sample(firstToken, ticket.first, delay);
		},
		finish(i, end, stored) {
			const key = i + 1,
				request = dock.request(key),
				elapsed = end - request.at;
			const { stamp, amount } = orders[i];
			if (search) {
				const { revoked, denied, cached, revision, current } = reads.get(i)!;
				const wanted = revoked ? [] : [piece(stamp.part, stamp.key, current)];
				const actual = denied
					? []
					: [piece(stamp.part, stamp.key, revision, cached ? 'cache' : s.index ? 'secondary' : 'primary')];
				const source = cached ? 'Redis' : s.index ? 'Index' : 'Scan';
				const outcome = denied
					? revoked
						? 'Private draft refused'
						: 'Wrong refusal'
					: revoked
						? 'Private draft leaked via ' + source
						: source + ' v' + revision + (revision === current ? '' : ' · need v' + current);
				const m = dock.ship(
					key,
					end,
					1,
					wanted,
					actual,
					request.address + ' · ' + outcome + ' · ' + elapsed + ' ms',
					denied ? 'Refused' : 'Result',
				);
				m.input = {
					label: 'Source',
					text: 'PostgreSQL · v' + current + (revoked ? ' · membership revoked' : ''),
					order: inspectOrder(wanted, wanted).order,
					empty: 'No access',
				};
				m.stockKey = requests[i].key;
				if (!denied) m.version = revision;
				if (denied !== revoked) {
					const skipped = revoked && cached && layout?.filter && !layout.checkHits;
					m.diagnosis = {
						pad: 1,
						summary: skipped ? 'Private draft leaked · Redis hit skipped Filter' : request.address + ' · ' + outcome,
					};
				} else if (!denied && revision !== current)
					m.diagnosis = { pad: cached ? 3 : s.index ? 5 : 2, summary: request.address + ' · ' + outcome };
				if (stored) {
					const fill = dock.mark({
						at: end,
						key,
						stockKey: stored.key,
						pad: 3,
						from: 1,
						op: 'copy',
						version: stored.version,
						text: 'Redis stores ' + request.address + ' v' + stored.version,
					});
					observations.set(fill, stored);
				}
				if (!denied && revoked) dock.sample('Private passages', m);
				if (!denied && revision !== current) dock.sample('Stale citations', m);
				if (current > 1) dock.sample('Edited', m);
			} else {
				const ticket = tickets.get(i)!;
				const stream = ticket.stream!;
				const worker = ticket.service!.pad, first = stream.firstReceived;
				const { archive, output } = requests[i];
				const shape = archive ? 4 : 0;
				const actual = packs(piece(shape, key), output / units(shape));
				const m = dock.ship(
					key,
					end,
					worker,
					packs(stamp, amount),
					actual,
					(archive ? 'Summary' : 'Chat') +
						' #' +
						key +
						' · ' +
						output +
						' tokens · first +' +
						(first - request.at) +
						' ms · done +' +
						elapsed +
						' ms',
				);
				m.departed = stream.lastSent;
				ticket.delivery = m;
				if (!archive) dock.sample('Chat', m, first - request.at);
			}
		},
		published(append, until, index, delivery) {
			const key = Number(append.key);
			const edit = { entry: 1, slot: 0, retained: 1 };
			dock.mark({
				at: append.t1,
				departed: append.t0,
				pad: Number(append.to),
				from: Number(append.from),
				key,
				op: 'wait',
				until,
				version: 2,
				log: { action: 'append', ...edit },
				text: 'Edit waits in Kafka during disconnect',
			});
			dock.mark({
				at: delivery?.t1 ?? until,
				pad: Number(index),
				from: delivery ? Number(delivery.from) : undefined,
				key,
				op: delivery ? 'write' : 'drop',
				departed: delivery?.t0,
				log: { action: delivery ? 'pickup' : 'skip', ...edit },
				version: delivery ? 2 : 1,
				text: delivery ? 'Index applies nozzle v2' : 'Reader skipped edit · index still v1',
			});
		},
	};
	if (change) {
		const key = change.edited;
		fitted[writer].initialShelf = [{ key, version: 1 }];
		dock.mark({
			at: change.at,
			pad: writer,
			key,
			stockKey: key,
			op: 'write',
			version: 2,
			text: 'External edit · nozzle v2 · draft access revoked',
		});
	}
	const run = new AIWorkload(
		{
			kind: load.kind,
			duration,
			jitter: 30,
			requests,
			change,
			loseSlot: load.loseSlot,
			lease,
			slots,
			observe: trace,
			route: ['0', '1', String(writer)],
			logSource: String(writer),
			cache: cache ? '3' : undefined,
			index: s.index ? '5' : undefined,
			log: s.log ? '4' : undefined,
			resume: s.resume,
			checkHits: layout?.checkHits ?? false,
			localSearch: layout && load.localMs ? accessProgram(layout, load.localMs) : undefined,
			read: layout?.filter ? s.access : 'open',
			ttl: s.ttl,
			invalidate: s.invalidate,
			sources: [
				{ id: '2', lane: s.a, workers: ['3'] },
				{ id: '4', lane: s.b, workers: s.lend ? ['3', '5'] : ['5'] },
			],
		},
		seed,
	);
	run.advanceTo(duration);
	dock.pending((key) => {
		const { stamp, amount } = orders[key - 1],
			job = tickets.get(key - 1);
		const failure = blocked.get(key);
		const reason = job?.stream
			? 'Last token at ' + job.stream.lastReceived + ' ms misses close'
			: failure?.text ?? 'No matching line with a live GPU';
		const m = dock.ship(
			key,
			duration,
			job?.service?.pad ?? job?.queue?.pad ?? failure?.pad ?? 1,
			packs(stamp, amount),
			[],
			'#' + key + ' · ' + reason,
			'Held',
		);
		dock.sample(stamp.part === 4 ? 'Summaries' : 'Chats', m);
	});
	const metrics = run.metrics();
	const report = dock.report(
		goals,
		metrics,
		fitted,
		search ? (change ? 'Edited' : 'Latency p95 (ms)') : 'Chat',
		search
			? metrics.Tokens +
					' tokens · ' +
					metrics['Stale citations'] +
					' stale · ' +
					metrics['Private passages'] +
					' private'
			: metrics.Chats +
					' chats · ' +
					metrics.Summaries +
					' summaries · first p95 ' +
					metrics[firstToken] +
					' ms',
	);
	if (search) answerShelf(report.marks, observations);
	else {
		if (tickets.size) report.streams = [...tickets.values()];
		const cost = report.checks.find(c => c.name === 'Lease ($/hr)');
		if (cost) cost.bill = {
			text: 'Server platform $' + equipment.app.price + ' · ' + slots.length + ' slots × $' + equipment.worker.price + '/hr',
		};
	}
	return report;
}
