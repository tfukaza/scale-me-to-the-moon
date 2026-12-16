import { expect, it, vi } from 'vitest';
import { inspectOrder, piece, requestSlip } from '../../../game/resources/order';
import { pixelDigits } from '../../../factory/traffic-playback';
import { jobs, paper as stamps } from '../../receipts.json';
import { openCase } from '../case';
import drawer from '../case.json';
import { campaign } from '../course';
import { extras, juniorKits } from '../catalog';
import { jobStamp } from '../job-stamp';
import { juniorLine } from '../junior-line';
import { juniorRecords } from '../junior-records';
import { Playback } from '../playback';
import { film, frames as pieces } from '../parts.json';
import { frames } from '../returns.json';
import type { Mark } from '../types';
import { uplink } from '../uplink';
import { frames as liftFrames, sockets, landing, prints, cassettes } from '../uplink.json';
import { builds } from './course-fixture';
import { lineWins } from './junior-line-fixture';

const card = juniorLine.cards.find((c) => c.id === 'celebrity' && c.goal === 2)!;
function delivery(pins = lineWins['celebrity/2']) {
	return juniorLine.run(card, pins, 7143).marks.findLast((m) => m.slip)!;
}

const image = (src: string) => ({ src }) as HTMLImageElement;
const machine = image('machine'),
	rack = image('rack'),
	parts = image('parts'),
	paper = image('paper');
function paint() {
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const fillRect = vi.fn<CanvasRenderingContext2D['fillRect']>();
	const pen = {
		drawImage,
		fillRect,
		save: vi.fn(),
		restore: vi.fn(),
		beginPath: vi.fn(),
		rect: vi.fn<CanvasRenderingContext2D['rect']>(),
		clip: vi.fn(),
	};
	const context: Pick<CanvasRenderingContext2D, keyof typeof pen> = pen;
	const c = context as CanvasRenderingContext2D;
	return {
		lift: (m: Mark, waiting = false) =>
			uplink(c, machine, parts, rack, paper, 160, 150, m, waiting ? undefined : m, 0),
		dock: (run: Playback, now: number, moving = false) => {
			run.seek(now);
			uplink(
				c,
				machine,
				parts,
				rack,
				paper,
				160,
				150,
				run.dispatched,
				run.liftReply,
				now,
				undefined,
				run.dock,
				moving ? run.pace : undefined,
			);
		},
		pen,
		inspect: (m: Mark, page = 0) =>
			openCase(c, machine, parts, rack, paper, 160, 52, m, [], undefined, 5, false, page),
		sprites: (sheet: HTMLImageElement) =>
			drawImage.mock.calls.filter(([sprite]) => sprite === sheet).map((args) => args.slice(1, 5)),
		ink: fillRect.mock.calls,
	};
}

it('shows the original GPU order through reclaim and lifts just one film after the replacement finishes', () => {
	const shift = campaign.find((s) => s.key === 'kits/overnight-farm/1')!;
	const play = new Playback(shift, [1, 0, 1, 2, 0, 0, 0]);
	const { marks } = play.receipt;
	const first = marks.find((m) => m.key === 1 && m.request)!;
	expect(first).toMatchObject({ at: 16504, product: 'rendered' });
	expect(first.request?.at).toBe(1000);
	const history = marks.filter((m) => m.inFlight === first.request);
	expect(history.map((m) => m.at)).toEqual([1000, 1004, 5000, 12004]);
	for (const visit of history) {
		play.seek(visit.at, marks.indexOf(visit));
		expect(play.pendingOrder).toBe(first);
		expect(visit.product).toBeUndefined();
		expect(play.liftReply).toBeUndefined();
	}
	const original = paint();
	original.lift(first, true);
	expect(original.sprites(parts)).toEqual([0, 3, 2].map((i) => pieces[i][0].slice(0, 4)));
	const delivered = paint();
	delivered.dock(play, first.at);
	delivered.inspect(first);
	expect(delivered.sprites(parts)).toEqual([film[5].slice(0, 4), film[5].slice(0, 4)]);
	const rewind = paint();
	rewind.dock(play, first.at - 1);
	expect(rewind.sprites(parts)).toEqual([]);
	expect(marks.filter((m) => m.product).map((m) => m.key)).toEqual([1, 2, 3]);
});

