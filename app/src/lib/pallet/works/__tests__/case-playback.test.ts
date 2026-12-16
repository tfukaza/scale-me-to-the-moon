import { expect, it } from 'vitest';
import { cronLab } from '../catalog';
import { campaign } from '../course';
import { Playback } from '../playback';
import { builds } from './course-fixture';

function replay(key: string, pins = builds[key]) {
	return new Playback(
		campaign.find((s) => s.key === 'kits/' + key)!,
		pins,
	);
}

it('previews one-way submissions without turning downstream copies into deliveries', () => {
	for (const key of ['indexes/1', 'premiere/2']) {
		const run = replay(key);
		run.seek(0);
		expect(run.dispatched?.request?.at).toBe(0);
		expect(run.dispatched?.request?.order.actual.length).toBeGreaterThan(0);
		const write = run.receipt.marks.findIndex((m) => m.stage === 'Stored');
		run.seek(run.receipt.marks[write].at, write);
		expect(run.box?.stage).toBe('Stored');
		expect(run.liftReply).toBeUndefined();
	}
});

it('keeps short orders on one phone row, reserving both rows for long payloads and input comparisons', () => {
	expect(replay('first-server/1').drawerRows).toBe(1);
	expect(replay('agent-platform/2').drawerRows).toBe(1);
	expect(replay('upload-intake/3').drawerRows).toBe(2);
	expect(replay('celebrity/2').drawerRows).toBe(2);
});

it('keeps the last crew receipt on the dock when builds are stored or still outstanding', () => {
	for (const slots of [0, 2]) {
		const run = replay('video-site/2', [0, 0, 0, 0, 0, 0, 1, slots, 0, 0]);
		const { marks, duration } = run.receipt;
		expect(run.passed).toBe(slots > 0);
		const ack = marks.find((m) => m.stage === 'Queued')!;
		run.seek(ack.at);
		expect(run.liftReply).toBe(ack);
		for (const i of run.boxes) {
			const event = marks[i];
			if (event.stage !== 'Stored' && event.stage !== 'Held') continue;
			run.seek(event.at, i);
			expect(run.box).toBe(event);
			expect(run.dispatched).not.toBe(event);
			expect(run.liftReply).not.toBe(event);
		}
		run.seek(duration);
		expect(run.box?.stage).toBe('Held');
		expect(run.liftReply).toBe(marks.findLast((m) => m.pad === 0 && m.op === 'reply'));
	}
});

it('keeps local worker completion out of the lift even when SQL still says Queued', () => {
	const run = replay('upload-intake/2', [1, 0, 2, 0, 0, 0]);
	const first = run.receipt.marks.findIndex((m) => m.pad === 3 && m.slip);
	run.seek(run.receipt.marks[first].at, first);
	expect(run.box?.slip?.complete).toBe(true);
	expect(run.liftReply?.order?.actual[0].stamp).toBe('Queued');
	expect(run.liftReply?.pad).toBe(0);
});

it('shows unsigned IDs and polls, independently of signed job completions', () => {
	const run = replay('agent-platform/2');
	const { marks } = run.receipt;
	const replies = [
		[66, 'ID'],
		[106, 'Running'],
		[162, 'Queued'],
		[682, 'Completed'],
	] as const;
	for (const [at, state] of replies) {
		run.seek(at);
		expect(run.liftReply?.at).toBe(at);
		expect(run.liftReply?.order?.actual[0].stamp).toBe(state);
		expect(run.liftReply?.slip).toBeUndefined();
	}
	const first = run.boxes[0];
	run.seek(marks[first].at, first);
	expect(run.box?.stage).toBe('Stored');
	expect(run.box?.slip?.complete).toBe(true);
	expect(run.liftReply?.at).toBe(414);
	run.seek(0);
	expect(run.preview?.stage).toBe('Incoming');
	expect(run.dispatched?.request?.order.actual.map((p) => p.part)).toEqual([0, 2, 4]);
	expect(run.liftReply).toBeUndefined();
});

it('never previews a simultaneous poll before submission and raises the actual 404', () => {
	const run = replay('agent-platform/2', [1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1]);
	run.seek(0);
	expect(run.preview?.request?.operation).toBe('Create');
	expect(run.liftReply).toBeUndefined();
	run.seek(22);
	expect(run.liftReply).toMatchObject({ at: 22, op: 'drop', order: { actual: [] } });
	expect(run.liftReply?.request?.order.actual[0].stamp).toBe('ID');
	expect(run.liftReply?.slip).toBeUndefined();
});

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

it('previews each publication, then follows the empty request and actual reply without stepping every copy', () => {
	const shift = campaign.find((s) => s.key === 'kits/celebrity/2')!;
	const run = new Playback(shift, [2, 1, 2, 0, 1, 1]);
	expect(run.pins).toEqual([2, 1, 2, 0, 1, 1, 0, 0, 0]);
	const stops = run.receipt.stops!.map((i) => run.receipt.marks[i]);
	expect(stops.filter((m) => m.op === 'write')).toHaveLength(3);
	expect(stops.filter((m) => m.slip)).toHaveLength(48);
	expect(stops.some((m) => m.op === 'copy')).toBe(false);
	for (const now of [0, 180, 199]) {
		run.seek(now);
		expect(run.pendingOrder?.request?.operation).toBe('Create');
		expect(run.pendingOrder?.request?.order.actual[0].key).toBe(10);
		expect(run.liftReply).toBeUndefined();
	}
	for (const now of [200, 330, 799]) {
		run.seek(now);
		expect(run.box?.text).toContain('Launch #10 · workshop 1 · 16 copies');
		expect(run.liftReply).toBeUndefined();
	}
	run.seek(800);
	expect(run.pendingOrder?.request?.operation).toBe('Read');
	expect(run.pendingOrder?.request?.order.actual).toEqual([]);
	run.seek(838);
	expect(run.liftReply).toBeUndefined();
	run.seek(838.5);
	expect(run.liftReply?.order?.actual.slice(0, 2).map((p) => p.key)).toEqual([10, 9]);
	run.seek(1980);
	expect(run.pendingOrder?.request?.order.actual[0].key).toBe(11);
	expect(run.liftReply).toBeUndefined();
	run.seek(2000);
	expect(run.box?.text).toContain('Launch #11');
	run.seek(799);
	expect(run.box).toBe(stops[0]);
});
