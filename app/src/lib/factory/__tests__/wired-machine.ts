import { link, place, type Board, type Kind } from '../topology';

// A standard installed layout for throughput and outage tests.
export function wiredMachine(board: Board, kind: Kind, x: number, y: number) {
	const node = place(board, kind, x, y)!;
	for (const other of board.nodes) {
		if (kind === 'cache' || kind === 'replica') {
			if (other.kind === 'app') link(board, other, node);
			if (kind === 'cache' && other.kind === 'primary') link(board, node, other);
		}
		if (kind === 'app' && other.kind === 'balance') link(board, other, node);
		if (kind === 'app' && other.kind === 'primary') link(board, node, other);
		if (kind === 'router' && other.kind === 'balance') link(board, node, other);
	}
	return node;
}
