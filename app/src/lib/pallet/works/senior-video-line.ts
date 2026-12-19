import { BatchJournal } from '../../game/resources/batch-journal';
import { attach, install, makeInstallation, type Tool } from '../../campaign/equipment';
import { videoMetrics as m, type VideoAct } from '../../campaign/video-acts';
import { drillOutages, videoPlan } from '../../campaign/video-plan';
import { slotsPerLevel } from '../../factory/media-jobs';
import { fit } from './fitting';
import { Slip, type Fixture } from './fleet-model';
import { ArchiveOrders } from './senior-video-orders';
import { archiveDispatch } from './archive-dispatch';
import type { Application, Receipt } from './types';

export interface InstallationParts {
	edge: boolean;
	app: number;
	spare: number;
	writer: number;
	reader: number;
	redis: number;
	queue: boolean;
	workers: number;
	log: boolean;
	report: boolean;
}
const defaults: InstallationParts = {
	edge: false,
	app: 1,
	spare: 0,
	writer: 1,
	reader: 0,
	redis: 0,
	queue: false,
	workers: 0,
	log: false,
	report: false,
};
export interface ArchiveCard extends Omit<Fixture<InstallationParts, string>, 'targets'> {
	load: VideoAct;
	/** A workshop submits these 40 MB parts together. Read packages are already compressed. */
	raw: readonly number[];
	review: 'page' | 'segment' | 'store' | 'view' | 'replica';
}

// Translate fitted parts into installed machines. Each app gets the same routes.
// The existing stations own processing, delivery, charges, cache hits and failover.
export function assemble(p: InstallationParts) {
	const board = makeInstallation();
	const fiber = install(board, 'fiber', 0, 210, 'clients');
	const add = (tool: Tool, level = 1, b = false) => {
		const node = install(board, tool, 0, 0);
		node.level = level;
		if (b) node.settings.site = 'Site B';
		if (tool === 'app' && b) node.label += ' 2';
		return node;
	};
	const entry = p.edge ? add('cdn') : p.spare ? add('gateway') : fiber;
	if (entry !== fiber) attach(board, fiber, entry);
	const primary = add('db', p.writer),
		storage = add('object');
	const broker = p.queue ? add('queue') : undefined;
	if (p.workers) {
		const worker = add('encode', p.workers);
		if (broker) attach(board, broker, worker);
		attach(board, worker, storage);
	}
	const log = p.log ? add('log') : undefined;
	if (p.report) {
		const counter = add('report');
		if (log) attach(board, log, counter);
	}
	const replica = p.reader ? add('replica', p.reader, true) : undefined;
	if (replica) attach(board, primary, replica);
	const hot = p.redis & 1 ? add('cache') : undefined;
	const backup = p.redis & 2 ? add('cache', 1, true) : undefined;
	if (hot) attach(board, hot, primary);
	const apps = [add('app', p.app)];
	if (p.spare) apps.push(add('app', p.spare, true));
	for (const app of apps) {
		attach(board, entry, app);
		for (const target of [primary, storage, broker, hot, log, replica, backup])
			if (target) attach(board, app, target);
	}
	return board;
}
const labels: Record<string, [string, string?]> = {
	[m.pageP95]: ['Blueprint p95', 'ms'],
	[m.pageP99]: ['Blueprint p99', 'ms'],
	[m.segmentP95]: ['Package p95', 'ms'],
	[m.segmentP99]: ['Package p99', 'ms'],
	[m.uploadP95]: ['Build reply p95', 'ms'],
	[m.readyP95]: ['Ready p95', 's'],
	[m.uploadsFailed]: ['Lost builds'],
	[m.uploadsStored]: ['Builds ready'],
	[m.uploadsProcessing]: ['Unfinished'],
	[m.countDelay]: ['Count delay', 's'],
	[m.failed]: ['Failures', '%'],
	[m.cost]: ['Hourly bill', '$'],
	[m.monthly]: ['Monthly bill', '$'],
};
export function runArchive(card: Application<ArchiveCard>, pins: readonly number[], seed: number): Receipt {
	const p = fit(defaults, card.sockets, pins);
	const board = assemble(p);
	const load = {
		...card.load,
		classes: card.load.classes.map((c) => (c.op === 'upload' ? { ...c, sizeMB: card.raw.length * 40 } : c)),
	};
	const log = board.nodes.find(n => n.tool === 'log');
	const batches = log || p.report ? new BatchJournal(log?.id, p.report) : undefined;
	const orders = new ArchiveOrders(batches);
	const { model, duration } = videoPlan(load, board, seed, orders.observe, batches, orders);
	orders.follow(
		model.floor?.()?.traffic,
		p.queue,
		board.nodes.find((n) => n.tool === 'app' && n.settings.site === 'Site B')?.id,
	);
	model.advanceTo(duration);
	const metrics = orders.metrics(model.metrics());
	const slip = new Slip(duration);
	const activity = orders.describe(slip, card, metrics);
	const receipt = slip.receipt(
		load.targets.map(({ metric, threshold, maximum }) => {
			const [name, unit] = labels[metric] ?? [metric];
			return [metric, name, threshold, maximum, unit];
		}),
		metrics,
		[
			{},
			{ tier: p.app, activity },
			{ tier: p.writer },
			{ offline: !p.queue, activity },
			{
				tier: Math.max(1, p.workers),
				subscribedTo: p.queue && p.workers ? 3 : undefined,
				encoder: { slots: p.workers * slotsPerLevel, archive: true },
				activity,
			},
			{ offline: !batches, batches },
			{ tier: p.spare, offline: !p.spare, activity },
			{ offline: !(p.spare && !p.edge) },
		],
	);
	const counter = load.targets.findIndex(t => t.metric === m.countDelay);
	if (counter >= 0) receipt.checks[counter].resource = 'counter';
	orders.bind(activity);
	for (const mark of receipt.marks) {
		if (
			mark.pad === 1 || mark.pad === 6 ||
			mark.pad === 3 ||
			mark.pad === 4 ||
			(mark.pad === 0 && mark.deliveryId !== undefined && (mark.from === 1 || mark.from === 6))
		) {
			activity.push(mark);
		}
	}
	activity.sort((a, b) => a.at - b.at);
	orders.bind(receipt.marks);
	receipt.dispatch = archiveDispatch(card, orders);
	// A combined pad can host tools in both sites. Keep the power
	// indication on the fitted control for each affected tool.
	receipt.dispatch.cuts = drillOutages(load, board).map(({ start, end, site, machines }) => {
		const slots = new Set<number>();
		for (const n of board.nodes) {
			if (!machines.has(n.id)) continue;
			const part = n.tool === 'db' ? 'writer' : n.tool === 'replica' ? 'reader' :
				n.tool === 'cache' ? 'redis' : n.tool === 'app' ? (n.settings.site === 'Site B' ? 'spare' : 'app') : undefined;
			if (part) slots.add(card.sockets.findIndex(s => part in s.parts[0]));
		}
		return { start, end, site, slots: [...slots] };
	});
	return receipt;
}