it('keeps sending, receiving and printing on different mounts during a mixed burst', () => {
	const mixed = extras.get(juniorKits.find((s) => s.key === 'kits/request-path/3')!)!;
	const play = new Playback(mixed, [1, 2, 0, 2]);
	const frame = (at: number, run = play) => {
		const view = paint();
		view.dock(run, at, true);
		expect(view.pen.save.mock.calls.length).toBe(view.pen.restore.mock.calls.length);
		return view;
	};
	const plate = cassettes[2].plate;
	const mounts = [liftFrames[0], plate, landing.plate].map((f) => f.slice(0, 4));
	expect(frame(58).sprites(parts)).toHaveLength(0);
	expect(frame(65).sprites(machine)).toEqual(mounts);
	const printed = frame(76);
	expect(printed.sprites(machine)).toEqual([mounts[0], prints[4].slice(0, 4), ...mounts.slice(1)]);
	expect(printed.sprites(parts)).toEqual([pieces[0][0].slice(0, 4), pieces[1][0].slice(0, 4)]);
	expect(frame(160).sprites(parts)).toEqual([pieces[0][0].slice(0, 4), pieces[2][0].slice(0, 4)]);
	const stale = frame(142, new Playback(mixed, [1, 1, 1, 1]));
	expect(stale.sprites(parts)).toEqual([pieces[2][0].slice(0, 4), pieces[4][0].slice(0, 4)]);
	expect(stale.sprites(rack)).toEqual([frames[6][0].slice(0, 4), frames[7][0].slice(0, 4)]);
});

it('clears the outgoing lift, prints a save receipt and raises parts only on readback', () => {
	const run = new Playback(campaign[0], builds['first-server/1']);
	const dock = (at: number, count: number) => {
		const view = paint();
		view.dock(run, at);
		expect(view.sprites(parts)).toHaveLength(count);
		return view;
	};
	dock(0, 2);
	dock(1, 0);
	dock(52, 0);
	const saved = dock(53, 0);
	expect(saved.sprites(machine)).toEqual([liftFrames[5].slice(0, 4)]);
	expect(run.liftReply?.stage).toBe('Save receipt');
	saved.inspect(run.liftReply!);
	expect(saved.sprites(parts)).toHaveLength(2);
	dock(75, 0);
	dock(127, 0);
	dock(128, 2);
	dock(140, 0);
	dock(193, 2);
	dock(53, 0);
	dock(0, 2);
});

it('sinks the launch load through the well and lowers the delivery before the next dispatch', () => {
	const run = new Playback(campaign[0], builds['first-server/1']);
	const frame = (now: number) => {
		const view = paint();
		view.dock(run, now, true);
		const { pen } = view;
		expect(pen.save.mock.calls.length).toBe(pen.restore.mock.calls.length);
		for (const coords of pen.rect.mock.calls) expect(coords.every(Number.isInteger)).toBe(true);
		const [x, y] = view.sprites(machine)[0];
		return {
			pose: liftFrames.findIndex((f) => f[0] === x && f[1] === y),
			parts: pen.drawImage.mock.calls.filter(([sheet]) => sheet === parts).map((args) => args[6]),
		};
	};
	const staged = frame(0);
	expect(staged.parts).toHaveLength(2);
	expect(frame(1).parts[0]).toBeGreaterThan(staged.parts[0]);
	expect(frame(3).parts).toEqual([]);
	expect(frame(58)).toEqual({ pose: 5, parts: [] });
	expect(frame(75)).toEqual({ pose: 0, parts: [] });
	expect(frame(127).parts).toEqual([]);
	expect(frame(128)).toEqual({ pose: 0, parts: [] });
	const rising = frame(129);
	expect(rising.parts).toHaveLength(2);
	expect(rising.pose).toBe(1);
	expect(frame(133).pose).toBe(5);
	expect(frame(133).parts[0]).toBeLessThan(rising.parts[0]);
	expect(frame(139)).toEqual(rising);
	expect(frame(140)).toEqual({ pose: 0, parts: [] });
	expect(frame(210).parts).toEqual(frame(133).parts);
	expect(frame(0)).toEqual(staged);
});

