import { nearestOpenTile } from '../factory/topology';
import type { ObjectiveCue } from './guided-scripts';
import type { Installation, Installed } from './equipment';

export type WorkshopStep =
	| (Extract<ObjectiveCue, { kind: 'build' }> & { text: string })
	| { kind: 'inspect'; station: Installed; point: string; text: string }
	| { kind: 'wire'; from: string; to: string; remove: boolean; text: string }
	| { kind: 'measure'; text: string };

export function measureStep(text = 'Select Measure to check the customer goals.'): WorkshopStep {
	return { kind: 'measure', text };
}

export function placementFor(board: Installation, cue: Extract<ObjectiveCue, { kind: 'build' }>) {
	if (cue.spot) return nearestOpenTile(board, cue.spot);
	const ref = board.nodes.find(node => node.tool === cue.near);
	if (!ref) return;
	const far = cue.tool === 'pool' ? 'db' : cue.tool === 'cdn' ? 'app' : undefined;
	const other = far && board.nodes.find(node => node.tool === far);
	// Offset from the direct cable so the player can still see and remove it.
	return nearestOpenTile(board, other
		? { x: (ref.x + other.x) / 2, y: (ref.y + other.y) / 2 + 112 }
		: { x: ref.x + (cue.tool === cue.near ? 0 : 144), y: ref.y + 144 });
}

export function wireStep(board: Installation, cue: Extract<ObjectiveCue, { from: unknown }>, text: string): WorkshopStep | undefined {
	const from = cue.from(board);
	if (!from) return;
	const remove = cue.kind === 'disconnect';
	const to = typeof cue.to === 'function' ? cue.to(board) : board.nodes.find(node =>
		node.tool === cue.to && board.links.some(([a,b]) => a === from.id && b === node.id) === remove);
	return to && { kind: 'wire', from: from.id, to: to.id, remove, text };
}
