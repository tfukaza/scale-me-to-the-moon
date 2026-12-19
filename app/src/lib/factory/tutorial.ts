import type { Factory, FactoryWorkload } from './engine';
import { tutorialProfile } from './tutorial-profile';
import { audienceRow } from './service';
import { deckBounds, fiberMount, footprintRadius, footprintOccupied, machines, nearestOpenTile, tileCenter, type Board, type Kind, type Machine } from './topology';
import type { Trace } from './workload';
import { cacheLifetimes, defaultCachePolicy, setCacheLifetime } from './cache-policy';
import { TtlMeasurement, ttlReady, type TtlReading } from './tutorial-cache';

export function tutorialBoard(): Board {
	return {
		squareDeck: true,
		nodes: [{ id: 'clients', kind: 'client', label: machines.client.name, level: 1, ...fiberMount }],
		links: [], authorPrimary: true, replicaShare: 0,
	};
}

type Lesson = 'audience' | 'database-pressure' | 'cache' | 'ttl' | 'app-pressure' | 'balance' | 'complete' | 'free';
type BuildKind = 'app' | 'primary' | 'cache' | 'balance';
type Point = { x: number; y: number };
type Task =
	| { kind: 'build'; machine: BuildKind; spot: Point }
	| { kind: 'connect'; from: Machine; to: Machine }
	| { kind: 'disconnect'; from: Machine; to: Machine }
	| { kind: 'reroute'; from: Machine; to: Machine; destination: Machine }
	| { kind: 'launch' | 'restore' }
	| { kind: 'tune-cache'; target: Machine; primary: Machine }
	| { kind: 'observe'; target: Machine; branchFrom?: Machine; branchTo?: Machine };

export interface LessonReading {
	incoming: number;
	capacity: number;
	waiting: number;
	p95: number | null;
	readers: ReturnType<typeof audienceRow>;
	authors: ReturnType<typeof audienceRow>;
	branches: [number, number];
	authorTrace: Trace | null;
	cacheTrace: Trace | null;
}

export const tutorialWarmupSeconds = tutorialProfile.warmupSeconds;
export const tutorialSampleSeconds = tutorialProfile.sampleSeconds;
export const tutorialReadTarget = tutorialProfile.targets.timelyReads;
export const tutorialReplyDeadlineMs = tutorialProfile.deadlineMs;
export interface TutorialAudienceCheck {
	onTimePercent: number | null;
	freshAuthorReplies: number;
}
const normalLoad = tutorialProfile.traffic.readsPerSecond();
const databaseLoad = 76;
const appLoad = 116;

function build(board: Board, machine: BuildKind, preferred: Point): Task {
	const radius = footprintRadius(machine);
	const spot = { x: tileCenter(preferred.x, 0, radius), y: tileCenter(preferred.y, deckBounds(board).y, radius) };
	return { kind: 'build', machine, spot: footprintOccupied(board, spot, undefined, radius) ? nearestOpenTile(board, preferred, radius) ?? spot : spot };
}

function connect(from: Machine, to: Machine): Task {
	return { kind: 'connect', from, to };
}

class Measurement {
	private counts: Factory['audienceCounts'] | null = null;
	private incoming = 0;
	private waiting = 0;
	private branches: [number, number] = [0, 0];
	private authorTrace: Trace | null = null;
	private cacheTrace: Trace | null = null;

	constructor(private readonly start: number) {}

	sample(sim: Factory, task: Extract<Task, { kind: 'observe' }>) {
		const second = sim.time - this.start;
		if (second === tutorialWarmupSeconds) this.counts = sim.audienceCounts;
		if (!this.counts || second <= tutorialWarmupSeconds) return null;
		const { target, branchFrom, branchTo } = task;
		const stats = sim.machineSnapshot(target);
		this.incoming += stats.incoming;
		this.waiting += branchTo ? Math.max(stats.waiting, sim.queue(branchTo)) : stats.waiting;
		if (branchFrom && branchTo) {
			this.branches[0] += sim.flow.get(branchFrom.id + '>' + target.id) ?? 0;
			this.branches[1] += sim.flow.get(branchFrom.id + '>' + branchTo.id) ?? 0;
		}
		const after = (this.start + tutorialWarmupSeconds) * 1000;
		const author = sim.lastAuthor;
		if (author && !author.manual && author.start >= after && author.ok && author.ms <= tutorialReplyDeadlineMs &&
			author.version >= author.expected && (!author.expectedDataset || author.dataset === author.expectedDataset)) {
			this.authorTrace = author;
		}
		if (sim.lastCacheHit && sim.lastCacheHit.start >= after) this.cacheTrace = sim.lastCacheHit;
		if (second < tutorialWarmupSeconds + tutorialSampleSeconds) return null;
		const counts = sim.audienceCounts;
		const readers = counts.readers - this.counts.readers;
		const happyReaders = counts.happyReaders - this.counts.happyReaders;
		return {
			incoming: Math.round(this.incoming / tutorialSampleSeconds),
			capacity: stats.capacity,
			waiting: Math.round(this.waiting / tutorialSampleSeconds),
			p95: sim.p95,
			readers: audienceRow('Readers', readers, happyReaders),
			authors: audienceRow('Authors', counts.authors - this.counts.authors, counts.happyAuthors - this.counts.happyAuthors),
			branches: [this.branches[0] / tutorialSampleSeconds, this.branches[1] / tutorialSampleSeconds] as [number, number],
			authorTrace: this.authorTrace,
			cacheTrace: this.cacheTrace,
			onTimePercent: readers ? (100 * happyReaders) / readers : null,
		};
	}
}

