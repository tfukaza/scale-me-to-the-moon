import { expect, it } from 'vitest';
import { contactSlot } from '../../vault';
import { kitShifts } from '../catalog';
import { Playback } from '../playback';

const upload = kitShifts.find((s) => s.key === 'kits/upload-intake/3')!;

it('shows the last flush and the withdrawal at opposite ends of the same fork, even on rewind', () => {
	const run = new Playback(upload, [1, 1, 2, 0, 1, 1]);
	const disk = run.stations[4];
	const keys = () => disk.exposedShelf.map((r) => r.key);
	for (let pass = 0; pass < 2; pass++) {
		run.seek(763);
		expect(disk.work?.tray.order).toMatchObject({ key: 4, write: true });
		expect(contactSlot(disk.exposedShelf, disk.work?.tray, true, true)).toBe(1);
		run.seek(764);
		expect(run.box).toMatchObject({ stage: 'Stored', key: 4, at: 764 });
		expect(keys()).toEqual([3, 4]);
		expect(disk.work).toBeUndefined();
		run.seek(773);
		expect(disk.work?.tray.order).toMatchObject({ key: 4, write: false });
		expect(contactSlot(disk.exposedShelf, disk.work?.tray, false, true)).toBe(1);
		run.seek(774.5);
		expect(run.box).toMatchObject({ stage: 'Deleted', key: 4, input: { label: 'Stored', at: 764 } });
		expect(run.receipt.marks[run.resultStep(run.box?.input)]).toMatchObject({ stage: 'Stored', at: 764 });
		expect(run.receipt.marks[run.resultStep()]).toBe(run.box);
		expect(keys()).toEqual([3]);
		expect(disk.work).toBeUndefined();
		expect(disk.reject).toBeUndefined();
		run.seek(run.receipt.duration);
		expect(keys()).toEqual([-3]);
	}
	const { pace } = run;
	for (const [a, b] of [[761.5, 764], [772, 774.5]]) {
		expect(pace.screenAt(b) - pace.screenAt(a)).toBeCloseTo(850);
		expect(pace.screenAt(b + 4) - pace.screenAt(b)).toBeCloseTo(320);
	}
	expect(pace.length).toBeCloseTo(24000);
});

it('keeps the orphan on the rack after other files report Done', () => {
	const run = new Playback(upload, [1, 1, 2, 0, 1, 0]);
	const disk = run.stations[4];
	for (const at of [764, 774.5, 2000, run.receipt.duration, 764]) {
		run.seek(at);
		expect(disk.exposedRow(4)).toBe(1);
		expect(disk.reject).toBeUndefined();
	}
	expect(run.receipt.marks[run.problem]).toMatchObject({ key: 4, stage: 'Stored' });
});

it('cannot satisfy a premature status check with a matching chunk of the file', () => {
	const run = new Playback(upload, [0, 1, 2, 0, 1, 1]);
	const disk = run.stations[4];
	const poll = run.receipt.fitted![4].activity!.find((m) => m.op === 'read' && m.key === 4)!;
	run.seek(poll.at);
	expect(disk.exposedRow(4)).toBeGreaterThanOrEqual(0);
	expect(disk.work?.mark).toBe(poll);
	expect(contactSlot(disk.exposedShelf, disk.work?.tray, false, true)).toBe(-1);
	expect(run.receipt.checks.at(-1)).toMatchObject({ name: 'Incomplete uploads accepted', value: 1 });
});