it('raises and retracts the second launch instead of flashing a full kit at its dispatch instant', () => {
	const shift = campaign.find((s) => s.key === 'kits/breaking-news/1')!;
	const run = new Playback(shift, [0, 0, 0, 0]);
	const heights = (at: number, moving = true) => {
		const view = paint();
		view.dock(run, at, moving);
		return view.pen.drawImage.mock.calls.filter(([sheet]) => sheet === parts).map((args) => args[6]);
	};
	expect(heights(64.9)).toEqual([]);
	expect(heights(65)).toEqual([]);
	const rising = heights(65.75);
	const seated = heights(67);
	expect(seated).toHaveLength(2);
	expect(rising[0]).toBeGreaterThan(seated[0]);
	expect(heights(68.25)).toEqual(rising);
	expect(heights(69)).toEqual([]);
	expect(heights(65.75)).toEqual(rising);
	expect(heights(67, false)).toEqual([]);
});

it('an echo without storage still trips both missing-part stops', () => {
	const run = new Playback(campaign[0], [1, 1, 0, 1, 1]);
	const dock = paint();
	dock.dock(run, run.receipt.marks[run.boxes[0]].at);
	expect(run.liftReply?.stage).toBeUndefined();
	expect(dock.sprites(machine)).toEqual([liftFrames[10].slice(0, 4)]);
	expect(dock.sprites(rack)).toEqual([frames[4][5].slice(0, 4), frames[4][5].slice(0, 4)]);
});

it('clamps just the old tank on its own moving socket, including when rewinding', () => {
	const shift = campaign.find((s) => s.key === 'kits/product-catalog/3')!;
	const stale = new Playback(shift, [33, 2, 0]);
	const dock = (run: Playback, at: number, moving = true) => {
		const view = paint();
		view.dock(run, at, moving);
		return view;
	};
	expect(dock(stale, 239).sprites(rack)).toEqual([]);
	const trace = dock(stale, 240, false);
	expect(stale.liftReply?.stale).toEqual([2]);
	const [dx, dy] = sockets[5][2];
	const expected = (sheet: HTMLImageElement, frame: number[]) => {
		const [sx, sy, w, h, u, v] = frame;
		return [sheet, sx, sy, w, h, 160 + dx + u, 150 + dy + v - 16, w, h];
	};
	expect(trace.pen.drawImage.mock.calls.slice(-3)).toEqual([
		expected(rack, frames[6][5]),
		expected(parts, pieces[4][5]),
		expected(rack, frames[7][5]),
	]);
	const up = dock(stale, 252);
	expect(up.sprites(rack)).toEqual(trace.sprites(rack));
	expect(dock(stale, 290).sprites(rack)).toEqual([]);
	expect(dock(stale, 252).pen.drawImage.mock.calls).toEqual(up.pen.drawImage.mock.calls);
	for (const mode of [0, 2]) {
		const fresh = dock(new Playback(shift, [33, mode, 1]), 264, false);
		expect(fresh.sprites(parts)).toEqual(trace.sprites(parts));
		expect(fresh.sprites(rack)).toEqual([]);
	}
});

it('clamps the stale price returned after an in-flight fill overtakes eviction', () => {
	const auction = juniorRecords.cards.find((s) => s.id === 'auction-night' && s.goal === 2)!;
	if (auction.work.op !== 'guard') throw Error('Expected bids');
	const reads = [
		{ at: 129, key: 0, expected: 60 },
		{ at: 129, key: 0, expected: 60 },
		{ at: 140, key: 0, expected: 80 },
	];
	const work = { ...auction.work, reads };
	const r = juniorRecords.run({ ...auction, work }, [3, 1, 1, 1, 1], 7143);
	const stale = r.marks.find((m) => m.request?.at === 140)!;
	expect(stale.order?.actual[0]).toMatchObject({ revision: 60, via: 'cache' });
	const view = paint();
	view.lift(stale, true);
	expect(view.sprites(rack)).toEqual([]);
	view.lift(stale);
	expect(view.sprites(rack)).toEqual([frames[6][5].slice(0, 4), frames[7][5].slice(0, 4)]);
	expect(view.sprites(parts)).toEqual([pieces[4][5].slice(0, 4)]);
});

