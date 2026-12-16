import { AIWorkload, type WorkObserver } from '../../campaign/ai-workload';
import { equipment } from '../../campaign/equipment';
import type { Target } from '../../campaign/runtime';
import { live } from '../../game/resources/cache';
import { inspectOrder, piece, requestSlip, type Piece } from '../../game/resources/order';
import type { Orders, StationSettings } from './staff-ai';
import { Dock } from './staff-ai-trace';
import type { Fitted, Mark } from './types';

const docs = ['Cone specs', 'Fin draft', 'Nozzle limit', 'Capsule guide'];
const firstToken = 'First token p95 (ms)';
const packs = (stamp: Piece, amount: number) => Array.from({ length: amount }, () => ({ ...stamp }));
const units = (part: number) => (part === 4 ? 20 : 24);

/** Show the two most recently handled answers, never request serials. The
 * observer reports hit/miss at admission and publishes a fill at completion.
 * In particular, reading an answer does not renew its expiry. */
function answerShelf(marks: readonly Mark[], ttl: number) {
	const visible = new Map<number, { version: number; expires: number }>();
	for (const m of marks) {
		if (m.pad !== 3 || m.stockKey === undefined) continue;
		const key = m.stockKey;
		const previous = visible.get(key);
		visible.delete(key);
		if (m.op === 'copy' && m.version !== undefined)
			visible.set(key, { version: m.version, expires: m.at + ttl });
		else if (previous && (m.version !== undefined || m.stage === 'Refused')) visible.set(key, previous);
		const rows = [];
		for (const [id, row] of visible)
			if (live(row.expires, m.at) && (m.op !== 'read' || id !== key)) rows.push({ key: id, ...row });
		// A hit is decided at admission. Its selected answer can be on
		// the pickup arm after expiry without renewing the stored copy.
		if (m.op === 'read' && m.version !== undefined)
			rows.push({ key, version: m.version, expires: Math.max(previous?.expires ?? 0, m.until ?? m.at) });
		m.shelf = rows.slice(-2);
	}
}

