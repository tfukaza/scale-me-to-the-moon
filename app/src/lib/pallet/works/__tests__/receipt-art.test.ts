import { expect, it, vi } from 'vitest';
import { inspectOrder, piece } from '../../../game/resources/order';
import { pixelDigits } from '../../../factory/traffic-playback';
import { paper as stamps } from '../../receipts.json';
import { openCase } from '../case';
import drawer from '../case.json';
import { juniorLine } from '../junior-line';
import { frames } from '../returns.json';
import type { Mark } from '../types';
import { uplink } from '../uplink';
import { lineWins } from './junior-line-fixture';

const card = juniorLine.cards.find((c) => c.id === 'celebrity' && c.goal === 2)!;
function delivery(pins = lineWins['celebrity/2']) {
	return juniorLine.run(card, pins, 7143).marks.findLast((m) => m.slip)!;
}

const image = (src: string) => ({ src }) as HTMLImageElement;
const machine = image('machine'), rack = image('rack'), parts = image('parts'), paper = image('paper');
function paint() {
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const fillRect = vi.fn<CanvasRenderingContext2D['fillRect']>();
	const pen: Pick<CanvasRenderingContext2D, 'drawImage' | 'fillRect'> = { drawImage, fillRect };
	const c = pen as CanvasRenderingContext2D;
	return {
		lift: (m: Mark, waiting = false) => uplink(c, machine, parts, rack, 160, 150, m, waiting ? undefined : m, 5),
		inspect: (m: Mark, page = 0) => openCase(c, machine, parts, rack, paper, 160, 52, m, [], undefined, 5, false, page),
		sprites: (sheet: HTMLImageElement) => drawImage.mock.calls
			.filter(([sprite]) => sprite === sheet)
			.map((args) => args.slice(1, 5)),
		ink: fillRect.mock.calls,
	};
}

it('raises all ten receipts with their sources, without revealing the delivery on dispatch', () => {
	const page = delivery();
	expect(page.contents).toBe('receipts');
	const pending = paint();
	pending.lift(page, true);
	expect(pending.sprites(rack)).toEqual([frames[0][0].slice(0, 4)]);
	const done = paint();
	done.lift(page);
	const tiles = done.sprites(rack).slice(1);
	expect(tiles).toHaveLength(10);
	expect(tiles).toEqual(page.order!.actual.map((p) => frames[p.via === 'primary' ? 1 : 2][5].slice(0, 4)));
	expect(done.sprites(parts)).toHaveLength(0);
});

it('distinguishes a Redis hit on both the moving lift and the paper slip', () => {
	const wave = juniorLine.run(juniorLine.extra!.get(card)!, [2, 1, 2, 2, 1, 1], 7143);
	const hit = wave.marks.find((m) => m.order?.actual.some((p) => p.via === 'cache'))!;
	const index = hit.order!.actual.findIndex((p) => p.via === 'cache');
	const hybrid = paint();
	hybrid.lift(hit);
	hybrid.inspect(hit, Math.floor(index / 6));
	expect(hybrid.sprites(rack)[1 + index]).toEqual(frames[3][5].slice(0, 4));
	expect(hybrid.sprites(paper)[index % 6]).toEqual(stamps[2].slice(0, 4));
});

it('prints actual IDs on both trays and flags a missing or displaced receipt', () => {
	const page = delivery();
	for (const [index, count] of [6, 4].entries()) {
		const cutaway = paint();
		cutaway.inspect(page, index);
		expect(cutaway.sprites(paper)).toHaveLength(count);
		expect(cutaway.sprites(parts)).toHaveLength(0);
		const fillRect = vi.fn<CanvasRenderingContext2D['fillRect']>();
		// The first well on each page should carry launch 12, then 6.
		pixelDigits({ fillRect }, index ? '6' : '12', index ? 37 : 33, 25, 2);
		expect(cutaway.ink.slice(0, fillRect.mock.calls.length)).toEqual(fillRect.mock.calls);
	}
	const wrong = paint();
	wrong.inspect(delivery([2, 1, 2, 0, 0, 1]), 1);
	expect(wrong.sprites(paper)).toHaveLength(3);
	expect(wrong.sprites(machine)).toContainEqual(drawer.reject.slice(0, 4));
	expect(wrong.sprites(machine)).toContainEqual(drawer.empty.slice(0, 4));
});

it('still ships a solar array when the actual order asks for part five', () => {
	const solar = piece(5, 12);
	const mark: Mark = { at: 0, pad: 0, op: 'reply', key: 0, text: '', ...inspectOrder([solar], [solar]) };
	const visible = paint();
	visible.lift(mark);
	visible.inspect(mark);
	expect(visible.sprites(parts)).toHaveLength(2);
	expect(visible.sprites(paper)).toHaveLength(0);
});
