import { expect, it } from 'vitest';
import { advancedFleet } from '../advanced-fleet';
import { FlightTrace, trafficMarks } from '../flight-trace';
import { ReplayPace } from '../replay-pace';
import { wanMode, wanPosition } from '../wan-floor';
import { advancedFleetWins } from './advanced-fleet-wins';

const card = advancedFleet.cards[6];
const pad = card.pads.findIndex(p => p.name === 'WAN');
function record(delay: number) {
	const pins = advancedFleetWins[6].slice();
	pins[6] = delay;
	const r = advancedFleet.run(card, pins, 7143);
	const trace = new FlightTrace(trafficMarks(r), new ReplayPace(r));
	const at = (now: number) => {
		trace.seek(now);
		return trace.visible.filter(f => wanPosition(pad, f, now) >= 0);
	};
	return { trace, at };
}

it('charges the sending jack during serialization, then tracks the actual outgoing signal each way', () => {
	const { trace, at } = record(1);
	const shots = trace.legs.filter(f => f.mark.pad === pad || f.mark.from === pad);
	const first = shots.filter(f => f.mark.key === shots[0].mark.key);
	expect(first.map(f => f.mark.op)).toEqual(['read', 'read', 'reply', 'reply']);
	for (const f of first) {
		const mid = (f.start + f.end) / 2;
		expect(at(mid)).toContain(f);
		expect(wanPosition(pad, f, mid)).toBeCloseTo(f.mark.pad === pad ? 0 : 0.5);
		expect(wanPosition(pad, f, f.end)).toBe(-1);
	}
	const local = trace.legs.find(f => f.mark.pad === 5 && f.mark.from === 2)!;
	expect(wanPosition(pad, local, local.start)).toBe(-1);
});

it('opens for a private cut or regional loss, leaving public outages and late replies distinct', () => {
	const { trace, at } = record(1);
	expect(wanMode(pad, false, trace, 0)).toBe('open');
	expect([5000, 8000, 9000, 10000, 15000].map(t => wanMode(pad, true, trace, t)))
		.toEqual(['ready', 'fault', 'ready', 'fault', 'ready']);
	const before = at(9999).map(f => f.mark.op);
	expect(new Set(before)).toEqual(new Set(['read', 'reply']));
	expect(at(10000)).toEqual([]);
	expect(at(9999).map(f => f.mark.op)).toEqual(before);
	const slow = record(2);
	const expired = slow.trace.legs.find(f => f.mark.from === pad && f.stopped && !f.mark.loss)!;
	expect(slow.at(expired.stopped! - 1)).toContain(expired);
	expect(slow.at(expired.stopped!)).not.toContain(expired);
	expect(wanMode(pad, true, slow.trace, expired.stopped!)).toBe('ready');
});
