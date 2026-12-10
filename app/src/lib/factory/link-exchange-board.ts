import { stackLabel, type StackArt } from './stack-art';
import { fiberMount, restoreBoardLayout, type Board } from './topology';

export function exchangeBoard(service = 'Link service', store = 'Link database', engine: StackArt = 'dynamodb'): Board {
	const board: Board = {
		squareDeck: true, authorPrimary: true, replicaShare: 0,
		nodes: [
			{ id: 'clients', kind: 'client', label: 'Public fiber', ...fiberMount, level: 1 },
			{ id: 'edge', kind: 'app', label: stackLabel(service, 'nodejs'), art: 'nodejs', x: 132, y: 178, level: 1 },
			{ id: 'store', kind: 'primary', label: stackLabel(store, engine), art: engine, x: 262, y: 178, level: 2 },
		], links: [['clients', 'edge'], ['edge', 'store']],
	};
	for (let i = 0; i < 4; i++) {
		const id = 'p' + i;
		board.nodes.push({ id, kind: 'report', label: 'Partition ' + (i + 1),
			x: 465, y: -40 + i * 145, level: 1 });
		board.links.push(['store', id]);
	}
	restoreBoardLayout(board);
	return board;
}
