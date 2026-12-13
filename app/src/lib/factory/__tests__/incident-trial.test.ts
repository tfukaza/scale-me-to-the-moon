import { describe, expect, it } from 'vitest';
import { cases, designFor, type Design } from '../cases/catalog';
import { IncidentTrial } from '../cases/trial';

const trial = (id: string, design: Design = {}, seed = 7143) => {
	const brief = cases.find(b => b.id === id)!;
	return new IncidentTrial(brief, { ...designFor(brief), ...design }, seed);
};
const journey = (t: IncidentTrial, id: number) => t.traffic.legs.filter(leg => leg.id === id)
	.sort((a, b) => a.t0 - b.t0).map(leg => (leg.reply ? '<' : '>') + leg.cable);
/** Plays the whole forecast a second at a time, adding up what each cable carried. */
function carried(t: IncidentTrial) {
	const flow = new Map<string, number>(), replies = new Map<string, number>();
	const add = (sum: Map<string, number>, counts: Iterable<[string, number]>) => {
		for (const [cable, count] of counts) sum.set(cable, (sum.get(cable) ?? 0) + count);
	};
	while (!t.done) {
		t.tick();
		add(flow, t.traffic.flow);
		add(replies, t.traffic.replyFlow);
	}
	// What crossed after the close, while the floor settled, is counted but never published.
	const settling = t.traffic.counting();
	add(flow, settling.flow);
	add(replies, settling.replies);
	return { flow, replies };
}
/** The requests waiting in `node`'s queue when second `second` closed. */
const waitingAtClose = (t: IncidentTrial, node: string, second: number) =>
	t.traffic.stays.filter(stay => stay.node === node && stay.arrive < (second + 1) * 1000 && stay.start >= (second + 1) * 1000);

describe('IncidentTrial on the engine clock', () => {
	it('plays the same in slices of any size as in whole seconds', () => {
		for (const id of cases.map(b => b.id)) for (const step of [50, 7, 1000 / 3]) {
			const whole = trial(id), sliced = trial(id);
			for (let second = 0; second < whole.duration; second++) {
				whole.tick();
				for (let at = second * 1000 + step; at < (second + 1) * 1000; at += step) sliced.advanceTo(at);
				sliced.advanceTo((second + 1) * 1000);
				expect(sliced.time).toBe(second + 1);
				expect(sliced.traffic.flow).toEqual(whole.traffic.flow);
			}
			expect(sliced.frames).toEqual(whole.frames);
			expect(sliced.result).toEqual(whole.result);
			expect(sliced.dashboard).toEqual(whole.dashboard);
		}
	});

	it('stops at the close of the forecast', () => {
		const t = trial('backbone');
		t.advanceTo(10 * 60_000);
		expect(t).toMatchObject({ done: true, time: t.duration, now: t.duration * 1000 });
		const frames = t.frames.length, result = t.result;
		t.tick();
		t.finish();
		expect(t.frames).toHaveLength(frames);
		expect(t.now).toBe(t.duration * 1000);
		expect(t.result).toEqual(result);
	});

	it('shows the second under way before it is scored', () => {
		const t = trial('backbone');
		expect(t.stages).toBeUndefined();
		t.advanceTo(400);
		// The second has opened: its parts report and its requests are on the floor. Nothing is scored yet.
		expect(t).toMatchObject({ time: 0, now: 400, frames: [] });
		expect(t.stages!['transit.authority'].up).toBe(true);
		expect(t.stages!['dns.resolvers'].detail).toMatch(/^\d+ cache hits · 0 unanswered$/);
		expect(t.traffic.legs.length).toBeGreaterThan(0);
		expect(t.result.offered).toEqual([0, 0]);
		t.advanceTo(1000);
		expect(t.time).toBe(1);
		expect(t.frames).toHaveLength(1);
		expect(t.stages).toBe(t.frames[0].stages);
		expect(t.result.offered[0]).toBeGreaterThan(0);
	});

	it('counts a request in the second it set out in, wherever its answer lands', () => {
		const t = trial('backbone');
		t.tick();
		// The last reader of the second set out late in it: the page comes back in the next one.
		const [resolving, pages] = t.frames[0].measures;
		expect(resolving).toEqual({ achieved: resolving.offered, offered: resolving.offered });
		expect(pages.achieved).toBe(pages.offered - 1);
		t.tick();
		expect(t.frames[0].measures[1]).toEqual({ achieved: pages.offered, offered: pages.offered });
		// So a healthy second never reads short once it is judged, and no alarm is raised for it.
		t.advanceTo(10_000);
		expect(t.dashboard.history).toEqual([]);
		t.finish();
		// The requests still on the floor at the close are settled too.
		const last = t.frames.at(-1)!.measures[1];
		expect(last.achieved).toBe(last.offered);
	});

	it('raises an alarm for a second once that second is settled, and clears it when a later one is whole', () => {
		const t = trial('backbone', { sites: 0, authority: 0, ttl: 6, crew: 3 });
		t.advanceTo(t.start * 1000);
		expect(t.dashboard.history).toEqual([]);
		// The isolation's first second has closed with no page served. Its last readers are still on the floor.
		t.tick();
		expect(t.frames[t.start].measures[1].achieved).toBe(0);
		expect(t.dashboard.history.find(item => item.key === 'promise-1')?.target).not.toBe('promise-1/' + t.start);
		t.tick();
		expect(t.dashboard.history.find(item => item.key === 'promise-1')).toMatchObject({
			transition: 'opened', target: 'promise-1/' + t.start,
		});
		t.finish();
		expect(t.dashboard.history.some(item => item.key === 'promise-1' && item.transition === 'recovered')).toBe(true);
	});
});

