import type { AccessScenario } from './access-scenarios';
import { fiberMount, restoreBoardLayout, type Board } from './topology';

export function accessBoard(scenario: AccessScenario): Board {
	const board: Board = {
		squareDeck: true,
		authorPrimary: true,
		replicaShare: 0,
		nodes: [
			{ id: 'clients', kind: 'client', label: 'Requests', ...fiberMount, level: 1 },
			{ id: 'edge', kind: 'app', label: 'Node.js access policy', art: 'nodejs', x: 188, y: 178, level: 1 },
			{ id: 'store', kind: 'primary', label: 'PostgreSQL records', art: 'postgresql', x: 440, y: 178, level: 1 },
		],
		links: [['clients', 'edge'], ['edge', 'store']],
	};
	if (scenario.cached) {
		board.nodes.push({ id: 'cache', kind: 'cache', label: 'Shared preview cache · Redis', art: 'redis', x: 328, y: 40, level: 1 });
		board.links.push(['edge', 'cache']);
	}
	restoreBoardLayout(board);
	return board;
}
