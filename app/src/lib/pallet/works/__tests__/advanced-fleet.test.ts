import { it, expect } from 'vitest';
import { constructionGoal, clusterById, score } from '../../../campaign/infrastructure';
import { InfrastructureRun } from '../../../game/infrastructure/runtime';
import { validPlan } from '../../../game/infrastructure/plan';
import { advancedFleet } from '../advanced-fleet';
import { planned } from '../advanced-fleet-calendar';
import { installed } from '../advanced-fleet-run';
import { interruptedBurst } from '../advanced-fleet-cluster';
import { passes } from '../playback';
import { FlightTrace, trafficMarks } from '../flight-trace';
import { ReplayPace } from '../replay-pace';
import { advancedFleetWins as wins, interruptedBurstWin } from './advanced-fleet-wins';

const cards = advancedFleet.cards;
const play = (i: number, pins = wins[i]) => advancedFleet.run(cards[i], pins, 7143);
const values = (i: number, pins = wins[i]) => play(i, pins).checks.map((c) => c.value);
it('fits each chapter with a stable kit and a design that needs changing', () => {
	expect(cards).toHaveLength(14);
	expect(wins).toHaveLength(cards.length);
	for (const [i, card] of cards.entries()) {
		// The seventh foundation separates the Job template from a physical host.
		expect(card.pads.length).toBeLessThanOrEqual(card.kind === 'infrastructure' && card.templatePads ? 7 : 6);
		if (card.goal > 1) expect(card.sockets).toBe(cards[i - 1].sockets);
	}
});
for (const [i, c] of cards.entries()) {
	it(
		c.id +
			'/' +
			c.goal +
			' agrees with shared grading on two seeds and keeps labels and thresholds out of work',
		() => {
			for (const seed of [7143, 4919]) {
				for (const pins of [c.start, wins[i]]) {
					const result = advancedFleet.run(c, pins, seed);
					const pass = result.checks.every(passes);
					expect(pass).toBe(pins !== c.start);
					if (c.kind === 'portfolio') {
						const base = planned(c, pins, seed);
						base.run.finish();
						expect(base.passed()).toBe(pass);
						for (const f of base.fleets)
							expect(result.marks.some((m) => m.request?.address.includes(f.forecast.name))).toBe(true);
					} else {
						const goal = constructionGoal(clusterById.get(c.id)!, c.goal - 1);
						const plan = installed(c, pins);
						expect(validPlan(plan)).toBe(true);
						const base = new InfrastructureRun(plan, goal.demand, seed);
						base.advanceTo(result.duration);
						const f = base.snapshot();
						expect(score(f, goal.targets).every((q) => q.pass)).toBe(pass);
						expect(result.checks.at(-1)!.value).toBe(f.cost);
						expect(
							result.marks.filter((m) => m.request?.operation === 'Create' && m.slip?.complete),
						).toHaveLength(f.completed);
					}
					expect(result.marks.length).toBeLessThan(500);
					expect(result.marks.some((m) => m.request)).toBe(true);
					expect(
						result.marks.every(
							(m) =>
								m.at <= result.duration &&
								m.pad < c.pads.length &&
								(!m.request || (m.request.at <= m.at && !!m.order && !!m.slip)),
						),
					).toBe(true);
				}
			}
			const alt = structuredClone(c);
			alt.id = alt.title = alt.lesson = alt.brief = 'unrelated';
			for (const p of alt.pads) p.name = 'renamed';
			for (const s of alt.sockets) {
				s.title = 'other';
				s.options = s.options.map(() => '?');
			}
			const before = play(i);
			expect(advancedFleet.run(alt, wins[i], 7143)).toEqual(before);
			alt.targets = [];
			expect(advancedFleet.run(alt, wins[i], 7143)).toEqual({ ...before, checks: [] });
		},
	);
}
it('keeps the original package and charges work for actual contents', () => {
	const card = structuredClone(cards[0]);
	if (card.kind !== 'infrastructure') throw Error();
	card.batches!.video.contents = [0, 2];
	const r = advancedFleet.run(card, wins[0], 7143);
	expect(r.checks[0].value).toBe(0);
	const short = r.marks.find((m) => m.request)!;
	expect(short.at).toBe(4004);
	expect(short.order?.wanted).toHaveLength(3);
	expect(short.order?.actual).toHaveLength(2);
	const spot = play(0, [1, 0, 1, 2, 0, 0, 0]);
	expect(spot.checks[0].value).toBe(3);
	expect(spot.marks.filter((m) => m.request)).toHaveLength(6);
	expect(spot.marks.some((m) => m.text.includes('interrupted'))).toBe(true);
});
it('keeps the same six customer numbers through provisioning, dispatch, reclaim and delivery', () => {
	for (const pins of [cards[0].start, [1, 0, 1, 2, 0, 0, 0], [1, 1, 1, 1, 0, 0, 0], [1, 1, 1, 2, 0, 0, 0]]) {
		const { marks } = play(0, pins);
		const shipped = marks.filter((m) => m.request);
		expect(shipped.map((m) => m.key).sort()).toEqual([1, 2, 3, 4, 5, 6]);
		for (const m of shipped) {
			expect(m.request!.address).toBe('video #' + m.key);
			const history = marks.filter((step) => step.text.includes(m.request!.address));
			expect(history[0].text).toContain('waiting in RabbitMQ');
			expect(history.every((step) => step.key === m.key)).toBe(true);
		}
	}
});
it('separates recurrent worker availability from logging and from arrivals', () => {
	expect(values(1)).toEqual([100, 10, 3400, 7.7]);
	expect(values(1, [1, 1, 1, 2, 1, 0, 2])).toEqual([100, 8, 3400, 7.7]);
	expect(values(1, [1, 1, 1, 2, 1, 2, 2])).toEqual(values(1));
	expect(values(1, [1, 1, 1, 2, 1, 1, 0])).toEqual([100, 10, 0, 7.7]);
});
it('keeps the unlogged reply at the customer but points to the logging control with full run totals', () => {
	const off = play(1, [1, 1, 1, 2, 0, 1, 0]);
	expect(off.marks[off.checks[2].focus!]).toMatchObject({
		pad: 0,
		op: 'reply',
		diagnosis: { pad: 5, summary: 'Run · 0/3400 replies logged' },
	});
	expect(play(1).checks[2].focus).toBeUndefined();
});
it('distinguishes a missing GPU, a barred Pod and a slow worker on the same pool', () => {
	const blocked = play(0, cards[0].start);
	const barred = play(0, [1, 0, 0, 2, 0, 0, 0]);
	const single = play(0, [1, 1, 1, 0, 0, 0, 0]);
	const fault = (r: typeof single) => r.marks[r.checks[0].focus!];
	expect([blocked, barred, single].map((r) => r.checks[0].value)).toEqual([0, 0, 3]);
	expect(fault(blocked).diagnosis).toEqual({ pad: 2, summary: 'Pod blocked · Requires GPU' });
	expect(fault(barred).diagnosis).toEqual({ pad: 6, summary: 'Pod blocked · Untolerated NoSchedule' });
	expect(fault(single).diagnosis).toEqual({ pad: 2, summary: '1 Pod · 3 done · #' + fault(single).key + ' queued' });
	expect(single.marks.some((m) => m.at === 5000)).toBe(false);
	expect(values(0, [1, 1, 1, 1, 0, 0, 0])).toEqual([6, 6.8]);
});
it('traces the reclaimed attempt without conflating it with the later unserved job', () => {
	const r = play(0, [1, 0, 1, 2, 0, 0, 0]);
	const retry = r.marks[r.checks[0].focus!];
	expect(retry).toMatchObject({ at: 5000, pad: 1, from: 2, op: 'wait', diagnosis: { pad: 2 } });
	expect(retry.diagnosis?.summary).toContain('#' + retry.key + ' interrupted · 5 s');
	expect(r.marks.some((m) => m.key === retry.key && m.slip?.complete)).toBe(true);
	expect(r.marks.filter((m) => m.at === 5000 && m.pad === 3)).toHaveLength(0);
	expect(r.marks.filter((m) => m.at === 5000 && m.op === 'off').map((m) => m.pad)).toEqual([2]);
	const owed = r.marks.filter((m) => m.op === 'drop');
	expect(owed).toHaveLength(3);
	expect(owed.every((m) => m.key !== retry.key && m.at === r.duration)).toBe(true);
});
it('uses the idle CronJob schedule for the export queue rather than a GPU interruption', () => {
	const r = play(1, [1, 1, 1, 2, 1, 0, 2]);
	const waiting = r.marks[r.checks[1].focus!];
	expect(waiting.diagnosis).toEqual({
		pad: 4,
		summary: '10 s CronJob · 2 done · #' + waiting.key + ' queued',
	});
});
it('checks the serving edition even if every request was timely', () => {
	const stale = play(2, [0, 1, 1, 0, 0, 0]);
	expect(stale.checks.map((c) => c.value)).toEqual([100, 420, 0, 1.36]);
	expect(stale.marks[stale.checks[2].focus!].stale).toHaveLength(2);
	expect(values(3, [3, 2, 0, 0, 1, 2])).toEqual([100, 120, 200, 200, 3.65]);
	expect(values(3)).toEqual([100, 1140, 200, 200, 3.65]);
});
it('checks WAN delivery, not just traffic', () => {
	const slow = values(6, [0, 0, 1, 1, 2, 1, 2]);
	expect(slow[1]).toBe(1338);
	expect(slow[0]).toBeCloseTo(81.48);
	expect(values(6)[0]).toBeCloseTo(97.68);
});
it('keeps one customer across the real public hop, the private wait and the return', () => {
	const r = play(6);
	const first = r.marks.find((m) => m.from === 3 && m.pad === 1)!;
	expect(first).toMatchObject({ departed: 2000, at: 2004 });
	expect(first.deliveryId).toBeDefined();
	const customer = r.marks.filter((m) => m.deliveryId === first.deliveryId);
	const wait = customer.find((m) => m.op === 'wait')!;
	const delivered = customer.find((m) => m.pad === 0)!;
	const privateHops = r.fitted![4].activity!.filter((m) => m.deliveryId === first.deliveryId);
	expect(privateHops).toHaveLength(4);
	expect(wait).toMatchObject({
		pad: first.pad, waitingFor: 'read', at: privateHops[0].departed, until: privateHops.at(-1)!.at,
	});
	expect(delivered.request?.at).toBe(first.departed);
	expect(delivered.at).toBeCloseTo(wait.until! + 4);
	expect(customer.every((m) => m.text.includes('#' + first.deliveryId))).toBe(true);
	const trace = new FlightTrace(trafficMarks(r), new ReplayPace(r));
	trace.seek(1999);
	expect(trace.visible.some((f) => f.mark === first)).toBe(false);
	trace.seek(2001);
	expect(trace.visible.some((f) => f.mark === first)).toBe(true);
});

