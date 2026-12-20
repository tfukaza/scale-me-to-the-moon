import type { RoofSize } from '../../game/resources/node-program';
import { roofInstallation } from './roof-program';
import { deriveCard, emptyBuild } from './build-graph';
import type { Application, Build, OrderCard, Line, Receipt } from './types';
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
	/** A palette card's construction, measured with its setting and roof pins. */
	measureBuild?(build: Build, pins: readonly number[], seed?: number, size?: RoofSize): Receipt;
}
/** Strip the ticket once, before the application sees the workload. The
 * player can reuse it with any installation or measurement seed. */
export function bindBoard<T extends OrderCard>(card: T, run: Line<T>['run']) {
	const { id, goal, title, brief, promise, lesson, start, startBuild, ...application } = card;
	// The rest operator preserves the actual union variant at runtime.
	const profile = application as Application<T>;
	// The same application, on the fixed-shape card the build stands for.
	const measureBuild = (build: Build, pins: readonly number[], seed = 7143, size?: RoofSize) =>
		run(roofInstallation(deriveCard(profile, build), size), pins, seed);
	// A palette card measured by pins alone stands on its starting construction.
	const initial = card.palette ? startBuild ?? emptyBuild() : undefined;
	return {
		card,
		measure: (pins: readonly number[], seed = 7143, size?: RoofSize) =>
			initial ? measureBuild(initial, pins, seed, size) : run(roofInstallation(profile, size), pins, seed),
		measureBuild,
	};
}

export function register<T extends OrderCard>(line: Line<T>) {
	return line.cards.map((card) => bindBoard(card, line.run));
}
export const urlFor = ({ card }: Shift) => '?chapter=' + card.id + '&goal=' + card.goal;
