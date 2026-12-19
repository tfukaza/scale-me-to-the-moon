import type { RoofSize } from '../../game/resources/node-program';
import { roofInstallation } from './roof-program';
import { cronJobs } from './cron-jobs';
import { crafting, repairsLab, rushLab } from './crafting';
import { blueprints } from './blueprints';
import { kits, joins } from './packages';
import { fleet } from './fleet';
import { records } from './records';
import { line } from './line';
import { menuChapters } from '../../campaign/chapters';
import { path } from './path';
import { practiceRoofs } from './practice-roof';
import { juniorFleet } from './junior-fleet';
import { juniorPath } from './junior-path';
import { juniorRecords } from './junior-records';
import { juniorLine } from './junior-line';
import { juniorIndex } from './junior-index';
import { kitPath } from './kit-path';
import { kitLine } from './kit-line';
import { kitRecords } from './kit-records';
import { kitStamps } from './kit-stamps';
import { platformLab } from './kit-platform';
import type { Application, OrderCard, Line, Receipt } from './types';

export interface Shift {
	/** Present on a goal of a long-running Campaign installation. */
	premise?: string;
	followup?: string;
	/** A guided stage. Menus mark it with the book and the floor coaches each step. */
	tutorial?: boolean;
	card: OrderCard;
	rank: string;
	chapter: string;
	key: string;
	total: number;
	level?: number;
	bonus?: boolean;
	measure(pins: readonly number[], seed?: number, size?: RoofSize): Receipt;
}
/** Strip the ticket once, before the application sees the workload. The
 * player can reuse it with any installation or measurement seed. */
export function bindBoard<T extends OrderCard>(card: T, run: Line<T>['run']) {
	const { id, goal, title, brief, promise, lesson, start, ...application } = card;
	// The rest operator preserves the actual union variant at runtime.
	const profile = application as Application<T>;
	return {
		card,
		measure: (pins: readonly number[], seed = 7143, size?: RoofSize) => run(roofInstallation(profile, size), pins, seed),
	};
}

export function register<T extends OrderCard>(line: Line<T>) {
	return line.cards.map((card) => {
		const other = line.extra?.get(card);
		return { ...bindBoard(card, line.run), extra: other ? bindBoard(other, line.run) : undefined };
	});
}
export const extras = new Map<Shift, Shift>();
const entries = [...register(practiceRoofs(path)), ...register(fleet), ...register(records), ...register(line)];
export const syllabus = [
	{ tier: 'New Grad', title: 'Your first web server', id: 'first-server', workloads: ['first-server'] },
	...menuChapters('New Grad'),
	...menuChapters('Junior'),
];
export const shifts: Shift[] = syllabus.flatMap((c) =>
	c.workloads.flatMap((_, i) => {
		const shift = entries.find((e) => e.card.id === c.id && e.card.goal === i + 1);
		if (!shift) return [];
		const { extra, ...data } = shift;
		const base: Shift = {
			...data,
			rank: c.tier,
			chapter: c.title,
			key: c.id + '/' + (i + 1),
			total: c.workloads.length,
		};
		if (extra) extras.set(base, { ...base, ...extra, key: base.key + '/extra', bonus: true });
		return [base];
	}),
);
export const urlFor = ({ card, bonus, level }: Shift) =>
	'?chapter=' + card.id + '&goal=' + card.goal + (bonus ? '&extra=1' : '') + (level ? '&mode=kits' : '');

function lab(chapter: string, entries: ReturnType<typeof register>): Shift[] {
	return entries.map(({ extra, ...data }) => {
		const { card } = data;
		const base: Shift = {
			...data,
			rank: 'Lab',
			chapter,
			key: card.id + '/' + card.goal,
			total: entries.length,
		};
		if (extra) extras.set(base, { ...base, ...extra, key: base.key + '/extra', bonus: true });
		return base;
	});
}
export const experiments = lab('Rocket kits', [
	...register(kits),
	...register(joins),
	...register(blueprints),
]);
export const cronLab = lab('Cron jobs', register(cronJobs));
export const playable = [...shifts, ...experiments, ...cronLab];

// The course has its own practice memory. Compare either version of a goal
// without replacing the other one's design or touching campaign progress.
const workshop = [
	...register(practiceRoofs(kitPath)),
	...register(kitRecords),
	...register(kitLine),
	...register(kitStamps),
	...register(practiceRoofs(juniorPath)),
	...register(juniorRecords),
	...register(juniorFleet),
	...register(juniorLine),
	...register(juniorIndex),
];
// A separate bench can change the available sockets without changing the core campaign.
const benches = [...register(platformLab), ...register(crafting), ...register(repairsLab), ...register(rushLab)];
export const kitShifts: Shift[] = shifts.map((s) => {
	const entry = workshop.find((e) => e.card.id === s.card.id && e.card.goal === s.card.goal);
	if (!entry) throw new Error('Missing kit board ' + s.key);
	const base: Shift = {
		...s,
		card: entry.card,
		measure: entry.measure,
		key: 'kits/' + s.key,
		level: syllabus.filter((c) => c.tier === s.rank).findIndex((c) => c.id === s.card.id) + 1,
	};
	const extra = entry.extra ?? benches.find(({ card }) => card.id === s.card.id && card.goal === s.card.goal);
	if (extra) extras.set(base, { ...base, ...extra, key: base.key + '/extra', bonus: true });
	return base;
});
export const gradKits = kitShifts.filter((s) => s.rank === 'New Grad');
export const juniorKits = kitShifts.filter((s) => s.rank === 'Junior');