it('distinguishes a closed cached address, an unavailable private link and a working but late WAN', () => {
	const cached = play(6, [3, 0, 1, 1, 2, 1, 1]);
	const stale = cached.marks.find((m) => m.pad === 0 && m.diagnosis?.pad === 3)!;
	expect(stale.text).toBe('Cached West · public fiber down');
	expect(cached.marks[cached.checks[0].focus!]).toBe(stale);
	expect(stale.at).toBe(stale.request?.at);
	expect(stale.from).toBeUndefined();
	expect(cached.marks.some((m) => m.text.includes('cached East'))).toBe(true);
	const fresh = play(6);
	expect(fresh.marks.some((m) => m.diagnosis?.pad === 3)).toBe(false);
	const closed = fresh.marks.find((m) => m.op === 'drop' && m.request!.at === 8000)!;
	expect(closed.text).toContain('Private path unavailable');
	const late = play(6, [0, 0, 1, 1, 2, 1, 2]);
	const first = late.marks.find((m) => m.op === 'drop')!;
	expect(first.text).toContain('WAN return · 200 ms deadline');
	const wait = late.marks.find((m) => m.op === 'wait' && m.deliveryId === first.deliveryId)!;
	expect(wait.until).toBe(first.at);
	expect(first.loss).toBeUndefined();
});
it('shows the measured private call and return in lane order without narrating every crossing', () => {
	const r = play(6);
	const activity = r.fitted![4].activity!;
	expect(activity).toBe(r.fitted![5].activity);
	expect(activity.length).toBeLessThan(200);
	expect(activity.every((m, i) => i === 0 || m.at >= activity[i - 1].at)).toBe(true);
	const remote = activity.filter((m) => m.key === activity[0].key);
	expect(remote.map((m) => [m.from, m.pad, m.op])).toEqual([
		[1, 4, 'read'], [4, 5, 'read'], [5, 4, 'reply'], [4, 1, 'reply'],
	]);
	expect(remote[0].departed).toBeCloseTo(2000 + 4 + 1000 / 88);
	expect(remote[0].at).toBe(remote[1].departed);
	expect(remote[2].at).toBe(remote[3].departed);
	expect(remote[2].departed).toBeGreaterThan(remote[1].at);
	expect(remote.map((m) => Math.round(m.at - m.departed!))).toEqual([5, 40, 5, 40]);
	const local = activity.filter((m) => m.key === activity[1].key);
	expect(local.map((m) => [m.from, m.pad, m.at - m.departed!])).toEqual([[2, 5, 4], [5, 2, 4]]);
	const traffic = trafficMarks(r);
	expect(traffic.filter((m) => m.from !== undefined && (m.pad === 4 || m.from === 4)).every(
		(m) => activity.includes(m),
	)).toBe(true);
	expect(traffic.filter((m) => m === remote[0])).toHaveLength(1);
	expect(r.marks.filter((m) => m.from !== undefined && (m.pad === 4 || m.from === 4))).toHaveLength(4);
	for (const pins of [[0, 0, 1, 1, 2, 0, 1], [0, 0, 1, 1, 2, 1, 0]]) {
		const idle = play(6, pins).fitted![4].activity!;
		expect(idle.some((m) => m.pad === 4 || m.cutFrom === 4 || m.from === 4)).toBe(false);
	}
});
it('cuts private traffic at power loss, or at the deadline on a slow return', () => {
	const r = play(6);
	const activity = r.fitted![4].activity!;
	const cuts = activity.filter((m) => m.cutAt !== undefined);
	expect(cuts.map((m) => m.op).sort()).toEqual(['read', 'read', 'read', 'reply', 'reply', 'reply']);
	for (const m of cuts) {
		expect(m.cutAt).toBe(10000);
		expect(m.loss).toEqual({ kind: 'link', at: 10000, from: m.from, to: m.pad, departed: m.departed, due: m.at });
		expect(m.departed).toBeLessThan(10000);
		expect(m.at).toBeGreaterThan(10000);
		expect(activity.some((n) => n.key === m.key && n.at > m.at)).toBe(false);
	}
	const trace = new FlightTrace(trafficMarks(r), new ReplayPace(r));
	for (const [at, publicLoss, privateLoss] of [
		[4999, false, false], [5000, true, false], [8000, false, true],
		[9000, false, false], [10000, true, true], [15000, false, false],
	] as const) {
		expect(trace.disconnected(13, at)).toBe(publicLoss);
		expect(trace.disconnected(1, at)).toBe(publicLoss);
		expect(trace.disconnected(14, at)).toBe(privateLoss);
		expect(trace.disconnected(45, at)).toBe(privateLoss);
		expect(trace.disconnected(25, at)).toBe(false);
	}
	for (const at of [9999, 10000, 10001, 9999]) {
		trace.seek(at);
		expect(trace.visible.filter((f) => cuts.includes(f.mark))).toHaveLength(at < 10000 ? 6 : 0);
	}
	const slow = play(6, [0, 0, 1, 1, 2, 1, 2]).fitted![4].activity!;
	const late = slow.find((m) => m.cutAt !== undefined)!;
	expect(late).toMatchObject({ from: 4, pad: 1, op: 'reply', cutAt: 2200 });
	expect(late.loss).toBeUndefined();
	expect(late.at).toBeCloseTo(2276.73);
});
it('separates a skipped dependency, missing workers, no circuit and a late round trip', () => {
	const fault = (pods: number, call: number, link: number) => {
		const r = play(6, [0, 0, 1, 1, pods, call, link]);
		expect(passes(r.checks[0])).toBe(false);
		return r.marks[r.checks[0].focus!];
	};
	const direct = fault(0, 0, 0);
	expect(direct).toMatchObject({
		pad: 0,
		op: 'drop',
		diagnosis: { pad: 5, summary: 'West · East/edition skipped' },
	});
	expect(direct.at).toBeCloseTo(2019.36);
	const vacant = fault(0, 1, 0);
	const unplugged = fault(2, 1, 0);
	expect(vacant.at).toBeCloseTo(2015.36);
	expect(unplugged.at).toEqual(vacant.at);
	expect(vacant.diagnosis).toEqual({ pad: 5, summary: 'East/edition · 0 Pods' });
	expect(unplugged.diagnosis).toEqual({ pad: 4, summary: 'West → East · no WAN' });
	const slow = fault(2, 1, 2);
	expect(slow.at).toBe(2200);
	expect(slow.diagnosis).toEqual({ pad: 4, summary: '120 ms each way · 200 ms limit' });
	// A 40 ms link and an overloaded single Pod give no such proof.
	expect(fault(1, 1, 1).diagnosis).toBeUndefined();
	expect(play(6).checks.every(passes)).toBe(true);
});
it('checks each sports forecast and keeps separate records for intake and publish', () => {
	const fixed = play(7, [1, 5, 2, 3, 4, 0, 2, 1]);
	expect(fixed.checks[0].value).toBe(100);
	expect(fixed.checks[1].value).toBeCloseTo(81.385, 2);
	const late = fixed.marks[fixed.checks[1].focus!];
	expect(late.text).toContain('Overtime');
	expect(late.order!.actual.length).toBeLessThan(late.input!.order.actual.length);
	expect(values(7)).toEqual([100, 100, 0, 1463]);
	expect(values(8, [3, 3, 3, 1, 0, 1])[1]).toBeCloseTo(97.23);
	expect(values(8)[1]).toBeCloseTo(99.2);
});
it('holds the fleet fixed during the host loss rematch and rewards placement', () => {
	const run = (p: readonly number[]) =>
		advancedFleet.run(interruptedBurst, p, 7143).checks.map((c) => c.value);
	expect(run(interruptedBurst.start)[0]).toBeCloseTo(98.71);
	expect(run(interruptedBurstWin)).toEqual([100, 8, 5.92]);
	expect(run([4, 0, 3, 2, 2, 2])).toEqual([100, 6, 5.92]);
});
it('points a lease overrun at the editable host and includes idle charges only within rent', () => {
	const reserved = play(9, [1, 1, 1, 0, 1, 2]);
	expect(reserved.checks.map((c) => c.value)).toEqual([100, 8, 9.16]);
	const lease = reserved.checks.at(-1)!;
	expect(lease.target).toBe(7);
	expect(reserved.checks.map(passes)).toEqual([true, true, false]);
	expect(reserved.marks[lease.focus!]).toMatchObject({
		at: reserved.duration,
		pad: 4,
		text: '9.16 cr · Rent 8.16 (1.6 idle) · Purchase 1',
	});
	// Keep the workers, slot count and start time fixed. Both other terms meet the promises.
	expect(values(9, [0, 1, 1, 0, 1, 2])).toEqual([100, 8, 6.28]);
	expect(values(9, [4, 1, 1, 0, 1, 2])).toEqual([100, 8, 4.44]);
});
it('keeps multiple hosts on one fleet ledger and separates circuit fees from traffic', () => {
	const regional = play(6);
	const bill = regional.marks[regional.checks.at(-1)!.focus!];
	expect(bill.stage).toBe('Ledger');
	expect(bill.diagnosis).toBeUndefined();
	expect(bill.text).toBe('8.49 cr · Rent 1.8 (0.26 idle) · Purchase 3 · Link fees 1 · Transfer 2.69');
	const offline = play(6, [0, 0, 1, 1, 2, 0, 1]);
	const unused = offline.marks[offline.checks.at(-1)!.focus!];
	expect(unused.text).toContain('Link fees 1');
	expect(unused.text).not.toContain('Transfer');
});
it('surfaces the rapid shortage and includes obligations after the final day', () => {
	const multi = play(12, cards[12].start);
	expect(multi.checks[1].value).toBe(192);
	expect(multi.marks[multi.checks[1].focus!].text).toContain('Rapid');
	expect(values(12)[2]).toBeCloseTo(7617.67);
	expect(values(13, cards[13].start)[2]).toBeCloseTo(14199.42);
	expect(values(13)[2]).toBeCloseTo(12441.42);
});