export class Tutorial {
	constructor(readonly introductory = false, private readonly manualAudienceCheck = false) {}

	private lesson: Lesson = 'audience';
	private measurement: Measurement | null = null;
	private observation: LessonReading | null = null;
	private audienceCheck: TutorialAudienceCheck | null = null;
	private databaseBefore: LessonReading | null = null;
	private databaseAfter: LessonReading | null = null;
	private appsBefore: LessonReading | null = null;
	private appsAfter: LessonReading | null = null;
	private ttlMeasurement: TtlMeasurement | null = null;
	private ttlBefore: TtlReading | null = null;
	private ttlAfter: TtlReading | null = null;

	readonly workload: FactoryWorkload = {
		readsPerSecond: () => {
			if (this.introductory) return normalLoad;
			switch (this.lesson) {
				case 'audience': return normalLoad;
				case 'database-pressure':
				case 'ttl':
				case 'cache': return databaseLoad;
				default: return appLoad;
			}
		},
		hot: tutorialProfile.traffic.hot,
		authorEvery: tutorialProfile.traffic.authorEvery,
	};

	get guided() {
		return this.lesson !== 'free';
	}

	canBuild(board: Board, kind: Kind) {
		if (this.introductory)
			return (kind === 'app' || kind === 'primary') && !board.nodes.some(node => node.kind === kind);
		if (!this.guided) return true;
		const scaling = ['balance', 'complete'].includes(this.lesson);
		const limit = kind === 'app' ? (scaling ? 2 : 1)
			: kind === 'primary' ? 1
			: kind === 'cache' && ['cache', 'ttl', 'app-pressure', 'balance', 'complete'].includes(this.lesson) ? 1
			: kind === 'balance' && scaling ? 1 : 0;
		return board.nodes.filter(n => n.kind === kind).length < limit;
	}

	private task(sim: Factory): Task | null {
		if (this.lesson === 'free' || this.lesson === 'complete') return null;
		if (sim.service.phase === 'offline') return { kind: 'restore' };
		const board = sim.board;
		const fiber = board.nodes.find(n => n.kind === 'client')!;
		const [app, secondApp] = board.nodes.filter(n => n.kind === 'app');
		const hasCable = (a: Machine, b: Machine) => board.links.some(([from, to]) => from === a.id && to === b.id);
		if (!app) return build(board, 'app', { x: 240, y: 150 });
		if (this.lesson !== 'balance' && !hasCable(fiber, app)) return connect(fiber, app);
		const db = board.nodes.find(n => n.kind === 'primary');
		if (!db) return build(board, 'primary', { x: 460, y: 270 });
		if (this.lesson === 'audience' || this.lesson === 'database-pressure') {
			if (!hasCable(app, db)) return connect(app, db);
			if (sim.service.phase === 'preparing') return { kind: 'launch' };
			return { kind: 'observe', target: this.lesson === 'audience' ? fiber : db };
		}
		const cache = board.nodes.find(n => n.kind === 'cache');
		if (!cache) return build(board, 'cache', { x: 352, y: 48 });
		if (!hasCable(cache, db)) return connect(cache, db);
		if (!hasCable(app, cache)) return connect(app, cache);
		if (!hasCable(app, db)) return connect(app, db);
		if (this.lesson === 'cache') return { kind: 'observe', target: db };
		if (this.lesson === 'ttl') return { kind: 'tune-cache', target: cache, primary: db };
		if (this.lesson === 'app-pressure') return { kind: 'observe', target: app };
		if (!secondApp) return build(board, 'app', { x: 240, y: 288 });
		if (!hasCable(secondApp, db)) return connect(secondApp, db);
		if (!hasCable(secondApp, cache)) return connect(secondApp, cache);
		const balancer = board.nodes.find(n => n.kind === 'balance');
		if (!balancer) return build(board, 'balance', { x: 112, y: 185 });
		if (!hasCable(balancer, app)) return connect(balancer, app);
		if (!hasCable(balancer, secondApp)) return connect(balancer, secondApp);
		const bypass = [app, secondApp].find(n => hasCable(fiber, n));
		if (bypass) {
			if (!hasCable(fiber, balancer)) return { kind: 'reroute', from: fiber, to: bypass, destination: balancer };
			return { kind: 'disconnect', from: fiber, to: bypass };
		}
		if (!hasCable(fiber, balancer)) return connect(fiber, balancer);
		return { kind: 'observe', target: app, branchFrom: balancer, branchTo: secondApp };
	}

