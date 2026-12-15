import { seniorClusters, hybridBurst, interruptedBurst, type Cluster } from './advanced-fleet-cluster';
import { seniorCalendars, staffCalendars, runCalendar, type Calendar } from './advanced-fleet-calendar';
import { runCluster } from './advanced-fleet-run';
import type { Line } from './types';

export type AdvancedFleetCard = Cluster | Calendar;
export const advancedFleet: Line<AdvancedFleetCard> = {
	cards: [...seniorClusters, ...seniorCalendars, hybridBurst, ...staffCalendars],
	extra: new Map([[hybridBurst, interruptedBurst]]),
	run: (card, pins, seed) =>
		card.kind === 'infrastructure' ? runCluster(card, pins, seed) : runCalendar(card, pins, seed),
};
