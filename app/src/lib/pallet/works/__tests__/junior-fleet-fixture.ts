import { fleet } from '../fleet';
import { fleetWins as layouts } from './fleet-wins';

/** Reuse the original placements so a change in physics cannot quietly alter a passing design. */
export const fleetWins: Record<string, number[]> = Object.fromEntries(
	fleet.cards.map((card, i) => [card.id + '/' + card.goal, [...layouts[i]]]),
);
