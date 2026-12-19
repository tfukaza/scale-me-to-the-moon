import type { RoofSize } from '../../game/resources/node-program';
import { roofInstallation } from './roof-program';
import { menuChapters } from '../../campaign/chapters';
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
	return line.cards.map((card) => bindBoard(card, line.run));
}
const syllabus = [
	{ tier: 'New Grad', title: 'Your first web server', id: 'first-server', workloads: ['first-server'] },
	...menuChapters('New Grad'),
	...menuChapters('Junior'),
];
export const urlFor = ({ card }: Shift) => '?chapter=' + card.id + '&goal=' + card.goal;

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
/** The New Grad and Junior boards in syllabus order. */
export const kitShifts: Shift[] = syllabus.flatMap((c) => {
	const level = syllabus.filter((o) => o.tier === c.tier).indexOf(c) + 1;
	return c.workloads.flatMap((_, i) => {
		const entry = workshop.find((e) => e.card.id === c.id && e.card.goal === i + 1);
		if (!entry) return [];
		return [{ ...entry, rank: c.tier, chapter: c.title, key: 'kits/' + c.id + '/' + (i + 1), total: c.workloads.length, level }];
	});
});
