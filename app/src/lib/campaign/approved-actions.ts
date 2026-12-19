import { Engine } from '../game/engine/engine';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { ConfirmationJoin, recordEffect } from '../game/resources/workflow';
import { fill, lookup } from '../game/resources/cache';
import { fifo } from '../game/work-queue';
import { messageHopMs as hop } from '../game/traffic';
import { jobTiming } from '../game/pace';
import { lease, type Installation, type Installed, type Tool } from './equipment';
import { missingPath, type SimulationPlan } from './simulation-profile';

interface Proposal {
	order: number;
	action: number;
	label: string;
	revision: number;
	opened: number;
	approved: number;
	loseReply?: boolean;
}
export interface ActionLoad {
	readonly linkLoss?: readonly import('../game/engine/link-loss').LinkLoss[];
	duration: number;
	proposals: readonly Proposal[];
	edits: readonly { at: number; order: number; revision: number }[];
	notes: readonly { at: number; ranked: readonly number[] }[];
	checks: readonly { label: string; ms: number }[];
}
interface Job extends Delivery {
	proposal: Proposal;
	step: 'review' | 'check' | 'effect';
	index: number;
	storeRequestLost?: boolean;
	storeReplyLost?: boolean;
}
type Event = { run: (at: number) => void };
function route(board: Installation) {
	const next = (from: Installed | undefined, t: Tool) =>
		board.nodes.filter((n) => n.tool === t && board.links.some(([a, b]) => a === from?.id && b === n.id));
	const input = board.nodes.find((n) => n.tool === 'fiber'),
		app = next(input, 'app')[0],
		queue = next(app, 'queue')[0];
	const workers = next(queue, 'worker');
	if (!input || !app || !queue || !workers.length) return;
	const stores = new Map(workers.map((w) => [w.id, next(w, 'db')[0]?.id]));
	const cache = next(app, 'cache')[0];
	const s = app.settings;
	return {
		input: input.id,
		app: app.id,
		queue: queue.id,
		workers,
		stores,
		cache: cache?.id,
		lifetime: Number(cache?.settings.ttl ?? 8) * 1000,
		count: Number(s.noteCount ?? 1),
		parallel: s.workflow !== 'One at a time',
		park: s.approvalWait === 'Release slot',
		bind: s.approvalScope === 'Proposal revision',
		key: (p: Proposal, attempt: number) =>
			s.receiptKey === 'Attempt ID'
				? p.action + '/' + attempt
				: String(s.receiptKey === 'Action ID' ? p.action : p.order),
		reuse: new Set(
			board.nodes.filter((n) => n.tool === 'db' && n.settings.dedup === 'Reuse receipt').map((n) => n.id),
		),
		rules: {
			capacity: Infinity,
			policy: fifo,
			ack: queue.settings.ack === 'After commit' ? ('commit' as const) : ('handoff' as const),
			deliveries: Number(queue.settings.deliveries ?? 3),
		},
	};
}

