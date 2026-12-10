import type { Board, Machine } from './topology';

export interface FloorState {
	board: Board;
	controlOwners?: ReadonlyMap<string, string>;
	flow: ReadonlyMap<string, number>;
	replyFlow: ReadonlyMap<string, number>;
	queue(node: Machine): number;
	condition(id: string): string;
}
