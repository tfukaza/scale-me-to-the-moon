import { expect, it } from 'vitest';
import { usesRim } from '../../../factory/lunar-transit';
import { BrokerTrace } from '../broker-trace';
import { campaign } from '../course';
import { geometry } from '../floor';
import { Playback } from '../playback';
import type { Mark } from '../types';
import { builds } from './course-fixture';

const admit = (id: number, at: number): Mark => ({
	pad: 1,
	at,
	key: 42,
	op: 'wait',
	deliveryId: id,
	text: '',
});
const take = (id: number, at: number): Mark => ({
	...admit(id, at + 4),
	pad: 2,
	from: 1,
	departed: at,
	op: 'work',
});

it('keeps the original sockets for simultaneous releases and opens no gate for direct handoffs', () => {
	const trace = new BrokerTrace(1, [
		take(7, 50),
		take(8, 50),
		take(9, 50),
		...Array.from({ length: 8 }, (_, i) => admit(i + 1, 20)),
		admit(9, 50),
	]);
	const [line] = trace.lines;
	for (const at of [50, 49, 54, 0, 51]) {
		trace.seek(at);
		expect(line.depth).toBe(at < 20 ? 0 : at < 50 ? 8 : 6);
		if (at >= 50) {
			expect(trace.lastAdmission).toBe(50);
			expect(trace.lastDispatch).toBe(50);
			expect(line.departures.slice(0, line.departureCount)).toMatchObject([
				{ id: 7, from: 6 },
				{ id: 8, from: 7 },
			]);
		} else expect(line.departureCount).toBe(0);
	}
});

function campaignRun(key: string, pins = builds[key]) {
	return new Playback(
		campaign.find((s) => s.key === 'kits/' + key)!,
		pins,
	);
}

it('lights the actual source of borrowed work and clears it on rewind', () => {
	const run = campaignRun('render-farm/1', [1, 0, 1, 0]);
	const worker = run.stations[3];
	run.seek(5999);
	expect(worker.pickup).toEqual([0, -Infinity]);
	run.seek(6000);
	expect(worker.pickup).toEqual([0, 6000]);
	run.seek(0);
	expect(worker.pickup).toEqual([-Infinity, -Infinity]);
	const dispatch = campaignRun('dispatch/1');
	dispatch.seek(1001);
	expect(dispatch.stations[1].line.departureCount).toBe(0);
	for (const slot of [2, 3])
		expect(dispatch.stations[slot].work?.mark).toMatchObject({ urgent: true, lane: 0 });
});

it('keeps unattended express work on its own deck even under ordinary FIFO', () => {
	const key = 'agent-platform/3';
	const pins = [...builds[key]];
	pins[9] = 0;
	const empty = campaignRun(key, pins);
	const staffed = campaignRun(key);
	expect(empty.passed).toBe(false);
	expect(staffed.passed).toBe(true);
	for (const run of [empty, staffed]) {
		const broker = run.stations[2].broker!;
		expect(broker.lines.every(usesRim)).toBe(true);
		run.seek(run.receipt.duration);
		expect(broker.lines.map((line) => line.depth)).toEqual(run === empty ? [0, 3] : [0, 0]);
		run.seek(126);
		const express = broker.lines[1];
		expect(express.depth).toBe(run === empty ? 1 : 0);
		if (run === staffed) expect(express.lastDispatch).toBe(126);
		else expect(express.places[0]).toMatchObject({ kind: 'urgent', id: 35 });
	}
});

it('reserves the raised broker roof under the upper stepper on a short desktop', () => {
	for (const [width, height, dpr] of [
		[1366, 768, 1.25],
		[1280, 810, 1.25],
		[1512, 910, 2],
		[1440, 880, 1.5],
	]) {
		const { unit, positions } = geometry(width, height, dpr, 6, false, true);
		const gap = positions[2].y - positions[0].y;
		expect(gap - 70 / unit).toBeGreaterThanOrEqual(197);
	}
});

it('keeps a crashed job in its old place and waits through reconstruction before releasing the retry', () => {
	const key = 'agent-platform/4';
	const ready = campaignRun(key);
	const ram = [...builds[key]];
	ram[10] = 0;
	const rebuild = campaignRun(key, ram);
	for (const run of [ready, rebuild]) {
		const broker = run.stations[2].line;
		run.seek(656);
		expect(broker.places.slice(0, broker.depth)).toMatchObject([
			{ id: 13, delayed: true },
			{ id: 23, delayed: false },
		]);
		run.seek(1156);
		expect(broker.departures[0].id).toBe(13);
		run.seek(655);
		expect(broker.places.slice(0, broker.depth).some((job) => job.id === 13)).toBe(false);
	}
	const waits = (r: Playback) =>
		r.receipt.fitted![2].activity!.filter((m) => m.key === 24 && m.retryAt !== undefined);
	expect(waits(ready)).toMatchObject([{ at: 1512, retryAt: 2012 }]);
	expect(waits(rebuild)).toMatchObject([{ at: 1906, retryAt: 3206 }]);
	rebuild.seek(2407);
	expect(rebuild.stations[2].line.places[0]).toMatchObject({ id: 24, delayed: true });
});