export function runOrders(load: Orders, s: StationSettings, goals: readonly Target[], seed: number) {
	const { change, orders } = load;
	const search = load.kind === 'search';
	const duration = 12000;
	const dock = new Dock(duration);
	const fitted: Fitted[] = search
		? [{}, {}, {}, {}, { offline: !s.log }, { offline: !s.index }]
		: [{}, {}, {}, { tier: s.slots }, {}, { tier: s.spare, offline: !s.spare }];
	const lease =
		equipment.app.price +
		(search
			? equipment.db.price +
				equipment.cache.price +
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
	const jobs = new Map<number, { worker: number; first: number; end: number }>();
	const trace: WorkObserver = {
		lost(worker) {
			const pad = Number(worker);
			const healthy = fitted[pad].tier! - 1;
			fitted[pad] = { tier: healthy, offline: healthy === 0 };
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
			const work = dock.mark({
				at: at + 4,
				from: 0,
				pad: 1,
				key,
				op: 'work',
				until: at + 44,
				text: 'Node.js · ' + label,
			});
			if (search) work.stockKey = requests[i].key;
		},
		lookup(i, revoked, denied, cached, revision, current, end) {
			reads.set(i, { revoked, denied, cached, revision, current });
			const key = i + 1,
				at = dock.request(key).at,
				stockKey = requests[i].key;
			dock.mark({
				key,
				stockKey,
				at: at + 52,
				until: at + 60,
				from: 1,
				pad: 3,
				op: denied ? 'work' : 'read',
				stage: denied ? 'Refused' : undefined,
				version: cached && !denied ? revision : undefined,
				text: denied ? 'Access refused' : cached ? 'Saved answer v' + revision : 'No saved answer',
			});
			if (!denied && !cached) {
				const m = dock.mark({
					key,
					stockKey,
					at: at + (s.index ? 64 : 60),
					from: 1,
					pad: s.index ? 5 : 2,
					op: 'read',
					version: revision,
					until: end,
					text: (s.index ? 'Index' : 'Scan') + ' · generate answer for 400 tokens',
				});
				dock.sample('Tokens', m, at);
			}
		},
		reserved(i, queue, worker, start, first, end) {
			const key = i + 1,
				request = dock.request(key),
				arrive = request.at + 48;
			const pad = Number(worker),
				from = Number(queue);
			jobs.set(i, { worker: pad, first, end });
			dock.mark({
				at: arrive,
				key,
				from: 1,
				pad: from,
				op: 'wait',
				until: Math.min(start, duration),
				urgent: !requests[i].archive,
				text: request.address + ' · ' + (start - arrive) + ' ms in queue',
			});
			if (start + 4 >= duration) return;
			dock.mark({
				at: start + 4,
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
			if (first >= duration || requests[i].archive) return;
			const mark = dock.mark({
				at: first,
				key,
				pad,
				op: 'work',
				request,
				order: request.order,
				stage: 'Processing',
				text:
					'Chat #' +
					key +
					' · first token after ' +
					(first - request.at) +
					' ms · ' +
					(end - first) +
					' ms of decoding left',
			});
			dock.sample(firstToken, mark, first - request.at);
		},
		finish(i, end) {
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
				if (denied !== revoked) m.diagnosis = { pad: 1, summary: request.address + ' · ' + outcome };
				else if (!denied && revision !== current)
					m.diagnosis = { pad: cached ? 3 : s.index ? 5 : 2, summary: request.address + ' · ' + outcome };
				// An edit can invalidate a reserved answer during generation.
				const removed =
					s.invalidate &&
					change &&
					change.edited === m.stockKey &&
					request.at < change.at &&
					end >= change.at;
				if (!denied && !cached && !removed)
					dock.mark({
						at: end,
						key,
						stockKey: m.stockKey,
						pad: 3,
						from: 1,
						op: 'copy',
						version: revision,
						text: 'Redis stores ' + request.address + ' v' + revision,
					});
				if (!denied && revoked) dock.sample('Private passages', m);
				if (!denied && revision !== current) dock.sample('Stale citations', m);
				if (current > 1) dock.sample('Edited', m);
			} else {
				const { worker, first } = jobs.get(i)!;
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
				if (!archive) dock.sample('Chat', m, first - request.at);
			}
		},
	};
	if (change) {
		const key = change.edited;
		dock.mark({
			at: change.at,
			pad: 2,
			key,
			stockKey: key,
			op: 'write',
			version: 2,
			text: 'Nozzle now v2 · draft access revoked',
		});
		if (s.invalidate)
			dock.mark({
				at: change.at,
				departed: change.at,
				pad: 3,
				from: 1,
				key,
				stockKey: key,
				op: 'write',
				purge: true,
				text: 'Discard old nozzle answer',
			});
		if (s.log && s.index) {
			const until = change.at + change.lag;
			dock.mark({
				at: change.at + 4,
				pad: 4,
				from: 1,
				key,
				op: 'wait',
				until,
				text: 'Edit waits in Kafka during disconnect',
			});
			dock.mark({
				at: s.resume ? until + 4 : until,
				pad: 5,
				from: 4,
				key,
				op: s.resume ? 'write' : 'drop',
				version: s.resume ? 2 : 1,
				text: s.resume ? 'Index applies nozzle v2' : 'Reader skipped edit · index still v1',
			});
		}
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
			route: ['0', '1', '2'],
			cache: search ? '3' : undefined,
			index: s.index ? '5' : undefined,
			log: s.log ? '4' : undefined,
			resume: s.resume,
			checkHits: s.checkHits,
			read: s.access,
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
			job = jobs.get(key - 1);
		const reason = job
			? 'GPU finish at ' + job.end + ' ms is past close'
			: 'No matching line with a live GPU';
		const m = dock.ship(
			key,
			duration,
			job?.worker ?? 1,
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
	if (search) answerShelf(report.marks, s.ttl);
	return report;
}
