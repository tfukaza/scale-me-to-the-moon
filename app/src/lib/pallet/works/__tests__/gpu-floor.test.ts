import { expect, it } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { staffAIWins } from './staff-ai-wins';

const serving = (goal: number) => campaign.find(s => s.key === 'kits/llm-serving/' + goal)!;

it('keeps the same carton in each socket across first token, release and rewind', () => {
	const board = serving(1);
	expect(new Playback(board, board.card.start).passed).toBe(false);
	const p = new Playback(board, staffAIWins[6]);
	expect(p.passed).toBe(true);
	const gpu = p.stations[3].worker!;
	for (const [ms, a, b] of [[152, 1, 0], [257, 1, 2], [437, 1, 2], [552, 1, 2], [605, 1, 0],
		[609, 1, 3], [1252, 0, 4], [437, 1, 2]]) {
		p.seek(ms);
		expect(gpu.slots.map(m => m?.key ?? 0)).toEqual([a, b]);
	}
	expect(gpu.slots.map(m => m?.firstTokenAt)).toEqual([552, 437]);
	expect(gpu.slots.map(m => m?.until)).toEqual([1252, 605]);
});

it('registers local slot numbers after losing one socket on the busiest GPU', () => {
	const p = new Playback(serving(2), staffAIWins[7]);
	p.seek(600);
	expect(p.passed).toBe(true);
	expect(p.stations[3].worker!.slots.map(m => m?.key)).toEqual([1, 2]);
	expect(p.stations[5].worker!.slots.map(m => m?.key)).toEqual([4]);
	for (const index of [3, 5]) {
		const count = p.receipt.fitted![index].tier!;
		for (const m of p.receipt.marks) {
			if (m.pad !== index || m.workerSlot === undefined) continue;
			expect(m.workerSlot).toBeLessThan(count);
			expect(m.firstTokenAt!).toBeLessThan(m.serviceEnd!);
		}
	}
});
