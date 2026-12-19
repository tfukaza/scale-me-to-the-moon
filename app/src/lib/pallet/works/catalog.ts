import type { RoofSize } from '../../game/resources/node-program';
import { roofInstallation } from './roof-program';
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
export const urlFor = ({ card }: Shift) => '?chapter=' + card.id + '&goal=' + card.goal;