export function actionPlan(board: Installation, load: ActionLoad, seed: number): SimulationPlan {
	const timing = { ...jobTiming, duration: load.duration };
	const connection = route(board);
	if (!connection)
		return { ...timing, model: missingPath('Connect public fiber to Node.js, then RabbitMQ and Celery.') };
	const path = connection;
	const engine = new Engine<Event>(
		{ open: () => undefined, close: () => {}, handle: (at, event) => event.run(at) },
		seed,
		{ durationMs: load.duration, linkLoss: load.linkLoss },
	);
	const traffic = engine.traffic;
	const schedule = (at: number, run: Event['run']) => engine.schedule(at, { run });
	const queue = new BrokerQueue<Job>(path.rules);
	const workers = new WorkerSlots<Job, typeof queue>();
	for (const w of path.workers) workers.add(w.id, [queue], w.level);
	const checks = load.checks;
	const join = checks.length
		? new ConfirmationJoin(
				true,
				checks.map((_, i) => String(i)),
			)
		: undefined;
	const versions = new Map<number, number>();
	const memory = new Map<string, { expires: number; revision: number }>();
	const receipts = new Map<string, Set<string>>();
	const paid = new Set<number>(),
		confirmed = new Set<number>(),
		blocked = new Set<number>();
	const trace: string[][] = [],
		calls: string[][] = [],
		agents: string[][] = [];
	let ranked: readonly number[] = [];
	let unauthorized = 0,
		duplicates = 0,
		tokens = 0,
		stale = 0,
		longest = 0;
	const hourly = lease(board);
	const metrics = () => ({
		Receipts: confirmed.size,
		'Stale approvals blocked': blocked.size,
		'Unapproved effects': unauthorized,
		'Duplicate effects': duplicates,
		'Receipt max (ms)': longest,
		'Stale citations': stale,
		'Retrieval tokens': tokens,
		'Lease ($/hr)': hourly,
	});
	const current = (p: Proposal) => p.revision === (versions.get(p.order) ?? 1);
	const packet = (job: Job) => ({ id: job.id, kind: 'job' as const, key: job.proposal.action });

	function enqueue(p: Proposal, step: Job['step'], at: number, index = 0) {
		const job: Job = {
			id: engine.allocateId(),
			kind: step,
			key: p.action,
			proposal: p,
			step,
			index,
			attempts: 0,
			state: 'waiting',
			eligible: at + hop,
		};
		traffic.leg(packet(job), path.app, path.queue, at, job.eligible);
		schedule(job.eligible, (time) => {
			queue.admit(job);
			traffic.enqueue(packet(job), path.queue, time);
			dispatch(time);
		});
	}

	function approved(p: Proposal, at: number) {
		if (path.bind && !current(p)) {
			blocked.add(p.action);
			trace.push([String(at), p.label, 'Blocked old revision', '—']);
			return;
		}
		let source = '—',
			cost = 0;
		if (ranked.length) {
			const cached = path.cache ? lookup(memory, 'policy', at) : undefined;
			let revision = cached?.revision ?? ranked[0];
			for (let i = 1; !cached && i < path.count && i < ranked.length; i++)
				revision = Math.max(revision, ranked[i]);
			if (!cached) {
				cost = 100 * Math.min(ranked.length, path.count);
				tokens += cost;
				if (path.cache) fill(memory, 'policy', { revision, expires: at + path.lifetime }, at, 1);
			}
			if (revision !== Math.max(...ranked)) stale++;
			source = (cached ? 'Memory' : 'Search') + ' v' + revision + ' · ' + cost + ' tokens';
		}
		trace.push([String(at), p.label, current(p) ? 'Approved' : 'Old revision accepted', source]);
		const ready =
			ranked.length && path.cache
				? traffic.visit({ id: engine.allocateId(), kind: 'read' }, path.app, path.cache, at)
				: at;
		schedule(ready, (time) => {
			if (!checks.length) enqueue(p, 'effect', time);
			else for (let i = 0; i < (path.parallel ? checks.length : 1); i++) enqueue(p, 'check', time, i);
		});
	}

	function effect(job: Job, worker: string, at: number) {
		const p = job.proposal,
			store = path.stores.get(worker),
			key = path.key(p, job.attempts);
		const row = [String(at), p.label, key, String(job.attempts), String(at - p.approved)];
		if (!store) {
			calls.push([...row, 'No store']);
			queue.settle(job);
			return;
		}
		const retry = (outcome: string) => {
			const retryAt = at + 60;
			const state = queue.fail(job, retryAt);
			calls.push([...row, outcome + ' · ' + state]);
			if (state === 'retry') {
				traffic.enqueue(packet(job), path.queue, at);
				schedule(retryAt, dispatch);
			}
		};
		if (job.storeRequestLost) return retry('Request lost');
		const result = recordEffect(receipts, store, key, path.reuse.has(store));
		const reused = result === 'reused';
		const repeated = paid.has(p.action);
		const collision = reused && !repeated;
		if (!reused) {
			if (!current(p)) unauthorized++;
			if (repeated) duplicates++;
			paid.add(p.action);
		}
		const lost = job.storeReplyLost;
		const outcome = collision
			? 'Other action’s receipt'
			: reused
				? 'Receipt reused'
				: repeated
					? 'Duplicate effect'
					: 'Committed';
		if (lost) return retry(outcome + ' · reply lost');
		queue.settle(job);
		calls.push([...row, outcome]);
		if (!collision && current(p)) {
			confirmed.add(p.action);
			longest = Math.max(longest, at - p.approved);
		}
	}

	function finish(at: number) {
		workers.finish(at, (job, slot) => {
			const p = job.proposal;
			if (job.step === 'effect') {
				effect(job, slot.node, at);
				return;
			}
			queue.settle(job);
			if (job.step === 'review') {
				approved(p, at);
				return;
			}
			agents.push([p.label, checks[job.index].label, String(slot.started + hop), String(at), slot.node]);
			if (join?.commit({ key: p.action, field: String(job.index) })) enqueue(p, 'effect', at);
			else if (!path.parallel) enqueue(p, 'check', at, job.index + 1);
		});
		dispatch(at);
	}
	function dispatch(at: number) {
		workers.dispatch(
			at,
			() => true,
			(job, slot) => {
				const start = at + hop,
					store = path.stores.get(slot.node);
				const end =
					job.step === 'review'
						? Math.max(start + 10, job.proposal.approved)
						: job.step === 'check'
							? start + checks[job.index].ms
							: start + 60;
				traffic.dequeue(job.id, at);
				traffic.leg(packet(job), path.queue, slot.node, at, start);
				traffic.stay(packet(job), slot.node, start, start, end);
				if (job.step === 'effect' && store) {
					const call = { id: engine.allocateId(), kind: 'edit' } as const;
					const cable = slot.node + '>' + store;
					traffic.count(cable);
					traffic.leg(call, slot.node, store, start, start + hop);
					job.storeRequestLost = engine.linkLoss.drops(slot.node, store);
					if (job.storeRequestLost) schedule(start + hop, time => traffic.end(call.id, time, true));
					else {
						const committed = end - hop;
						traffic.stay(call, store, start + hop, start + hop, committed);
						schedule(committed, time => {
							traffic.countReply(cable);
							traffic.leg(call, slot.node, store, time, end, true);
							job.storeReplyLost = engine.linkLoss.drops(store, slot.node) || !!job.proposal.loseReply && job.attempts === 1;
							schedule(end, landed => traffic.end(call.id, landed, !!job.storeReplyLost));
						});
					}
				}
				schedule(end, finish);
				return end - at;
			},
		);
	}
	for (const e of load.edits) schedule(e.at, () => versions.set(e.order, e.revision));
	for (const n of load.notes) schedule(n.at, () => (ranked = n.ranked));
	for (const p of load.proposals) {
		schedule(p.opened, (at) => {
			traffic.leg(
				{ id: engine.allocateId(), kind: 'job', key: p.action },
				path.input,
				path.app,
				at,
				at + hop,
			);
			if (path.park && p.approved > at + hop) schedule(p.approved, (time) => enqueue(p, 'review', time));
			else enqueue(p, 'review', at + hop);
		});
	}
	return {
		...timing,
		model: {
			planned: [
				...load.edits.map((e) => ({ at: e.at / 1000, label: 'Order ' + e.order + ' revised' })),
				...load.notes.filter((n) => n.at > 0).map((n) => ({ at: n.at / 1000, label: 'Policy revised' })),
			],
			advanceTo: (ms) => engine.advanceTo(ms),
			metrics,
			evidence: () => [
				{ title: 'Approval and memory', columns: ['ms', 'Proposal', 'Decision', 'Evidence'], rows: trace },
				{
					title: 'Tool trace',
					columns: ['ms', 'Proposal', 'Key', 'Try', 'Elapsed ms', 'Result'],
					rows: calls,
				},
				...(checks.length
					? [
							{
								title: 'Specialists',
								columns: ['Proposal', 'Agent', 'Start ms', 'End ms', 'Worker'],
								rows: agents,
							},
						]
					: []),
			],
			floor: () => ({
				board,
				traffic,
				flow: traffic.flow,
				replyFlow: traffic.replyFlow,
				queue: (n) => (n.id === path.queue ? queue.depth : 0),
				condition: () => '',
			}),
		},
	};
}
