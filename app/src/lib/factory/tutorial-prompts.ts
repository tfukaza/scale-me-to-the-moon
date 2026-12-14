import { machines, type Kind } from './topology';
import type { LessonReading, Tutorial } from './tutorial';

export type TutorialAction = 'next' | 'skip-controls' | 'cache-trace' | 'author-trace' | 'stale-trace' | 'open-cache' | 'scenarios';
interface Comparison {
	label: string;
	before: string;
	after: string;
}
export interface TutorialMessage {
	selector: string;
	text: string;
	/** Everything the bubble must stay clear of, when the target is one part of a larger thing. */
	anchor?: string;
	destination?: string;
	action?: { id: TutorialAction; label: string };
	extra?: { id: TutorialAction; label: string }[];
	comparison?: Comparison[];
}

function queueRow(label: string, before: LessonReading, after: LessonReading): Comparison {
	return { label, before: String(before.waiting), after: String(after.waiting) };
}

function satisfactionRows(before: LessonReading, after: LessonReading): Comparison[] {
	const percent = (value: number | null) => value === null ? '—' : value + '%';
	return [
		{ label: 'Readers satisfied', before: percent(before.readers.satisfaction), after: percent(after.readers.satisfaction) },
		{ label: 'Authors satisfied', before: percent(before.authors.satisfaction), after: percent(after.authors.satisfaction) },
	];
}

function compare(before: LessonReading, after: LessonReading, queue: string): Comparison[] {
	return [
		queueRow(queue, before, after),
		{ label: 'Successful read response p95', before: before.p95 === null ? '—' : before.p95 + ' ms', after: after.p95 === null ? '—' : after.p95 + ' ms' },
		...satisfactionRows(before, after),
	];
}

const control = (id: string) => '[data-teach="' + id + '"]';
const machine = (id: string) => '[data-id="' + id + '"]';
const at = (selector: string, text: string): TutorialMessage => ({ selector, text });
const next = (selector: string, text: string, label: string): TutorialMessage => ({
	selector, text, action: { id: 'next', label },
});

export const tutorialControls: readonly TutorialMessage[] = [
	{
		...next(control('menu'), 'Use Menu beside the clock to find Controls & guide or browse Scenarios. Esc also opens the menu from the board.', 'Continue'),
		extra: [{ id: 'skip-controls', label: 'Skip controls' }],
	},
	next(control('clock'), 'Use Pause to freeze the clock and traffic while you look around. Play resumes from the same point. Choose a speed beside it, from 1× to 256×, to change the simulation speed.', 'Start building'),
];

