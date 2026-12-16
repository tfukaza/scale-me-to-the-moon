import { describe, expect, it } from 'vitest';
import { Traffic } from '../../game/traffic';
import { Handoff, updateHandoff } from '../floor-handoff';
import { FloorMotion, motionStep } from '../floor-motion';
import { machineSprite } from '../machine-sprites';
import { TrafficPlayback, type DotStyle } from '../traffic-playback';

const service = { serving: 1, waiting: 0, rejected: 0, passed: 0, reply: false };
const waiting = { ...service, serving: 0, waiting: 1 };
const shortRead = { ...service, serving: 0, passed: 1, reply: true };

describe('cargo handoff', () => {
	it('runs the complete stroke for a service that started and finished between draws', () => {
		const hatch = new Handoff();
		for (let i = 0; i < 24; i++) {
			hatch.update((i * 1000) / 30, false, i === 0 ? shortRead : undefined);
			expect(hatch.frame).toBe(i);
			expect(hatch.style).toBe('reply');
		}
		hatch.update(800, false, undefined);
		expect(hatch.frame).toBe(0);
	});

	it('holds the same load on the raised pallet and lowers a cancelled load without a stamp', () => {
		const hatch = new Handoff();
		hatch.update(10, false, waiting);
		for (const time of [370, 490, 2000]) {
			hatch.update(time, false, waiting);
			expect(hatch).toMatchObject({ frame: 9, style: 'waiting' });
		}
		hatch.update(2040, false, undefined);
		expect(hatch.frame).toBe(18);
		hatch.update(2280, false, undefined);
		expect(hatch.frame).toBe(0);
	});

	it('continues into the press on service and keeps the original tape on the crate', () => {
		const hatch = new Handoff();
		hatch.update(0, false, waiting);
		hatch.update(500, false, waiting);
		hatch.update(540, false, service);
		expect(hatch.frame).toBe(10);
		hatch.update(660, false, undefined);
		expect(hatch).toMatchObject({ frame: 13, style: 'waiting' });
		hatch.update(660, false, undefined);
		expect(hatch.frame).toBe(13);
		hatch.update(0, false, undefined);
		expect(hatch.frame).toBe(0);
	});

	it('preserves a held or operating pose for reduced motion and limits fast playback advances', () => {
		const hatch = new Handoff();
		hatch.update(0, true, waiting);
		expect(hatch.frame).toBe(9);
		hatch.update(500, true, { ...service, rejected: 1 });
		expect(hatch).toMatchObject({ frame: 13, style: 'rejected' });
		hatch.update(510, false, undefined);
		expect(hatch.frame).toBe(0);
		expect(motionStep(40, 256)).toBeLessThan(80);
	});

	it('clears the database drawer, skips dedicated carriers and consumes stays without loose dots', () => {
		const motion = new FloorMotion(),
			playback = new TrafficPlayback(),
			traffic = new Traffic();
		const machines = (['nginx', 'postgresql', 'postgresql-replica', 'nodejs', 'celery', 'rabbitmq'] as const).map(
			(id) => ({ id, kind: 'app' as const, x: 100, y: 100, sprite: machineSprite('app', 4, id) }),
		);
		motion.update(machines, 0, 0, false);
		const dots: DotStyle[] = [];
		for (const [id, n] of machines.entries()) traffic.stay({ id, kind: 'read' }, n.id, 0, 1, 9);
		playback.paint(
			{ nodes: machines, traffic, routes: [], playhead: 10, previous: 0, scale: 1 },
			{ mounted: true, dot: (_x, _y, style) => dots.push(style), streak() {}, more() {} },
		);
		expect(dots).toEqual([]);
		const hatch = (id: string) => updateHandoff(motion.poses.get(id)!, playback, 10, false);
		expect(hatch('nginx')).toMatchObject({ x: 48, y: 72, style: 'reply' });
		for (const id of ['postgresql', 'postgresql-replica'])
			expect(hatch(id)).toMatchObject({ x: 28, y: 60, style: 'reply' });
		for (const id of ['nodejs', 'celery', 'rabbitmq']) expect(hatch(id)).toBeUndefined();
	});
});
