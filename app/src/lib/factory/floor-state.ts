import type { Board, Machine } from './topology';
import type { CacheReading } from './cache-window';
import type { ConnectionReading } from './connection-pool';
import type { TrafficView } from '../game/traffic';
import type { SlotRow } from './traffic-playback';

export interface FloorState {
	board: Board;
	controlOwners?: ReadonlyMap<string, string>;
	/** Messages per cable in the last metered interval. */
	flow: ReadonlyMap<string, number>;
	replyFlow: ReadonlyMap<string, number>;
	/** Every packet's cable crossings and machine stays, which the floor plays back. */
	traffic?: TrafficView;
	queue(node: Machine): number;
	condition(id: string): string;
	/** Recent hits and misses at a cache machine, when the simulation tracks them. */
	cache?(id: string): CacheReading | undefined;
	connections?(id: string): ConnectionReading | undefined;
	/** Limits drawn as rows of slots under a machine, such as a send buffer or worker threads. */
	slots?(id: string): readonly SlotRow[] | undefined;
}
