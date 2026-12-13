import { Factory } from '../engine';
import { PublicIngress, fiberLease, leaseFiber } from '../public-ingress';
import { newService } from '../service';
import {
	copyBoard, hourly, link, machines, offers, place, resizeMachine, starter, uninstall,
	type Board, type Machine,
} from '../topology';
import { action, cacheLifetimeChoice, choice, panel, playBySecond, type FloorSetting, type FloorTrial } from './trial';
import { cacheLifetimes, cacheLookupLabel, defaultCachePolicy, setCacheLifetime } from '../cache-policy';

function publishingBoard() {
	const board = starter('connected');
	const writer = board.nodes.find(node => node.id === 'db1')!;
	writer.level = 2;
	const redis = place(board, 'cache', 735, 284)!;
	redis.label = 'Redis cache';
	redis.cachePolicy = { ...defaultCachePolicy };
	const replica = place(board, 'replica', 905, 67)!;
	link(board, writer, replica);
	for (const app of board.nodes.filter(node => node.kind === 'app')) {
		link(board, app, redis);
		link(board, app, replica);
	}
	return board;
}

export function networkBoard() {
	const board = starter();
	board.nodes.splice(1);
	board.links.length = 0;
	board.nodes[0].label = 'Fiber 1';
	board.nodes[0].fiberSlot = 0;
	for (const y of [80, 276]) {
		const router = place(board, 'router', 223, y)!;
		router.level = 2;
		if (y === 80) link(board, board.nodes[0], router);
		const apps = [place(board, 'app', 434, y - 40)!, place(board, 'app', 536, y + 35)!];
		const cache = place(board, 'cache', 706, y)!;
		const writer = place(board, 'primary', 889, y)!;
		cache.level = writer.level = 4;
		link(board, cache, writer);
		for (const app of apps) {
			app.level = 4;
			link(board, router, app);
			link(board, app, cache);
			link(board, app, writer);
		}
	}
	return board;
}

const runSeconds = 60;

