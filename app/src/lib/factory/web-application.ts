import { AppStation, type Application } from '../game/stations/app';
import { webStation as standard } from '../game/stations';
import { mediaOperations } from './media-application';
import type { Machine } from './topology';

export function stationsFor(operations: Application) {
	const app = new AppStation(operations);
	return (node: Machine) => node.kind === 'app' ? app : standard(node);
}
export const webStation = stationsFor(mediaOperations);
