import { expect, it } from 'vitest';
import { crates, gates } from '../../../factory/lunar-transit';
import { registerBroker } from '../broker-floor';
import { BrokerTrace } from '../broker-trace';
import { placedAt, WorkshopCamera } from '../workshop-camera';

it('keeps the sorter head, fixed track and service door on the same moved foundation', () => {
	const camera = new WorkshopCamera({ w: 961, h: 581 }, 0.8);
	const base = placedAt(camera.feet({ x: 412, y: 277 }), { x: -3, y: 1 });
	const trace = new BrokerTrace(0, []);
	const fixed = registerBroker(camera, base, trace);
	expect(fixed.rows[0].rail).toEqual({ x: 376, y: 268 });
	expect(fixed.head).toEqual({ x: 376, y: 284 });
	expect(fixed.door).toEqual({ x: 400, y: 286 });
	trace.lines[0].parallelPickup = true;
	const raised = registerBroker(camera, base, trace);
	expect(raised.head).toEqual({ x: 376, y: 270 });
	expect(raised.rows[0].rail).toEqual(fixed.rows[0].rail);
});

it('opens the support below each queued carton on its own tier through pickup and rewind', () => {
	const trace = new BrokerTrace(0, [0, 1].flatMap((i) => {
		const lane = i ? 1 : 0;
		const id = 1 + i;
		return [
			{ pad: 0, at: 0, key: id, deliveryId: id, op: 'wait' as const, text: '', lane },
			{ pad: 1, at: 1004, from: 0, departed: 1000, key: id, deliveryId: id, op: 'work' as const, text: '', lane },
		];
	}), { lanes: 2 });
	for (const unit of [0.8, 1, 4 / 3]) {
		const camera = new WorkshopCamera({ w: 980, h: 681 }, unit);
		const base = placedAt(camera.feet({ x: 400, y: 316 }), { x: -2, y: 3 });
		const { head, rows } = registerBroker(camera, base, trace);
		expect(head).toEqual({ x: 376, y: 291 });
		for (const time of [999, 1040, 1400, 999]) {
			trace.seek(time);
			for (const [n, { line, rail, lamp }] of rows.entries()) {
				const y = 321 - 32 * n;
				expect(lamp).toEqual({ x: 325, y: y + 12 });
				const active: number[][] = [], loads: number[][] = [];
				gates(active, (out, _, x, y, pose) => { if (pose) out.push([x, y]); }, line, rail.x, rail.y, time, false);
				crates(loads, (out, _, x, y, _pose, _sink, job) => out.push([x, y, job.id]), line, rail.x, rail.y, time, false);
				expect(active).toEqual(time === 1040 ? [[418, y - 7]] : []);
				expect(loads).toEqual(time === 1400 ? [] : [[418, y - (time === 1040 ? 8 : 7), 1 + n]]);
			}
		}
	}
});
