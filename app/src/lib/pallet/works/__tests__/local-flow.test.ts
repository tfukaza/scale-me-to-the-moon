import { expect, it } from 'vitest';
import { extras } from '../catalog';
import { LocalFlow } from '../local-flow';
import { Playback } from '../playback';
import type { Mark } from '../types';

const rush = [...extras.values()].find(s => s.key === 'kits/render-farm/2/extra')!;

it('keeps a single carton across acceptance and work, then releases the parked lookup at the brake', () => {
	const play = new Playback(rush, [1, 0, 0, 0, 0]);
	const feed = play.stations[0].feeds[0];
	const first = play.receipt.marks.filter(m => m.key === 1 && m.op === 'work');
	expect(first).toHaveLength(2);
	expect(first[0].hostVisit).toBe(first[1].hostVisit);
	expect(first[1].hostVisit).toMatchObject({ start: 0, end: 510, action: 'process' });
	play.seek(9.99);
	const before = feed.inlet;
	play.seek(10);
	expect(feed.inlet).toBeCloseTo(before, 3);
	expect(feed.waiting).toBeUndefined();
	for (const at of [150, 250, 300, 500, 509.99]) {
		play.seek(at);
		expect(feed).toMatchObject({ key: 1, hold: 1, waiting: { key: 2, waitingFor: 'read' } });
		expect(feed.brake).toBeLessThanOrEqual(1);
		if (at <= 300) expect(feed.brake).toBe(1);
		if (at > 490) expect(feed.brake).toBeLessThan(0.5);
	}
	play.seek(510);
	expect(feed.waiting).toBeUndefined();
	expect(feed).toMatchObject({ key: 2, read: true, inlet: 0.75, outlet: -1, brake: 0 });
	expect(play.pace.screenAt(530) - play.pace.screenAt(510)).toBeGreaterThanOrEqual(500);
	play.seek(526);
	expect(feed).toMatchObject({ key: 2, inlet: -1, loaded: true });
	expect(feed.outlet).toBeGreaterThan(0);
	play.seek(530);
	expect(feed).toMatchObject({ key: 0, inlet: -1, outlet: -1, read: false, loaded: false });
	play.seek(300);
	expect(feed).toMatchObject({ key: 1, brake: 1, waiting: { key: 2 } });
	expect(play.receipt.checks[0].value).toBe(1);
});

it('presents each reservation on its own floor and clears the empty ones on rewind', () => {
	const play = new Playback(rush, [1, 2, 0, 0, 0]);
	const feeds = play.stations[0].feeds;
	play.seek(300);
	expect(feeds.map(f => f.key)).toEqual([1, 4, 3]);
	expect(feeds.every(f => !f.waiting && !f.brake)).toBe(true);
	expect(play.receipt.checks[0].value).toBe(4);
	play.seek(30);
	expect(feeds.map(f => f.key)).toEqual([1, 0, 0]);
	expect(feeds.slice(1).every(f => f.inlet === -1 && f.outlet === -1)).toBe(true);
});

it('sends a remote job to the broker from the dispatch gallery on the original clock', () => {
	const play = new Playback(rush, [0, 0, 2, 1, 0]);
	play.seek(8);
	const s = play.stations[0];
	expect(s.local).toBeUndefined();
	expect(s.feeds[0].outlet).toBeGreaterThan(0);
	expect(play.receipt.marks.find(m => m.pad === 1)).toMatchObject({ departed: 10, at: 14 });
	play.seek(10);
	expect(s.feeds[0].outlet).toBe(-1);
	expect(play.receipt.checks[0].value).toBe(4);
});

it('keeps a missed lookup empty and a clipped wait jammed until the outage', () => {
	const feed = new LocalFlow({ screenAt: t => t * 10, simulatedAt: t => t / 10 });
	const mark: Mark = { key: 7, pad: 1, op: 'read', localWorkKind: 'sqlite', at: 0, until: 100, text: '' };
	feed.seek({ mark, until: 100 }, undefined, 75);
	expect(feed.loaded).toBe(false);
	feed.seek({ mark: { ...mark, localWorkKind: undefined, op: 'work', waitingFor: 'read' }, until: 100 }, undefined, 75);
	expect(feed).toMatchObject({ read: true, loaded: false });
	feed.seek({ mark: { ...mark, version: 2 }, until: 100 }, undefined, 75);
	expect(feed).toMatchObject({ read: true, loaded: true, version: 2 });
	feed.seek(undefined, { ...mark, op: 'wait', hostVisit: {
		arrived: 0, start: 200, end: 210, lane: 0, action: 'read',
	} }, 99.9);
	expect(feed.brake).toBe(1);
});
