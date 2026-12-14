import { clusterCards, clusterRun, type ClusterCard } from './fleet-cluster';
import { calendarCards, calendarRun, type CalendarCard } from './fleet-calendar';
import { growthCards, growthRun, type GrowthCard } from './fleet-growth';
import type { Line } from './types';

export type FleetCard = ClusterCard | CalendarCard | GrowthCard;
export const fleet: Line<FleetCard> = {
	cards: [...clusterCards, ...calendarCards, ...growthCards],
	run(card, pins, seed) {
		switch (card.kind) {
			case 'cluster':
				return clusterRun(card, pins, seed);
			case 'calendar':
				return calendarRun(card, pins, seed);
			case 'growth':
				return growthRun(card, pins, seed);
		}
	},
};
