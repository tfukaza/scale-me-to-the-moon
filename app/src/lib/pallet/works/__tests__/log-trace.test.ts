import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { juniorRecords } from '../junior-records';
import { logFloor } from '../log-floor';
import { LogTrace } from '../log-trace';
import { Playback } from '../playback';
import { staffAIWins } from './staff-ai-wins';

function trace(goal: number, ...pins: number[]) {
	const card = juniorRecords.cards.find((c) => c.id === 'indexes' && c.goal === goal)!;
	return new LogTrace(juniorRecords.run(card, pins, 7143).marks);
}

it('retains the original sheet after pickup and preserves its identity as older entries expire', () => {
	const log = trace(1, 1, 0, 0);
	log.seek(0);
	expect(log.events.map((e) => e.action)).toEqual(['append', 'pickup']);
	expect(log.entries.map((m) => m.version)).toEqual([1]);
	log.seek(4000);
	const edited = log.entries[1];
	expect(log.entries.map((m) => m.version)).toEqual([1, 2]);
	log.seek(8000);
	expect(log.events.map((e) => [e.action, e.entry, e.at, e.slot])).toEqual([
		['expire', 1, 8000, 0],
		['pickup', 2, 8000, 0],
	]);
	expect(log.entries).toHaveLength(1);
	expect(log.entries[0]).toBe(edited);
	log.seek(12000);
	expect(log.entries[0]).toBe(edited);
	log.seek(-Infinity);
	expect(log.entries).toEqual([]);
	expect(log.events).toEqual([]);
	log.seek(8000);
	expect(log.entries[0]).toBe(edited);
});

it('reports skipped work without deleting the retained receipt', () => {
	const log = trace(1, 0, 0, 0);
	log.seek(8000);
	expect(log.events.map((e) => e.action)).toEqual(['expire', 'skip']);
	expect(log.entries[0].log?.entry).toBe(2);
	expect(log.skipped).toBe(2);
	log.seek(7999);
	expect(log.skipped).toBe(0);
});

it.each([true, false])('holds a disconnected reader and preserves the edited sheet after reconnect (bookmark %s)', (resume) => {
	const shift = campaign.find((s) => s.key === 'kits/knowledge-assistant/2')!;
	const pins = [...staffAIWins[5]];
	pins[6] = Number(resume);
	const p = new Playback(shift, pins);
	const log = p.stations[4].log!;
	const drawImage = vi.fn<(source: CanvasImageSource, ...coords: number[]) => void>();
	const c = { drawImage } as unknown as CanvasRenderingContext2D;
	const reel = {} as HTMLImageElement, file = {} as HTMLImageElement;
	function frames(now: number, reduced = false) {
		p.seek(now);
		drawImage.mockClear();
		logFloor(c, reel, file, 0, 0, log, p.pace.screenAt(now), p.pace, reduced);
		return drawImage.mock.calls.filter(([img]) => img === file).map(([, x, y, w, h, dx, dy, dw, dh]) => {
			const slot = Math.floor(x / 96) + Math.floor(y / 64) * 6;
			// Only tickets are cropped. Preserve every ink pixel's registration
			// behind the front roller at each rise and settle pose.
			if (slot >= 2 && slot < 18) {
				// A two-pixel soft outline surrounds the native 16 × 28 strip.
				expect([w, h, dw, dh]).toEqual([20, 32, 20, 32]);
				expect([dx, dy]).toEqual([x % 96 - 48, y % 64 - 64]);
			}
			return slot;
		});
	}
	expect(frames(2003)).toEqual([22, 0, 1]);
	expect(frames(2004)).toContain(23);
	const entry = log.waiting;
	expect(entry).toMatchObject({ at: 2004, key: 2, until: 2400, version: 2 });
	expect(frames(2004, true)).toEqual([28, 0, 6, 1]);
	expect(frames(2399)).toEqual([28, 0, 6, 1]);
	expect(log.waiting).toBe(entry);
	expect(frames(2400)).toEqual(resume ? [26, 0, 6, 1, 18] : [29, 0, 6, 1, 20]);
	expect(log.waiting).toBeUndefined();
	expect(log.events[0].at).toBe(2400);
	expect(log.events[0].mark.at).toBe(resume ? 2404 : 2400);
	expect(frames(p.receipt.duration)).toEqual(resume ? [22, 0, 6, 1] : [29, 0, 6, 1, 20]);
	expect(log.entries).toEqual([entry]);
	expect(frames(2399)).toEqual([28, 0, 6, 1]);
	expect(frames(2003)).toEqual([22, 0, 1]);
	expect(p.passed).toBe(resume);
});

it('shows both distinct stamps on the roll as soon as the reader takes its copies', () => {
	const log = trace(2, 1, 1, 1);
	log.seek(12999);
	expect(log.events.map((e) => e.action)).toEqual(['append']);
	expect(log.entries.map((m) => m.key)).toEqual([2, 2]);
	log.seek(13000);
	expect(log.entries.map((m) => m.log?.entry)).toEqual([1, 2]);
	expect(log.events.map((e) => [e.action, e.at, e.mark.at, e.entry, e.slot])).toEqual([
		['pickup', 13000, 13004, 1, 0],
		['pickup', 13000, 13004, 2, 1],
	]);
	log.seek(15000);
	expect(log.entries.map((m) => m.log?.entry)).toEqual([1, 2]);
});

it('rewinds a batched expiry to the two original positions', () => {
	const log = trace(2, 1, 0, 0);
	for (const end of [13000, 15000]) {
		log.seek(12999);
		expect(log.entries).toHaveLength(2);
		log.seek(end);
		expect(log.entries).toEqual([]);
		expect(log.events.map((e) => [e.action, e.entry, e.slot, e.retained])).toEqual([
			['expire', 1, 0, 1],
			['expire', 2, 1, 0],
		]);
	}
});

it('removes only the sheet displaced by a full partition', () => {
	const card = juniorRecords.cards[1];
	if (card.work.op !== 'replay') throw Error('Expected a log');
	const events = Array.from({ length: 98 }, (_, i) => ({
		at: 2000 + i,
		id: i === 0 ? 5 : 2,
		version: 1,
		part: 0,
	}));
	const r = juniorRecords.run({ ...card, work: { ...card.work, events } }, [1, 1, 1], 7143);
	const log = new LogTrace(r.marks);
	log.seek(2097);
	expect(log.events.map((e) => [e.action, e.entry])).toEqual([
		['expire', 2],
		['append', 98],
	]);
	expect(log.entries.map((m) => m.deliveryId).slice(0, 3)).toEqual([1, 3, 4]);
	expect(log.entries.length).toBe(log.events.at(-1)?.retained);
});