describe('requests of an incident on the floor', () => {
	it('carries every request across the cables of the parts that handled it, as the promises counted them', () => {
		const t = trial('backbone', { sites: 1, authority: 0, ttl: 6, crew: 0 });
		const { flow, replies } = carried(t);
		const [resolved, pages] = t.result.achieved, [offered] = t.result.offered;
		expect(flow.get('traffic>dns')).toBe(offered);
		expect(flow.get('dns>edge')).toBe(resolved);
		// A page served is a reply all the way back to the reader.
		expect(replies.get('dns>edge')).toBe(pages);
		expect(replies.get('traffic>dns')).toBe(pages);
		// The run has both kinds of loss, so both were checked.
		expect(resolved).toBeLessThan(offered);
		expect(pages).toBeLessThan(resolved);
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
		expect(Math.max(...starts)).toBeGreaterThan(900);
	});

	it('keeps an event in the log on the floor as its queue, and sends it to a consumer to be counted', () => {
		const t = trial('shards', { cells: 1, threads: 0, log: 256, workers: 1 });
		let most = 0, checked = false;
		while (!t.done) {
			t.tick();
			const second = t.time - 1, pending = t.frames[second].gauges['events.pending'];
			// Every event still in the log is a queued packet at the log, waiting since it arrived.
			expect(waitingAtClose(t, 'events', second)).toHaveLength(pending);
			if (!t.done) expect(t.queued('events')).toBe(pending);
			most = Math.max(most, pending);
			if (checked) continue;
			// The first event that found the consumer busy waited in the log, crossed to the consumer, which had it
			// for an eighth of a second in all, and came back counted.
			const waited = t.traffic.stays.find(stay => stay.node === 'events' && stay.end < second * 1000);
			if (!waited) continue;
			checked = true;
			expect(journey(t, waited.id)).toEqual(['>traffic>events', '>events>workers', '<events>workers', '<traffic>events']);
			const worked = t.traffic.stays.find(stay => stay.id === waited.id && stay.node === 'workers')!;
			expect(waited.end).toBeGreaterThan(waited.arrive);
			expect(worked.arrive - waited.end).toBe(4);
			expect(worked.end - waited.end).toBe(125);
		}
		expect(checked).toBe(true);
		expect(most).toBeGreaterThan(20);
		// Once the forecast is over, the log reads as it stood at the close.
		expect(t.queued('events')).toBe(t.frames.at(-1)!.gauges['events.pending']);
	});

	it('gives uploads requests of their own beside the downloads, and holds them in staging while storage restarts', () => {
		const t = trial('objects', { cache: 0, spool: 160, replica: 0, uploadsFirst: 0 });
		const { flow } = carried(t);
		// One upload for every six downloads, sent by the staff's own machine.
		expect(flow.get('traffic>reads')).toBe(t.result.offered[0]);
		expect(flow.get('uploads>writes')).toBe(t.result.offered[1]);
		expect(t.result.offered[1]).toBe(Math.ceil(t.result.offered[0] / 6));
		expect(flow.has('traffic>uploads')).toBe(false);
		// While placement restarts, uploads wait in staging. Every one of them is placed by the close.
		const restarting = t.frames[t.start + 12];
		expect(restarting.gauges['writes.pending']).toBeGreaterThan(20);
		expect(restarting.measures[1].achieved).toBe(0);
		expect(t.result.achieved[1]).toBe(t.result.offered[1]);
		expect(flow.get('writes>region')).toBe(t.result.offered[1]);
	});

	it('is bounded: a finished request leaves nothing behind', () => {
		const t = trial('photo-wire', { spool: 40 });
		t.advanceTo((t.start + 20) * 1000);
		const waiting = t.queued('writes') + t.queued('reads');
		expect(waiting).toBeGreaterThan(0);
		const open = t.traffic.stays.filter(stay => stay.end === Infinity);
		expect(open).toHaveLength(waiting);
		t.finish();
		expect(t.queued('writes')).toBe(t.frames.at(-1)!.gauges['writes.pending']);
		expect(t.traffic.stays.filter(stay => stay.end === Infinity)).toHaveLength(0);
	});
});
