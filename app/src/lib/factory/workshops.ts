import { machines, type Board } from './topology';

export function validBoard(board: Board | undefined): board is Board {
	return (
		!!board &&
		Array.isArray(board.nodes) &&
		Array.isArray(board.links) &&
		board.nodes.every(
			(n) =>
				n &&
				Object.hasOwn(machines, n.kind) &&
				typeof n.id === 'string' &&
				typeof n.label === 'string' &&
				Number.isFinite(n.level) &&
				n.level > 0 &&
				Number.isFinite(n.x) &&
				Number.isFinite(n.y),
		) &&
		board.nodes.some((n) => n.kind === 'client') &&
		board.links.every((pair) => Array.isArray(pair) && pair.length >= 2)
	);
}
