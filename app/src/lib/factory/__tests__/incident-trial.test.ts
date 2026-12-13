import { describe, expect, it } from 'vitest';
import { cases, designFor, type Design } from '../cases/catalog';
import { IncidentTrial } from '../cases/trial';

const trial = (id: string, design: Design = {}, seed = 7143) => {
	const brief = cases.find(b => b.id === id)!;
	return new IncidentTrial(brief, { ...designFor(brief), ...design }, seed);
};
const journey = (t: IncidentTrial, id: number) => t.traffic.legs.filter(leg => leg.id === id)
	.sort((a, b) => a.t0 - b.t0).map(leg => (leg.reply ? '<' : '>') + leg.cable);

describe('IncidentTrial on the engine clock', () => {
	it('plays the same in slices of any size as in whole seconds', () => {
		for (const id of cases.map(b => b.id)) for (const step of [50, 7, 1000 / 3]) {
			const whole = trial(id), sliced = trial(id);
			for (let second = 0; second < whole.duration; second++) {
				whole.tick();
				for (let at = second * 1000 + step; at < (second + 1) * 1000; at += step) sliced.advanceTo(at);
				sliced.advanceTo((second + 1) * 1000);
				expect(sliced.time).toBe(second + 1);
			}
			expect(sliced.frames).toEqual(whole.frames);
			expect(sliced.result).toEqual(whole.result);
			expect(sliced.dashboard).toEqual(whole.dashboard);
			expect(sliced.traffic.flow).toEqual(whole.traffic.flow);
		}
	});

	it('stops at the close of the forecast', () => {
		const t = trial('backbone');
		t.advanceTo(10 * 60_000);
		expect(t).toMatchObject({ done: true, time: t.duration, now: t.duration * 1000 });
		const frames = t.frames.length;
		t.tick();
		t.finish();
		expect(t.frames).toHaveLength(frames);
		expect(t.now).toBe(t.duration * 1000);
	});

	it('shows the second under way before it is scored', () => {
		const t = trial('backbone');
		expect(t.stages).toBeUndefined();
		t.advanceTo(400);
		// The second has opened: its parts report and its requests are on the floor. Nothing is scored yet.
		expect(t).toMatchObject({ time: 0, now: 400, frames: [] });
		expect(t.stages!['transit.authority'].up).toBe(true);
		expect(t.traffic.legs.length).toBeGreaterThan(0);
		expect(t.result.offered).toEqual([0, 0]);
		t.advanceTo(1000);
		expect(t.time).toBe(1);
		expect(t.frames).toHaveLength(1);
		expect(t.stages).toBe(t.frames[0].stages);
		expect(t.result.offered[0]).toBeGreaterThan(0);
	});
});

