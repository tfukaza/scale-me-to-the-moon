import { expect, it } from 'vitest';
import { cronLab } from '../catalog';
import { campaign } from '../course';
import { Playback } from '../playback';
import { builds } from './course-fixture';

it('follows the loaded dispatch and both empty reads, including pause, seek and rewind', () => {
	const run = new Playback(campaign[0], builds['first-server/1']);
	const request = (time: number, sent: number, contents: number[]) => {
		run.seek(time);
		expect(run.pendingOrder?.request?.at).toBe(sent);
		expect(run.pendingOrder?.request?.order.actual.map((p) => p.part)).toEqual(contents);
		expect(run.liftReply).toBeUndefined();
	};
	const delivered = (time: number, arrival: number) => {
		run.seek(time);
		expect(run.pendingOrder).toBeUndefined();
		expect(run.liftReply?.at).toBe(arrival);
		expect(run.liftReply).toBe(run.box);
	};
	request(0, 0, [0, 2]);
	request(52, 0, [0, 2]);
	delivered(53, 53);
	delivered(74, 53);
	request(75, 75, []);
	request(101, 75, []);
	run.seek(101, run.at(101));
	expect(run.pendingOrder?.request?.at).toBe(75);
	expect(run.delivered?.at).toBe(53);
	delivered(128, 128);
	request(140, 140, []);
	delivered(193, 193);
	delivered(run.receipt.duration, 193);
	request(80, 75, []);
	delivered(54, 53);
	request(0, 0, [0, 2]);
});

it('shows each handoff even when several reads are outstanding', () => {
	const catalog = campaign.find((s) => s.key === 'kits/catalog/1')!;
	const run = new Playback(catalog, catalog.card.start);
	run.seek(45);
	expect(run.pendingOrder?.request?.address).toBe('4');
	run.seek(53);
	expect(run.pendingOrder).toBeUndefined();
	expect(run.liftReply?.request?.address).toBe('1');
	run.seek(60);
	expect(run.pendingOrder?.request?.address).toBe('5');
	expect(run.liftReply).toBeUndefined();
	const first = run.boxes[0];
	run.seek(run.receipt.marks[first].at, first);
	expect(run.liftReply).toBe(run.chosen);
	expect(run.pendingOrder).toBeUndefined();
});

it('keeps an inspected internal stop out of the customer lift and permits a selected zero-time refusal', () => {
	const shift = cronLab[0];
	const run = new Playback(shift, shift.card.start);
	const dispatch = run.receipt.fitted![2].dispatches!;
	run.seek(0, dispatch[0]);
	expect(run.pendingOrder).toBeUndefined();
	expect(run.box).toBe(run.receipt.marks[dispatch[0]]);
	expect(run.liftReply).toBeUndefined();
	run.seek(1000, dispatch[1]);
	expect(run.pendingOrder).toBeUndefined();
	expect(run.box).toBe(run.receipt.marks[dispatch[1]]);
	expect(run.liftReply).toBe(run.receipt.marks[run.boxes[0]]);
	const failed = new Playback(campaign[0], campaign[0].card.start);
	failed.seek(0);
	expect(failed.pendingOrder).toBe(failed.preview);
	failed.seek(0, failed.boxes[0]);
	expect(failed.pendingOrder).toBeUndefined();
	expect(failed.box?.op).toBe('drop');
});

it('keeps the selected held record when several orders close at the same time', () => {
	const shift = campaign.find((s) => s.key === 'kits/shared-machine/2')!;
	const run = new Playback(shift, [4, 0]);
	const held = run.boxes.filter((i) => run.receipt.marks[i].stage === 'Held');
	expect(held).toHaveLength(7);
	for (const i of [held[6], held[0], held[3]]) {
		const record = run.receipt.marks[i];
		run.seek(record.at, i);
		expect(run.box).toBe(record);
		expect(run.pendingOrder).toBeUndefined();
	}
});

it('keeps an intermediate ledger, its previous contents and held output distinct', () => {
	const shift = campaign.find((s) => s.key === 'kits/fulfillment/3')!;
	const run = new Playback(shift, [3, 0]);
	const index = run.receipt.marks.findIndex((m) => m.stage === 'Ledger' && m.at === 6000);
	run.seek(6000, index);
	expect(run.box?.stage).toBe('Ledger');
	expect(run.delivered).not.toBe(run.box);
	expect(run.pendingOrder).toBeUndefined();
	const held = run.receipt.marks[run.resultBox];
	run.seek(held.at, run.resultBox);
	expect(run.box?.stage).toBe('Held');
	expect(run.box?.input?.order.actual[0].part).toBe(5);
	expect(run.box?.order?.actual[0].part).toBe(4);
	expect(run.pendingOrder).toBeUndefined();
});
