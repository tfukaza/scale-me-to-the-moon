import { Tutorial, tutorialBoard } from '../tutorial';
import { Factory } from '../engine';
import { offers, place, link, machines, type Machine } from '../topology';
import { changeService, newService } from '../service';
import { action, cacheLifetimeChoice, panel, playIntervals, type FloorTrial, type FloorSetting } from './trial';
import { cacheLookupLabel, defaultCachePolicy } from '../cache-policy';
import { ttlRows, ttlSampleSeconds } from '../tutorial-cache';

export const cacheTutorialVersion = 1;

export class TutorialDistrict implements FloorTrial {
	readonly board = tutorialBoard();
	private lesson = new Tutorial();
	private sim = new Factory(this.board, offers[0], 7143, newService('preparing'), this.lesson.workload);
	private showingStale = false;
	replayBeforeCacheTuning = false;
	get time() {
		return this.sim.time;
	}
	now = 0;
	/** The lesson is over once the clock has caught up with the last second it played. */
	get done() {
		return (this.time >= 360 || this.lesson.snapshot(this.sim).lesson === 'free') && this.now >= this.sim.now;
	}
	get flow() {
		return this.sim.flow;
	}
	get replyFlow() {
		return this.sim.replyFlow;
	}
	get traffic() {
		return this.sim.traffic;
	}
	/** The lesson takes its readings once a second, so it plays a whole second as the clock enters it. */
	advanceTo(ms: number) {
		this.now = playIntervals(ms, this.reached, this.step);
	}
	private readonly reached = () => this.sim.now;
	private readonly step = () => {
		if (this.time < 360 && this.lesson.snapshot(this.sim).lesson !== 'free') this.lesson.tick(this.sim);
	};
	queue(n: Machine) {
		return this.sim.queue(n);
	}
	condition(id: string) {
		return this.sim.condition(id);
	}
	view() {
		const { task, reading, lesson, ttlBefore, ttlAfter, ttlProgress, ttlReady } = this.lesson.snapshot(this.sim);
		const settings: FloorSetting[] = [];
		if (reading || lesson === 'complete')
			settings.push(action('Continue lesson', () => this.lesson.continue(this.replayBeforeCacheTuning)));
		else if (task) {
			switch (task.kind) {
				case 'build':
					settings.push(
						action('Install ' + machines[task.machine].name, () =>
							place(this.board, task.machine, task.spot.x, task.spot.y),
						),
					);
					break;
				case 'connect':
					settings.push(
						action('Connect ' + task.from.label + ' to ' + task.to.label, () =>
							link(this.board, task.from, task.to),
						),
					);
					break;
				case 'reroute':
				case 'disconnect':
					settings.push(
						action('Reroute public traffic', () => {
							this.board.links = this.board.links.filter(
								([a, b]) => a !== task.from.id || b !== task.to.id,
							);
							if (task.kind === 'reroute') link(this.board, task.from, task.destination);
						}),
					);
					break;
				case 'launch':
				case 'restore':
					settings.push(action('Bring service online', () => {
						changeService(this.sim.service);
						this.lesson.invalidate();
					}));
					break;
				case 'tune-cache': {
					const stale = ttlBefore?.staleTrace;
					const compare = ttlAfter ? ttlRows(ttlAfter) : [];
					if (ttlBefore) settings.push(cacheLifetimeChoice(task.target.cachePolicy?.ttl ?? defaultCachePolicy.ttl, seconds => {
						if (this.lesson.tuneCache(this.sim, task.target, seconds)) this.showingStale = false;
					}));
					if (stale) settings.push(action(this.showingStale ? 'Hide stale reply' : 'Inspect stale reply', () => {
						this.showingStale = !this.showingStale;
					}));
					settings.push(action('Grow audience again', () => this.lesson.continue(), !ttlReady));
					let detail = ttlAfter ? (ttlReady ? 'Both targets met.' : 'Adjust the lifetime and try another sample.') : undefined;
					if (ttlProgress) detail = ttlProgress.waiting ? 'Waiting for older copies to expire.'
						: ttlProgress.sampled === ttlSampleSeconds ? 'Finishing the measured reads.'
						: 'Measuring ' + ttlProgress.sampled + ' / ' + ttlSampleSeconds + ' seconds.';
					if (this.showingStale && stale?.cacheLookup) {
						detail = 'Reader got v' + stale.version + ' in ' + stale.ms + ' ms. Latest acknowledged at request start was v' +
							stale.expected + '. ' + cacheLookupLabel(stale.cacheLookup) + '. Authors read directly from the primary.';
					}
					return panel(
						'At 76 reads/s, aim for 80% fresh replies and 95% answered within 200 ms. A shorter TTL can refresh copies sooner and send more reads to storage.',
						ttlBefore ? ttlRows(ttlBefore).map((row, i) => ({
							label: row.label, value: row.value + ' → ' + (compare[i]?.value ?? '—'),
						})) : [],
						settings, detail,
					);
				}
			}
		}
		return panel(
			lesson === 'complete' ? 'Next, try Archive Night to keep reads fresh during a storage slowdown.'
				: 'Build a publishing service and measure its database and app queues as the audience grows.',
			[
				{ label: 'Served', value: this.sim.lastThroughput, unit: '/s' },
				{ label: 'Successful response p95', value: this.sim.p95 ?? '—', unit: this.sim.p95 === null ? '' : ' ms' },
			],
			settings,
			task?.kind === 'observe' ? 'Measuring ' + task.target.label : undefined,
		);
	}
	inspect(n: Machine) {
		return panel(n.label, [{ label: 'Queue', value: this.queue(n) }]);
	}
	replay() {
		return new TutorialDistrict();
	}
}
