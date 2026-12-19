import { elapsedFrames } from '../../ui/animation-frames';
import { stamp } from '../cargo';
import { owned as hardware, rental } from './host-bank.json';

export const hostBankArt = '/machines/host-bank.png';

// Every contact and the spring indicator move inside the same casting.
export function hostBankFrame(owned: boolean) {
	return (owned ? hardware : rental).base;
}

// Pulse the common indicator on a change. Each contact reports its
// measured state immediately, including during the return stroke.
const stroke = [1, 3, 6, 8, 8, 7, 5, 3, 2, 1];

export function drawHostBank(
	c: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number,
	ready: number, starting: number, offline: number, age: number, owned: boolean, reduced: boolean, cooling = 0,
) {
	const bank = owned ? hardware : rental;
	stamp(c, image, x, y, bank.base);
	if (ready >= 10) stamp(c, image, x, y, rental.tens);
	if (ready % 10) stamp(c, image, x, y, bank.units[ready % 10 - 1]);

	const step = !reduced && age >= 0 ? stroke[elapsedFrames(age)] : 0;
	if (step) stamp(c, image, x, y, bank.stroke[step - 1]);
	const booting = ready + starting;
	const failed = booting + offline;
	const occupied = Math.min(bank.contacts.length, failed + cooling);
	for (let i = 0; i < occupied; i++) {
		const key = i < ready ? 'ready' : i < booting ? 'boot' : i < failed ? 'off' : 'cool';
		stamp(c, image, x, y, bank.contacts[i][key]);
	}
}
