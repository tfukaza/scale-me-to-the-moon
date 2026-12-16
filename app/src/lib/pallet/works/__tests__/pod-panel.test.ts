import { expect, it } from 'vitest';
import { campaign } from '../course';
import { Playback } from '../playback';
import { podPanel, pressSeat } from '../pod-panel';
import { WorkshopCamera } from '../workshop-camera';

function run(pins: number[], goal = 'overnight-farm/1') {
	return new Playback(campaign.find((s) => s.key === 'kits/' + goal)!, pins);
}

it('keeps the template separate from the installed data path even if no GPU Pod can run', () => {
	const blocked = run([0, 1, 1, 2, 0, 0, 0]);
	const barred = run([1, 1, 0, 2, 0, 0, 0]);
	const owned = run([1, 1, 1, 2, 0, 0, 0]);
	for (const play of [blocked, barred, owned]) {
		expect(play.wires).toEqual(expect.arrayContaining([[0, 1], [1, 2], [0, 2], [2, 6]]));
		expect(play.receipt.fitted?.[6].host).toBeUndefined();
		play.seek(1000);
	}
	expect(blocked.stations[6].pods).toMatchObject({ pending: 3, reason: 'Requires GPU' });
	expect(barred.stations[6].pods).toMatchObject({ pending: 3, reason: 'Untolerated NoSchedule' });
	expect(owned.stations[6].pods).toMatchObject({ pending: 0, ready: 3 });
	owned.seek(5503);
	expect(owned.stations[6].pods?.ready).toBe(3);
	owned.seek(5504);
	expect(owned.stations[6].pods?.ready).toBe(0);
	owned.seek(7000);
	expect(owned.stations[6].pods?.ready).toBe(3);
	expect([blocked, barred, owned].map((play) => play.passed)).toEqual([false, false, true]);
});

it('seeks through reclaim, boot reservations and admission without inventing failed slots', () => {
	const spot = run([1, 0, 1, 2, 0, 0, 0]);
	const state = (at: number) => {
		spot.seek(at);
		const { ready, pending, reason } = spot.stations[6].pods!;
		return [ready, pending, reason, !!spot.stations[2].loss];
	};
	const lost = [0, 3, 'Host offline', true];
	const booting = [0, 3, 'Host booting', false];
	expect(state(4999)).toEqual([3, 0, '', false]);
	expect(state(5000)).toEqual(lost);
	expect(state(8000)).toEqual(booting);
	expect(state(11000)).toEqual([0, 0, '', false]);
	expect(state(12000)).toEqual([3, 0, '', false]);
	expect(state(8001)).toEqual(booting);
	expect(state(7999)).toEqual(lost);
	spot.seek(0);
	expect(spot.stations[6].pods).toBeUndefined();
});

it('shows one pending request for a second ten-unit Pod on the Junior rack', () => {
	const junior = run([4, 1], 'shared-machine/2');
	junior.seek(1004);
	expect(junior.stations[1].pods).toMatchObject({ ready: 1, desired: 2, pending: 1 });
	expect(junior.receipt.fitted?.[2].host?.capacity).toBe(10);
});

it('projects switches and adjacent stamps from the same foundations as the machines', () => {
	const camera = new WorkshopCamera({ w: 1024, h: 680 }, 0.8);
	const sockets = run([1, 1, 1, 2, 0, 0, 0]).shift.card.sockets;
	const base = { u: -1.5, v: 0, z: 4, tiles: 4, pad: 6 };
	const switches = podPanel(camera, { ...base, pad: 2 }, sockets)!;
	expect(switches.map((s) => s.control)).toEqual(['hardware', 'purchase']);
	expect(pressSeat(switches[0], 1)).toBe(0);
	expect(podPanel(camera, { ...base, pad: 1 }, sockets)).toBeUndefined();
	const stamps = podPanel(camera, base, sockets)!.filter((seat) => seat.ordinal);
	expect(stamps).toHaveLength(3);
	for (const [i, seat] of stamps.entries()) {
		expect(seat).toMatchObject({ x: stamps[0].x + i * 24, y: stamps[0].y + i * 14 });
	}
	expect(pressSeat(stamps[2], 0)).toBe(2);
	expect(pressSeat(stamps[2], 2)).toBe(1);
	expect(pressSeat(stamps[0], 0)).toBe(0);
});
