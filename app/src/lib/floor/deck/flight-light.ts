import type { TrafficLeg } from '../../game/traffic';
import { partLight } from './grid-cargo';

/** The colour of the light a message sends down a fiber, by what the message is. */
export const light = {
	fault: '#ff695e',
	reply: '#a5edff',
	urgent: '#f2a8ab',
	job: '#82e5c4',
	request: '#fff5dc',
};

export function flightLight(leg: TrafficLeg) {
	return leg.lost ? light.fault : partLight(leg.cargo) ?? (leg.reply ? light.reply : light.request);
}
