import { expect, it } from 'vitest';
import { chapters } from '../chapters';
import { attach, install, validInstallation } from '../equipment';
import { guidedScripts } from '../guided-scripts';
import { placementFor, wireStep } from '../workshop-guide';
import { starterInstallation } from '../workshop-design';
import { deckBounds, footprintOccupied, growDeckFor } from '../../factory/topology';

function start(id: string) {
	return starterInstallation(chapters.find(chapter => chapter.workloads.includes(id))!, id);
}

it.each(['lose-an-app', 'connection-pool', 'morning-rush', 'edge-opening'])('guides physical edits on %s', id => {
	const board = start(id);
	let wires = 0;
	for (const { cue, detail, done } of guidedScripts[id].objectives) {
		if (cue.kind === 'build') {
			const spot = placementFor(board, cue)!;
			expect(footprintOccupied(board, spot)).toBe(false);
			install(board, cue.tool, spot.x, spot.y);
			expect(placementFor(board, { ...cue, spot })).not.toEqual(spot);
		} else if ('from' in cue) {
			const step = wireStep(board, cue, detail);
			if (step?.kind !== 'wire') throw new Error(detail);
			if (step.remove) board.links = board.links.filter(([a,b]) => a !== step.from || b !== step.to);
			else attach(board, board.nodes.find(n => n.id === step.from)!, board.nodes.find(n => n.id === step.to)!);
			expect(done({ board, passed: false, looked: true, metrics: {} }), detail).toBe(true);
			wires++;
		}
	}
	expect(wires).toBeGreaterThanOrEqual(2);
});

it('keeps expanded workshop tiles on the restored floor', () => {
	const board = start('lose-an-app');
	const x = deckBounds(board).width + 80;
	growDeckFor(board, x);
	install(board, 'app', x, 160);
	const saved: unknown = JSON.parse(JSON.stringify(board));
	if (!validInstallation(saved, 'Junior')) throw new Error('Invalid save');
	expect(deckBounds(saved).width).toBeGreaterThan(x);
});