	snapshot(sim: Factory) {
		return {
			introductory: this.introductory,
			lesson: this.lesson,
			task: this.task(sim),
			reading: this.observation,
			audienceCheck: this.audienceCheck,
			databaseBefore: this.databaseBefore,
			databaseAfter: this.databaseAfter,
			appsBefore: this.appsBefore,
			appsAfter: this.appsAfter,
			ttlBefore: this.ttlBefore,
			ttlAfter: this.ttlAfter,
			ttlReady: ttlReady(this.ttlAfter),
			ttlProgress: this.ttlMeasurement?.progress(sim.time),
		};
	}

	invalidate() {
		this.measurement = null;
		this.observation = null;
		this.audienceCheck = null;
		this.ttlMeasurement = null;
		if (this.lesson === 'ttl') this.ttlAfter = null;
	}

	startAudienceCheck(sim: Factory) {
		if (this.lesson !== 'audience' || this.task(sim)?.kind !== 'observe') return false;
		this.invalidate();
		this.measurement = new Measurement(sim.time);
		return true;
	}

	tuneCache(sim: Factory, machine: Machine, seconds: number) {
		const task = this.task(sim);
		if (task?.kind !== 'tune-cache' || task.target.id !== machine.id || !this.ttlBefore ||
			!cacheLifetimes.includes(seconds) || seconds === (machine.cachePolicy?.ttl ?? defaultCachePolicy.ttl))
			return false;
		setCacheLifetime(machine, seconds);
		this.invalidate();
		return true;
	}

	tick(sim: Factory) {
		const task = this.observation ? null : this.task(sim);
		if (this.lesson === 'ttl' && task?.kind !== 'tune-cache') this.invalidate();
		if (task?.kind === 'tune-cache') {
			const ttl = task.target.cachePolicy?.ttl ?? defaultCachePolicy.ttl;
			if (!this.ttlAfter && (!this.ttlBefore || ttl !== this.ttlBefore.ttl)) {
				const start = this.ttlBefore
					? Math.max(sim.time, Math.ceil(sim.cacheSnapshot(task.target.id).lastExpiry / 1000))
					: sim.time;
				this.ttlMeasurement ??= new TtlMeasurement(start, ttl, task.primary.id);
				const reading = this.ttlMeasurement.tick(sim);
				if (reading) {
					this.ttlMeasurement = null;
					if (this.ttlBefore) this.ttlAfter = reading;
					else this.ttlBefore = reading;
				}
				return;
			}
		}
		if (task?.kind === 'observe' && (this.lesson !== 'audience' || !this.manualAudienceCheck))
			this.measurement ??= new Measurement(sim.time);
		sim.tick();
		if (task?.kind !== 'observe') return;
		const result = this.measurement?.sample(sim, task);
		if (!result) return;
		this.measurement = null;
		const { waiting, incoming, capacity, onTimePercent, branches, authorTrace, cacheTrace } = result;
		const readersOnTime = onTimePercent !== null && onTimePercent >= tutorialReadTarget;
		switch (this.lesson) {
			case 'audience':
				this.audienceCheck = { onTimePercent, freshAuthorReplies: authorTrace ? 1 : 0 };
				if (readersOnTime && authorTrace) this.observation = result;
				break;
			case 'database-pressure':
			case 'app-pressure':
				if (incoming > capacity && waiting > 0) this.observation = result;
				break;
			case 'cache':
				if (waiting < this.databaseBefore!.waiting && readersOnTime && cacheTrace && authorTrace) this.observation = result;
				break;
			case 'balance':
				if (waiting < this.appsBefore!.waiting && readersOnTime && authorTrace && branches.every(n => n > 0)) this.observation = result;
				break;
		}
	}

	continue(replayBeforeCacheTuning = false) {
		if (this.lesson === 'complete') {
			this.lesson = 'free';
			return;
		}
		if (this.lesson === 'ttl') {
			if (ttlReady(this.ttlAfter)) {
				this.lesson = 'app-pressure';
				this.invalidate();
			}
			return;
		}
		if (!this.observation) return;
		switch (this.lesson) {
			case 'audience':
				this.lesson = this.introductory ? 'complete' : 'database-pressure';
				break;
			case 'database-pressure':
				this.databaseBefore = this.observation;
				this.lesson = 'cache';
				break;
			case 'cache':
				this.databaseAfter = this.observation;
				this.lesson = replayBeforeCacheTuning ? 'app-pressure' : 'ttl';
				break;
			case 'app-pressure':
				this.appsBefore = this.observation;
				this.lesson = 'balance';
				break;
			case 'balance':
				this.appsAfter = this.observation;
				this.lesson = 'complete';
				break;
		}
		this.invalidate();
	}
}