export class FactoryDistrict implements FloorTrial {
	readonly palette = ['router', 'balance', 'app', 'primary', 'replica', 'cache'] as const;
	readonly engine: Factory;
	readonly ingress?: PublicIngress;
	private readonly weights = new Map<string, number>();
	private headline = 'Liftoff confirmed';
	private offered = 0;
	private served = 0;
	private peak = 0;
	constructor(readonly drill: string, readonly board: Board = drill === 'fiber' ? networkBoard() : publishingBoard()) {
		if (drill === 'fiber') {
			this.ingress = new PublicIngress();
			this.ingress.begin(board, node => this.wired(node), 0);
		}
		const offer = offers.find(item => item.id === (drill === 'fiber' ? 'blog' : drill))!;
		this.engine = new Factory(board, offer, 7143, newService('online'), offer.hazard ? undefined : {
			readsPerSecond: () => this.demand,
			hot: drill === 'fiber' ? 1 : offer.hot,
		}, this.ingress);
	}
	private get demand() {
		const peak = this.time >= 8 && this.time < 46;
		return this.time >= 58 ? 0 : this.drill === 'fiber' ? peak ? 750 : 100 : peak ? 140 : 42;
	}
	get time() { return this.engine.time; }
	get now() { return this.engine.now; }
	get done() { return this.time >= runSeconds; }
	get flow() { return this.engine.flow; }
	get replyFlow() { return this.engine.replyFlow; }
	get traffic() { return this.engine.traffic; }
	get downLink() {
		const fiber = this.ingress?.snapshot(this.time).find(line => line.offline);
		const wire = fiber && this.board.links.find(([from]) => from === fiber.id);
		return wire ? wire[0] + '>' + wire[1] : null;
	}
	queue(node: Machine) { return this.engine.queue(node); }
	condition(id: string) { return this.engine.condition(id); }
	private wired(node: Machine) {
		return this.board.links.some(([from, to]) => from === node.id &&
			this.board.nodes.some(target => target.id === to && ['router', 'balance', 'app'].includes(target.kind)));
	}
	private spareRouter() {
		return this.board.nodes.find(n=>n.kind==='router' && !this.board.links.some(([a,b])=>
			b===n.id && this.board.nodes.some(f=>f.id===a && f.kind==='client')));
	}
	private provision() {
		const fiber = leaseFiber(this.board);
		if (!fiber || !this.ingress) return;
		this.ingress.begin(this.board, node => this.wired(node), this.time);
	}
	/** The factory plays by the ms. Each second that closes adds to the run's totals. */
	advanceTo(ms: number) {
		playBySecond(this, Math.min(ms, runSeconds * 1000), this.play, this.closed);
	}
	private readonly play = (until: number) => { this.engine.advanceTo(until); };
	private readonly closed = () => {
		this.offered += this.engine.lastRate;
		this.served += this.engine.lastThroughput;
		this.peak = Math.max(this.peak, this.engine.lastThroughput);
	};
	results() {
		return [
			{ label: 'Offered', value: this.offered },
			{ label: 'Served', value: this.served },
			{ label: 'Peak throughput', value: this.peak, unit: '/s' },
			{ label: 'Served within 200 ms', value: this.engine.onTime },
		];
	}
	replay(keep: boolean) {
		const next = new FactoryDistrict(this.drill, keep ? copyBoard(this.board) : undefined);
		if (keep && this.ingress && next.ingress) {
			next.ingress.ttl = this.ingress.ttl;
			for (const [id, weight] of this.weights) {
				next.weights.set(id, weight);
				next.ingress.setWeight(id, weight);
			}
		}
		return next;
	}
	view() {
		const sim = this.engine;
		const stats = [
			{ label: 'Offered', value: sim.lastRate, unit: '/s' },
			{ label: 'Served', value: sim.lastThroughput, unit: '/s' },
			{ label: 'Successful response p95', value: sim.p95 ?? '—', unit: sim.p95 === null ? '' : ' ms' },
		];
		const ingress = this.ingress;
		if (ingress) {
			const lines = this.board.nodes.filter(node => node.kind === 'client').length;
			return panel(
				'Traffic rises to 750 req/s at 8s. Lease a second fiber, then connect it to the spare router.',
				stats,
				[
					action('Lease fiber · $' + fiberLease + '/hr', () => this.provision(), lines >= 3),
					choice('DNS TTL (s)', ingress.ttl, [2, 4, 8, 12], value => { ingress.ttl = Number(value); }),
				],
				lines + ' public IPs · ' + ingress.unresolved + ' unresolved lookups · $' +
					(hourly(this.board) + (lines - 1) * fiberLease) + '/hr',
			);
		}
		return panel(
			'Compare the headline served to a reader with what its author sees after saving.',
			stats,
			[
				action('Publish headline', () => {
					sim.customer('edit', this.headline);
					this.headline = this.headline === 'Liftoff confirmed' ? 'Launch delayed' : 'Liftoff confirmed';
				}, sim.pendingCustomer || this.done),
				action('Read as visitor', () => sim.customer('read'), sim.pendingCustomer || this.done),
				choice('Public reads sent to replicas (%)', this.board.replicaShare, [0, 25, 50, 75, 100],
					value => { this.board.replicaShare = Number(value); }),
				choice('Author read route', this.board.authorPrimary ? 'Primary' : 'Shared', ['Primary', 'Shared'],
					value => { this.board.authorPrimary = value === 'Primary'; }),
			],
			sim.lastCustomer ? (sim.lastCustomer.kind === 'read' ? 'Reader' : 'Author') + ' · ' +
				(sim.lastCustomer.ok ? 'v' + sim.lastCustomer.version + ' · ' + sim.lastCustomer.headline
					+ (sim.lastCustomer.stale ? ' · latest acknowledged at request start was v' + sim.lastCustomer.expected : '')
					+ (sim.lastCustomer.cacheLookup ? ' · ' + cacheLookupLabel(sim.lastCustomer.cacheLookup) : '')
					: sim.lastCustomer.failure ?? 'Request failed')
				: sim.lastAuthor ? 'Author saw v' + sim.lastAuthor.version + ' after saving v' + sim.lastAuthor.expected : undefined,
		);
	}
	inspect(node: Machine) {
		const ingress = this.ingress;
		const line = ingress?.snapshot(this.time).find(item => item.id === node.id);
		if (line && ingress) return panel(
			!this.wired(node) ? 'Unwired' : line.offline ? 'Line cut · ' + line.remaining + 's to restore' : 'Public handoff',
			[
				{ label: 'Public IP', value: line.ip },
				{ label: 'Capacity', value: line.capacity, unit: ' req/s' },
				{ label: 'Assigned', value: line.assigned },
				{ label: 'Served', value: line.served },
				{ label: 'Dropped', value: line.dropped },
				{ label: 'Peak queue', value: line.peakQueue },
			],
			[
				action('Connect spare router', () => {
					const router=this.spareRouter();
					if (router) link(this.board,node,router);
				},this.wired(node) || !this.spareRouter()),
				choice('DNS weight', line.weight, [0, 1, 2, 3, 4], value => {
					this.weights.set(node.id, Number(value));
					ingress.setWeight(node.id, Number(value));
				}),
				action('Cut fiber for 8s', () => ingress.cut(node.id, this.time), line.offline || this.done),
			],
		);
		const sim = this.engine.machineSnapshot(node);
		const settings: FloorSetting[] = node.kind === 'client' ? [] : [
			choice('Machine level', node.level, [1, 2, 3, 4], value => resizeMachine(node, Number(value) - node.level)),
			action('Remove machine', () => { uninstall(this.board, node.id); }),
		];
		if (node.kind === 'cache' && this.drill !== 'fiber') {
			const cache = this.engine.cacheSnapshot(node.id);
			const policy = node.cachePolicy ?? defaultCachePolicy;
			return panel('Cache-aside · least recently used', [
				{ label: 'Resident', value: cache.resident }, { label: 'Hits', value: cache.hits },
				{ label: 'Misses', value: cache.misses }, { label: 'Expired', value: cache.expired },
				{ label: 'Evicted', value: cache.evicted },
			], [
				cacheLifetimeChoice(policy.ttl, seconds => setCacheLifetime(node, seconds), [...cacheLifetimes, 16, 32]),
				choice('Memory (entries)', policy.entries, [4, 8, 16, 32, 64], value => { node.cachePolicy = { ...policy, entries: Number(value) }; }),
				...settings,
			]);
		}
		const routing = this.engine.inspectRouting(node);
		const metrics = [
			{ label: 'Arrivals', value: sim.incoming, unit: '/s' },
			{ label: 'Capacity', value: sim.capacity, unit: '/s' },
			{ label: 'Waiting', value: sim.waiting },
		];
		if (routing.version !== undefined) metrics.push({ label: 'Record version', value: routing.version });
		return panel(machines[node.kind].desc, metrics, settings, routing.issues.join(' ') || routing.web);
	}
}