describe('requests of an incident on the floor', () => {
	it('carries every request across the cables of the parts that handled it, as the circuit counted them', () => {
		const t = trial('backbone', { sites: 1, authority: 0, ttl: 6, crew: 0 });
		let unresolved = 0, unserved = 0;
		for (let second = 0; second < t.duration; second++) {
			t.tick();
			const [resolving, pages] = t.frames[second].measures, flow = t.traffic.flow, replies = t.traffic.replyFlow;
			expect(flow.get('traffic>dns') ?? 0).toBe(resolving.offered);
			expect(flow.get('dns>edge') ?? 0).toBe(resolving.achieved);
			// A page served is a reply all the way back to the reader.
			expect(replies.get('dns>edge') ?? 0).toBe(pages.achieved);
			expect(replies.get('traffic>dns') ?? 0).toBe(pages.achieved);
			unresolved += resolving.offered - resolving.achieved;
			unserved += resolving.achieved - pages.achieved;
		}
		// The run has both kinds of loss, so both were checked.
		expect(unresolved).toBeGreaterThan(0);
		expect(unserved).toBeGreaterThan(0);
	});

	it('sends an answered request back the way it came, and loses a refused one at the part that refused it', () => {
		const t = trial('backbone', { sites: 0, authority: 0, ttl: 6, crew: 0 });
		t.tick();
		const first = t.traffic.legs[0].id;
		expect(journey(t, first)).toEqual(['>traffic>dns', '>dns>edge', '<dns>edge', '<traffic>dns']);
		const stays = t.traffic.stays.filter(stay => stay.id === first);
		expect(stays.map(stay => stay.node)).toEqual(['dns', 'edge']);
		expect(stays.every(stay => !stay.lost && stay.end > stay.arrive)).toBe(true);
		// Deep in the isolation no resolver has the address: a lookup ends at the resolvers and never crosses on.
		for (let second = 1; second < t.start + 14; second++) t.tick();
		expect(t.frames.at(-1)!.measures[0].achieved).toBe(0);
		const lookup = t.traffic.legs.at(-1)!;
		expect(journey(t, lookup.id)).toEqual(['>traffic>dns']);
		expect(t.traffic.stays.find(stay => stay.id === lookup.id)).toMatchObject({ node: 'dns', lost: true });
	});

	it('spreads a second\'s requests over the second, each at its own time', () => {
		const t = trial('backbone');
		t.tick();
		const starts = t.traffic.legs.filter(leg => leg.cable === 'traffic>dns').map(leg => leg.t0);
		expect(starts.length).toBeGreaterThan(5);
		expect(new Set(starts).size).toBe(starts.length);
		expect(Math.min(...starts)).toBe(0);
		expect(Math.max(...starts)).toBeLessThan(1000);
		expect(Math.max(...starts)).toBeGreaterThan(800);
	});

	it('keeps a request that waits in a part on the floor as that part\'s queue until it goes on', () => {
		const t = trial('shards', { cells: 1, threads: 0, log: 256, workers: 1 });
		let most = 0;
		for (let second = 0; second < t.duration; second++) {
			t.tick();
			const pending = t.frames[second].gauges['events.pending'];
			expect(t.queued('events')).toBe(pending);
			most = Math.max(most, pending);
		}
		expect(most).toBeGreaterThan(20);
		// Every event still in the log is a queued packet at the log, waiting since it arrived.
		const waiting = t.traffic.stays.filter(stay => stay.node === 'events' && stay.end === Infinity);
		expect(waiting).toHaveLength(t.queued('events'));
		for (const stay of waiting) expect(t.traffic.isQueued(stay.id)).toBe(true);
		// A counted event waited from its arrival to the second it was counted, then its count went back.
		const counted = t.traffic.legs.find(leg => leg.reply && leg.cable === 'traffic>events')!;
		const waited = t.traffic.stays.find(stay => stay.id === counted.id)!;
		expect(waited.node).toBe('events');
		expect(counted.t0).toBe(waited.end);
	});

	it('gives uploads requests of their own beside the downloads, and holds them in staging while storage restarts', () => {
		const t = trial('objects', { cache: 0, spool: 160, replica: 0, uploadsFirst: 0 });
		t.tick();
		const downloads = new Set(t.traffic.legs.filter(leg => leg.cable === 'traffic>reads').map(leg => leg.id));
		const uploads = new Set(t.traffic.legs.filter(leg => leg.cable === 'traffic>uploads').map(leg => leg.id));
		expect(uploads.size).toBe(t.frames[0].measures[1].offered);
		expect(downloads.size).toBe(t.frames[0].measures[0].offered);
		for (const id of uploads) expect(downloads.has(id)).toBe(false);
		// An upload crosses to the sampler and on to staging. It is answered once it is placed.
		const placed = t.traffic.legs.find(leg => leg.reply && leg.cable === 'traffic>uploads')!;
		expect(journey(t, placed.id)).toEqual(['>traffic>uploads', '>uploads>writes', '<uploads>writes', '<traffic>uploads']);
		expect(t.queued('writes')).toBe(0);
		// While placement restarts, uploads wait in staging.
		for (let second = 1; second < t.start + 12; second++) t.tick();
		expect(t.queued('writes')).toBe(t.frames.at(-1)!.gauges['writes.pending']);
		expect(t.queued('writes')).toBeGreaterThan(0);
		t.finish();
		expect(t.queued('writes')).toBe(t.frames.at(-1)!.gauges['writes.pending']);
	});

	it('is bounded: a finished request leaves nothing behind', () => {
		const t = trial('photo-wire');
		t.finish();
		const waiting = t.queued('writes') + t.queued('edge') + t.queued('reads') + t.queued('dns') + t.queued('uploads');
		const open = t.traffic.stays.filter(stay => stay.end === Infinity).length;
		expect(open).toBe(waiting);
		expect(waiting).toBe(t.frames.at(-1)!.gauges['writes.pending']);
	});
});
