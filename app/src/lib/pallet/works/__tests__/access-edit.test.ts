import { expect, it } from 'vitest';
import { AIWorkload, type Workload } from '../../../campaign/ai-workload';
import { campaign } from '../course';
import { Playback } from '../playback';
import { staffAIWins } from './staff-ai-wins';

const shift = campaign.find(s => s.key === 'kits/knowledge-assistant/2')!;

it('publishes the edited database row while searches continue to go to the index', () => {
	const play = new Playback(shift, staffAIWins[5]);
	expect(play.wires).toContainEqual([1, 5]);
	expect(play.wires).toContainEqual([2, 4]);
	expect(play.wires).not.toContainEqual([1, 4]);
	expect(play.wires).not.toContainEqual([1, 2]);
	const db = play.stations[2];
	const log = play.stations[4].log!;
	play.seek(1999);
	expect(db.shelf).toEqual([{ key: 2, version: 1 }]);
	play.seek(2000);
	expect(db.work?.mark).toMatchObject({ op: 'write', stockKey: 2, version: 2 });
	expect(db.work?.mark.from).toBeUndefined();
	expect(db.shelf).toEqual([{ key: 2, version: 2 }]);
	play.seek(2002);
	expect(play.flights.visible.find(f => f.mark.log?.action === 'append')).toMatchObject({
		start: 2000, end: 2004, mark: { from: 2, pad: 4, key: 2, version: 2 },
	});
	expect(log.waiting).toBeUndefined();
	play.seek(2004);
	expect(log.waiting).toMatchObject({ key: 2, version: 2, until: 2400 });
	play.seek(2402);
	expect(play.flights.visible.find(f => f.mark.log?.action === 'pickup')).toMatchObject({
		start: 2400, end: 2404, mark: { from: 4, pad: 5, key: 2, version: 2 },
	});
	play.seek(1999);
	expect(db.shelf).toEqual([{ key: 2, version: 1 }]);
	expect(log.entries).toHaveLength(0);
	expect(play.receipt.checks.map(check => check.value)).toEqual([12, 380, 2000, 0, 0, 38]);
});

it('retains the edit on a skipped offset and shows no publication when the stream is disconnected', () => {
	const pins = [...staffAIWins[5]];
	pins[6] = 0;
	const skipped = new Playback(shift, pins);
	expect(skipped.receipt.checks[0].value).toBe(10);
	expect(skipped.flights.legs.filter(f => f.mark.log).map(f => f.mark.log!.action)).toEqual(['append']);
	pins[5] = 0;
	const disabled = new Playback(shift, pins);
	expect(disabled.wires).not.toContainEqual([2, 4]);
	expect(disabled.flights.legs.some(f => f.mark.log)).toBe(false);
	disabled.seek(2000);
	expect(disabled.stations[2].shelf).toEqual([{ key: 2, version: 2 }]);
});

it('uses the configured publisher and preserves application-published edits on existing boards', () => {
	const plan: Workload = {
		kind: 'search', duration: 2000, requests: [], jitter: 0, lease: 0,
		route: ['fiber', 'api', 'db'], log: 'stream', index: 'search', resume: true,
		change: { at: 100, lag: 200, edited: 63, revoked: 5 },
		read: 'member', ttl: 0, checkHits: true, invalidate: false,
		loseSlot: false, slots: [], sources: [],
	};
	for (const logSource of [undefined, 'db']) {
		const run = new AIWorkload({ ...plan, logSource }, 7143);
		run.advanceTo(304);
		expect(run.traffic.legs.map(({ from, to, t0, t1, key }) => [from, to, t0, t1, key])).toEqual([
			[logSource ?? 'api', 'stream', 100, 104, 63], ['stream', 'search', 300, 304, 63],
		]);
	}
});
