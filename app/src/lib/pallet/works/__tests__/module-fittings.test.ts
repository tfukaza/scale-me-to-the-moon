import { expect, it } from 'vitest';
import { gradKits, juniorKits } from '../catalog';
import { matchAndAssemble } from '../kit-platform';
import { fittings, fittingPose } from '../module-fittings';
import { platformsFor } from '../platform';

it('fits the actual stamp stops on either side and only raises connected Router contacts', () => {
	const card = gradKits.find((s) => s.key === 'kits/sharding/1')!.card;
	const [deck] = platformsFor(card);
	for (const mirrored of [false, true]) {
		const [a, b] = mirrored ? [1, 0] : [0, 1];
		for (let mask = 0; mask < 16; mask++) {
			const pins = [0, mask, 15 - mask, ...(mirrored ? [2, 2, 2] : [1, 1, 1])];
			const selector = fittings(card, deck, deck.bays[a], 'filter', pins, false);
			expect(selector.outputs).toEqual(['peer']);
			expect(fittingPose(selector, 3, true)).toBe(mask);
			expect(fittingPose(selector, 3, false)).toBe(15 - mask);
			expect(fittings(card, deck, deck.bays[b], 'router', pins, true).outputs).toEqual(['primary']);
			pins[deck.secondary] = 1;
			expect(fittings(card, deck, deck.bays[b], 'router', pins, true).outputs).toEqual([
				'primary',
				'secondary',
			]);
		}
	}
});
it('preserves both Clone inputs with one destination and changes the selected workshops independently', () => {
	const card = juniorKits.find((s) => s.key === 'kits/celebrity/2')!.card;
	const [deck] = platformsFor(card);
	const pins = [2, 1, 2, 0, 1, 1, 0, 0, 2];
	const clone = fittings(card, deck, deck.bays[0], 'clone', pins, true);
	expect(clone.inputs).toEqual(['tray', 'saved']);
	expect(clone.outputs).toEqual(['reply']);
	expect(fittingPose(clone, 0, true)).not.toBe(fittingPose(clone, 3, true));
	const index = card.sockets.findIndex((s) => s.readSelection);
	const control = card.controls![index];
	if (control.kind !== 'filter') throw Error('Missing workshop selector');
	for (const [pin, mask] of control.masks.entries()) {
		pins[index] = pin;
		const tool = fittings(card, deck, deck.bays[1], 'filter', pins, false);
		expect(fittingPose(tool, 0, false)).toBe(mask);
		expect(mask).toBeLessThan(16);
	}
});
it('adds a second feed for matches without replacing the direct Assembler input', () => {
	const card = matchAndAssemble;
	const [, deck] = platformsFor(card);
	for (const chained of [false, true]) {
		const pins = [...card.start];
		pins[deck.bays[0].patch] = Number(chained);
		const press = fittings(card, deck, deck.bays[1], 'assemble', pins, chained);
		expect(press.inputs.includes('matches')).toBe(chained);
		expect(press.inputs).toContain('tray');
		expect(fittingPose(press, 0, true) >= 0).toBe(chained);
	}
});