export function tutorialPrompt(
	state: ReturnType<Tutorial['snapshot']>,
	ui: {
		selected: string;
		paletteOpen: boolean;
		placing: Kind | null;
		wiring: boolean;
		monitorOpen: boolean;
		source: string;
		cable: string;
		viewedCache: number;
		viewedAuthor: number;
		viewingStale: boolean;
	},
): TutorialMessage | null {
	const { introductory, lesson, task, reading, databaseBefore, databaseAfter, appsBefore, appsAfter, ttlBefore } = state;
	if (lesson === 'complete' && databaseBefore && databaseAfter && appsBefore && appsAfter) {
		return {
			...next(control('menu'), 'You fixed two bottlenecks and tuned the cache. Try Cache expiry in the New Grad workshops to compare freshness and database load.', 'Keep building'),
			comparison: [
				queueRow('Database queue at 76 reads/s', databaseBefore, databaseAfter),
				queueRow('App queue at 116 reads/s', appsBefore, appsAfter),
				...satisfactionRows(appsBefore, appsAfter),
			],
			extra: [{ id: 'scenarios', label: 'Scenarios' }],
		};
	}
	if (!task) return null;
	if (task.kind === 'restore') return at(control('menu'), 'Open Menu and choose Restore to accept public traffic again. This downtime counts toward uptime.');

	if (task.kind === 'build') {
		const name = machines[task.machine].name.toLowerCase();
		if (ui.paletteOpen) return at(control(task.machine), 'Select the ' + name + '.');
		if (ui.placing === task.machine) return at(control('tile'), 'Place the ' + name + ' here or on another free tile.');
		const guidance = {
			app: lesson === 'balance' ? 'Add a second app server to share the work.' : 'Open Build to add an app server. It will answer requests from the modem.',
			primary: 'Open Build to add the primary database where Rae can save her correction.',
			cache: 'Open Build to add a cache. It can serve repeat reads from memory.',
			balance: 'Add a load balancer to distribute public requests across the two app servers.',
		};
		return at(control('build'), guidance[task.machine]);
	}

	if (task.kind === 'connect' || task.kind === 'reroute' || task.kind === 'disconnect') {
		if (ui.placing || ui.paletteOpen) return at(control('build'), 'Press Escape to cancel placement or close Build to reach the cable handles.');
		const line = task.from.id + '>' + task.to.id;
		if (task.kind === 'reroute' || task.kind === 'disconnect') {
			const end = '[data-cable-end="destination"][data-cable-link="' + line + '"]';
			if (task.kind === 'disconnect') return at('.cut-wire', 'Select × to remove the direct cable so all traffic goes through the load balancer.');
			if (ui.cable === line) return at(machine(task.destination.id), 'Drop the cable on the load balancer to move live traffic to both servers.');
			return {
				...at(end, 'Drag this end of the fiber cable from the app server to the load balancer. The new route is ready.'),
				destination: machine(task.destination.id),
			};
		}
		if (!ui.source) {
			const authorCable = task.from.kind === 'app' && task.to.kind === 'primary' &&
				(lesson === 'cache' || lesson === 'ttl' || lesson === 'app-pressure' || lesson === 'balance');
			const source = '[data-cable-source="' + task.from.id + '"]';
			// The modem has one jack, so pulling on the modem itself starts its cable.
			const instructions = (task.from.kind === 'client'
				? 'Drag from the modem onto ' + task.to.label + '. You can also tap its rim, then the destination, or use Enter on each.'
				: 'Drag from the rim onto ' + task.to.label + '. You can also tap the rim, then the destination, or use Enter on each.');
			return {
				...at(source, authorCable
					? 'Keep writes and author rereads on the primary to preserve read-your-writes. ' + instructions
					: instructions),
				anchor: source + ', ' + machine(task.from.id),
				destination: machine(task.to.id),
			};
		}
		if (task.from.kind === 'client' && ui.source === task.to.id && !ui.cable)
			return at(machine(task.from.id), 'Release on the modem to connect.');
		if (ui.source !== task.from.id || ui.cable)
			return at(machine(ui.source), 'Drop over the same machine to cancel this drag.');
		return at(machine(task.to.id), 'Release on ' + task.to.label + ' or focus it and press Enter to connect.');
	}

	if (task.kind === 'tune-cache') {
		if (ui.selected === task.target.id) return null;
		const extra: TutorialMessage['extra'] = [];
		if (ttlBefore?.staleTrace && !ui.viewingStale) extra.push({ id: 'stale-trace', label: 'Inspect stale reply' });
		extra.push({ id: 'open-cache', label: 'Open cache' });
		if (ui.monitorOpen) return {
			...at(control('monitor-panel'), ui.viewingStale
				? 'The reader got a fast reply with an older version. The author reads the latest version from the primary.'
				: 'Open the cache to compare how quickly public readers see the latest version.'),
			extra,
		};
		return {
			...at(machine(task.target.id), ttlBefore ? 'Open the cache to compare freshness and primary load.'
				: 'A cached copy can stay in use after an edit. Watch the 8-second lifetime while new editions are published.'),
			extra,
		};
	}
	if (task.kind !== 'observe') return null;
	const { target } = task;
	if (lesson === 'audience') {
		if (!reading) return at(control(introductory ? 'run-forecast' : 'uptime'), introductory
			? 'Select Measure to sample reader latency and check read-your-writes for authors.'
			: 'Watch the fiber audience. Readers need a page within 200 ms. An author must get their latest edit back within 200 ms.');
		if (introductory) return null;
		if (ui.wiring || ui.placing || ui.paletteOpen)
			return at(machine(target.id), 'Press Escape to cancel the current action, then inspect the modem.');
		if (ui.selected !== target.id) return at(machine(target.id), 'Open the modem to see who is visiting.');
		return next(control('inspector'), 'Readers want their page within 200 ms. Authors need the latest saved version within 200 ms. Visits and satisfaction are tracked for each group.', 'Grow audience');
	}

	if (lesson === 'database-pressure' || lesson === 'app-pressure') {
		const database = lesson === 'database-pressure';
		const title = database ? 'primary database' : 'first app server';
		if (ui.wiring || ui.placing || ui.paletteOpen)
			return at(machine(target.id), 'Press Escape to cancel the current action, then inspect the ' + title + '.');
		if (ui.selected !== target.id)
			return at(machine(target.id), 'Traffic has grown. Inspect the ' + title + ' and compare Incoming with Capacity.');
		if (!reading) return at(control('machine-load'), 'Watch the queue as incoming traffic crosses the capacity marker.');
		return next(
			control('machine-load'),
			reading.waiting + ' requests waited on average. ' +
				(database ? 'Serve repeat reads from a cache to take work off the database.' : 'Distribute requests across two app servers to clear the queue.'),
			database ? 'Build a cache' : 'Add a second server',
		);
	}

	if (lesson === 'cache' && databaseBefore) {
		if (!reading) return at(machine(target.id), 'Traffic is still at 76 reads/s. Give the cache time to fill and the database queue time to drain.');
		const cacheSeen = ui.viewedCache === reading.cacheTrace?.id;
		const authorSeen = ui.viewedAuthor === reading.authorTrace?.id;
		return {
			selector: control(ui.monitorOpen ? 'monitor-panel' : 'monitor'),
			text: 'Follow a reader to the cache and an author to the primary.',
			comparison: compare(databaseBefore, reading, 'Database queue'),
			action: cacheSeen && authorSeen ? { id: 'next', label: 'Tune cache freshness' } : undefined,
			extra: [
				{ id: 'cache-trace', label: 'Reader trace' },
				{ id: 'author-trace', label: 'Author trace' },
			],
		};
	}

	if (lesson === 'balance' && appsBefore && task.branchFrom) {
		if (!reading) return at(machine(task.branchFrom.id), 'Watch the two branches. The load balancer now sends requests to both servers while demand holds at 116 reads/s.');
		const [first, second] = reading.branches.map(n => Math.round(n));
		return {
			...next(control('monitor'), 'The two branches carried ' + first + ' and ' + second + ' requests/s. The app queue fell and an author received their latest edit within 200 ms.', 'Finish tutorial'),
			comparison: compare(appsBefore, reading, 'App queue'),
		};
	}
	return null;
}