it('raises all ten receipts with their sources, without revealing the delivery on dispatch', () => {
	const page = delivery();
	expect(page.contents).toBe('receipts');
	const pending = paint();
	pending.lift(page, true);
	expect(pending.sprites(rack)).toEqual([frames[0][0].slice(0, 4)]);
	const done = paint();
	done.lift(page);
	const tiles = done.sprites(rack).slice(1);
	expect(tiles).toHaveLength(10);
	expect(tiles).toEqual(page.order!.actual.map((p) => frames[p.via === 'primary' ? 1 : 2][5].slice(0, 4)));
	expect(done.sprites(parts)).toHaveLength(0);
});

it('distinguishes a Redis hit on both the moving lift and the paper slip', () => {
	const wave = juniorLine.run(juniorLine.extra!.get(card)!, [2, 1, 2, 2, 1, 1], 7143);
	const hit = wave.marks.find((m) => m.order?.actual.some((p) => p.via === 'cache'))!;
	const index = hit.order!.actual.findIndex((p) => p.via === 'cache');
	const hybrid = paint();
	hybrid.lift(hit);
	hybrid.inspect(hit, Math.floor(index / 6));
	expect(hybrid.sprites(rack)[1 + index]).toEqual(frames[3][5].slice(0, 4));
	expect(hybrid.sprites(paper)[index % 6]).toEqual(stamps[2].slice(0, 4));
});

it('prints actual IDs on both trays and flags a missing or displaced receipt', () => {
	const page = delivery();
	for (const [index, count] of [6, 4].entries()) {
		const cutaway = paint();
		cutaway.inspect(page, index);
		expect(cutaway.sprites(paper)).toHaveLength(count);
		expect(cutaway.sprites(parts)).toHaveLength(0);
		const fillRect = vi.fn<CanvasRenderingContext2D['fillRect']>();
		// The first well on each page should carry launch 12, then 6.
		pixelDigits({ fillRect }, index ? '6' : '12', index ? 37 : 33, 25, 2);
		expect(cutaway.ink.slice(0, fillRect.mock.calls.length)).toEqual(fillRect.mock.calls);
	}
	const wrong = paint();
	wrong.inspect(delivery([2, 1, 2, 0, 0, 1]), 1);
	expect(wrong.sprites(paper)).toHaveLength(3);
	expect(wrong.sprites(machine)).toContainEqual(drawer.reject.slice(0, 4));
	expect(wrong.sprites(machine)).toContainEqual(drawer.empty.slice(0, 4));
});

it('prints the same job face at the client and inside the cutaway, including a failed job', () => {
	for (const state of ['ID', 'Queued', 'Running', 'Completed', 'Failed'] as const) {
		const partsDue = [jobStamp(17, state)];
		const mark: Mark = {
			at: 5,
			key: 17,
			pad: 0,
			op: 'reply',
			text: '',
			contents: 'receipts',
			...inspectOrder(partsDue, partsDue),
		};
		const view = paint();
		view.lift(mark);
		view.inspect(mark);
		const frame = jobs[state].slice(0, 4);
		expect(view.sprites(paper)).toEqual([frame, frame]);
		expect(view.sprites(parts)).toHaveLength(0);
		expect(view.sprites(rack)).toHaveLength(0);
	}
});

it('sends only an ID on a lookup and raises an empty clip for an unknown record', () => {
	const mark: Mark = {
		at: 5,
		key: 17,
		pad: 0,
		op: 'drop',
		text: '',
		contents: 'receipts',
		request: requestSlip(0, 'Read', 'Receipt', 'Job 17', [jobStamp(17)]),
		order: inspectOrder([], []).order,
	};
	const view = paint();
	view.lift(mark, true);
	view.lift(mark);
	view.inspect(mark);
	expect(view.sprites(paper)).toEqual([jobs.ID, jobs.Empty, jobs.Empty].map((face) => face.slice(0, 4)));
	expect(view.sprites(parts)).toHaveLength(0);
	expect(view.sprites(rack)).toHaveLength(0);
});

it('still ships a solar array when the actual order asks for part five', () => {
	const solar = piece(5, 12);
	const mark: Mark = { at: 0, pad: 0, op: 'reply', key: 0, text: '', ...inspectOrder([solar], [solar]) };
	const visible = paint();
	visible.lift(mark);
	visible.inspect(mark);
	expect(visible.sprites(parts)).toHaveLength(2);
	expect(visible.sprites(paper)).toHaveLength(0);
});
