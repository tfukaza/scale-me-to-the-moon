import { expect, it } from 'vitest';
import { kitShifts } from '../catalog';
import { Playback } from '../playback';

const shift = kitShifts.find((s) => s.key === 'kits/seats/1')!;
function replay(pins: readonly number[]) {
	const play = new Playback(shift, pins);
	const trace = play.stations[2].mysql!;
	const slot = (id: string) => trace.rows.find((row) => row.visits[0].stock.row === id)!;
	return { play, nozzle: slot('A1'), tank: slot('B7') };
}

it('uses the measured commit for competing claims and retracts only a refused ticket', () => {
	for (const atomic of [0, 1]) {
		const { play, nozzle, tank } = replay([atomic, atomic ? 7 : 0]);
		expect(play.passed).toBe(!!atomic);
		expect(play.receipt.checks[0].value).toBe(atomic ? 8 : 3);
		for (let pass = 0; pass < 2; pass++) {
			play.seek(624);
			expect(nozzle.held).toBeUndefined();
			expect(nozzle.active.map((v) => v.stock.ticket)).toEqual(['H1', 'H2']);
			expect(nozzle.active[0].buyer).not.toBe(nozzle.active[1].buyer);
			expect(nozzle.active[1].sideGuide).toBe(true);
			play.seek(640);
			expect(nozzle.held?.stock.ticket).toBe('H1');
			expect(tank.held?.stock.ticket).toBe('H4');
			expect(nozzle.active[0].stock.ticket).toBe('H2');
			expect(nozzle.recoil).toBe(0);
			play.seek(650);
			expect(nozzle.held?.stock.ticket).toBe(atomic ? 'H1' : 'H2');
			expect(nozzle.recoil).toBe(atomic);
			play.seek(1800);
			expect(nozzle.held?.stock.ticket).toBe(atomic ? undefined : 'H2');
			expect(tank.held?.stock.ticket).toBe('H4');
		}
	}
});

it('releases an expired ticket at the cutoff and keeps failed pickups separate from sale', () => {
	const { play, nozzle, tank } = replay([1, 7]);
	play.seek(2039);
	expect(tank.held?.stock.ticket).toBe('H4');
	play.seek(2040);
	expect(tank.held).toBeUndefined();
	expect(tank.leaving?.stock.ticket).toBe('H4');
	expect(tank.recoil).toBe(1);
	expect(tank.sold).toBe(false);
	const holder = nozzle.held!;
	expect(holder.stock.ticket).toBe('H3');
	for (const time of [2740, 3240]) {
		play.seek(time);
		expect(nozzle.held).toBe(holder);
		expect(nozzle.recoil).toBe(1);
		expect(nozzle.sold).toBe(false);
	}
	play.seek(3340);
	expect(nozzle.sold).toBe(true);
	expect(nozzle.leaving).toBe(holder);
	expect(nozzle.held).toBeUndefined();
	expect(nozzle.recoil).toBe(0);
	play.seek(3339);
	expect(nozzle.sold).toBe(false);
	expect(nozzle.held).toBe(holder);
});
