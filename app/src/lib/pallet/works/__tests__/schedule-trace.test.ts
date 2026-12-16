import { expect, it } from 'vitest';
import { day, hour } from '../../../game/resources/portfolio';
import { cronLab } from '../catalog';
import { campaign } from '../course';
import { Playback } from '../playback';
import { fleetWins } from './junior-fleet-fixture';

function board(key: string, pins?: readonly number[]) {
	const shift = campaign.find(s => s.key === 'kits/' + key)!;
	return new Playback(shift, pins ?? shift.card.start);
}

it('holds only the outstanding Rentals orders, then prints the actual charge at close', () => {
	const play = board('room-to-grow/1');
	const rent = play.stations[2].schedule!, bill = play.stations[3].schedule!;
	expect(play.passed).toBe(false);
	play.seek(day - 1);
	expect(bill.current).toBeUndefined();
	play.seek(3 * day);
	expect(rent.current).toEqual({ at: 3 * day, value: 2, waiting: 4 });
	expect(bill.current?.value).toBe(16);
	play.seek(3 * day + 6 * hour - 1);
	expect(rent.current?.waiting).toBe(4);
	play.seek(3 * day + 6 * hour);
	expect(rent.current).toMatchObject({ value: 6, waiting: 0 });
	play.seek(4 * day);
	expect(bill.current?.value).toBe(48);
	play.seek(3 * day);
	expect(bill.current?.value).toBe(16);
	expect(bill.age).toBe(0);
	expect(rent.current?.waiting).toBe(4);

	const early = board('room-to-grow/1', fleetWins['room-to-grow/1']);
	expect(early.passed).toBe(true);
	early.seek(3 * day);
	expect(early.stations[2].schedule?.current).toMatchObject({ value: 6, waiting: 0 });
	expect(early.stations[3].schedule?.current?.value).toBe(25.33);
});

it('parks a purchase ticket until the actual Depot delivery and restores it on rewind', () => {
	const play = board('buy-or-rent/1', [2, 2, 3, 0, 0]);
	const depot = play.stations[4].schedule!;
	play.seek(0);
	expect(depot.current).toBeUndefined();
	play.seek(day);
	expect(depot.current).toEqual({ at: 0, value: 0, waiting: 4 });
	expect(play.stations[3].schedule?.current?.value).toBe(1616);
	play.seek(14 * day);
	expect(depot.current).toEqual({ at: 14 * day, value: 4 });
	play.seek(14 * day - 1);
	expect(depot.current?.waiting).toBe(4);
	const rentalOnly = board('buy-or-rent/1');
	rentalOnly.seek(rentalOnly.receipt.duration);
	expect(rentalOnly.stations[4].schedule?.current).toBeUndefined();
});

it('prints timed worker orders separately from dispatch and never ticks for a Deployment', () => {
	const play = board('overnight-farm/2', [1, 1, 1, 2, 1, 1, 2]);
	const timer = play.stations[4].schedule!;
	expect(play.passed).toBe(true);
	play.seek(4999);
	expect(timer.current?.value).toBe(1);
	play.seek(5000);
	expect(timer.current).toEqual({ at: 5000, value: 2, waiting: 0 });
	expect(play.receipt.marks.some(m => m.pad === 4 && m.at === 6000 && m.from === 1)).toBe(true);
	play.seek(15_000);
	expect(timer.current?.value).toBe(4);
	play.seek(5000);
	expect(timer.age).toBe(0);
	const always = board('overnight-farm/2', [1, 1, 1, 2, 1, 2, 2]);
	always.seek(always.receipt.duration);
	expect(always.stations[4].schedule?.current).toBeUndefined();
});

it('follows stamped Cron shots without inventing output on the parked source', () => {
	const play = new Playback(cronLab[0], [7, 1, 1, 0, 0, 1]);
	const a = play.stations[2].schedule!, b = play.stations[4].schedule!;
	play.seek(149);
	expect(a.current).toBeUndefined();
	play.seek(150);
	expect(a.current).toEqual({ at: 150, value: 3 });
	play.seek(1149);
	expect(a.current?.at).toBe(150);
	play.seek(1150);
	expect(a.current?.at).toBe(1150);
	expect(a.age).toBe(0);
	expect(b.current).toBeUndefined();
});
