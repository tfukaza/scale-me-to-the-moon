import type { Board, Machine } from './topology';
import type { CacheReading } from './cache-window';
import type { ConnectionReading } from './connection-pool';
import type { TrafficView } from '../game/traffic';
import type { QueueLine } from '../game/resources/broker';

export interface FloorState {
	board: Board;
	controlOwners?: ReadonlyMap<string, string>;
	/** Messages per cable in the last metered interval. */
	flow: ReadonlyMap<string, number>;
	replyFlow: ReadonlyMap<string, number>;
	/** Every packet's cable crossings and machine stays, which the floor plays back. */
	traffic?: TrafficView;
	queue(node: Machine): number;
	/** Recorded broker positions and actual release slots, including simultaneous departures. */
	readLine?(id: string): QueueLine | undefined;
	recentRefusal?(id: string): boolean;
	condition(id: string): string;
	/** Optional customer-facing label for work currently in service at each machine. */
	workLabels?: ReadonlyMap<string, string>;
	/** Recent hits and misses at a cache machine, when the simulation tracks them. */
	cache?(id: string): CacheReading | undefined;
	connections?(id: string): ConnectionReading | undefined;
	/** Limits drawn as rows of slots under a machine, such as a send buffer or worker threads. */
	slots?(id: string): readonly SlotRow[] | undefined;
}
/**
 * A machine's limit drawn as `capacity` outlines that its packets fill, such as a send buffer or a server's admission
 * slots. The first `serviceSlots` are where packets are served (the link's wire, the server's threads) and are drawn
 * brighter; the rest hold packets waiting their turn.
 */
export interface SlotRow {
	readonly label: string;
	readonly capacity: number;
	readonly serviceSlots: number;
}
