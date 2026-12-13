import { describe, expect, it } from 'vitest';
import type { QueueDesign } from '../queue-contracts';
import { QueueTrial } from '../queue-trial';

function finish(design: QueueDesign) {
	const trial = new QueueTrial(design);
	while (!trial.done) trial.tick();
	return trial;
}

const upload = { stage: 'upload', profile: 'burst', mode: 'buffered', workers: 2, capacity: 6 } as const;

describe('upload contracts', () => {
	it('rejects at admission and acknowledges stored jobs before they complete', () => {
		const trial = new QueueTrial(upload);
		trial.tick();
		expect(trial.snapshot()).toMatchObject({ time: 0, offered: 8, accepted: 6, rejected: 2, depth: 4, completed: 0 });
		expect(trial.snapshot().jobs[6].trace.at(-1)?.text).toContain('queue is full');
		trial.tick();
		trial.tick();
		expect(trial.snapshot().jobs[0].trace).toEqual(expect.arrayContaining([
			{ at: 0, text: 'Producer received acknowledgement' },
			{ at: 2, text: 'Work completed' },
			{ at: 2, text: 'Worker acknowledged completion' },
		]));
		const inline = new QueueTrial({ ...upload, mode: 'inline' });
		inline.tick();
		expect(inline.snapshot()).toMatchObject({ accepted: 0, rejected: 6, depth: 0 });
		inline.tick();
		inline.tick();
		expect(inline.snapshot().jobs[0].trace.at(-1)).toEqual({ at: 2, text: 'Producer received acknowledgement' });
	});

	it('absorbs the short burst but needs more service capacity for sustained traffic', () => {
		const burst = finish({ ...upload, capacity: 16 });
		expect(burst.result().card).toMatchObject({ passed: true, stage: 'upload-burst' });
		expect(burst.snapshot()).toMatchObject({ accepted: 14, completed: 14, lease: 15 });
		const sustained = finish({ ...upload, profile: 'sustained', workers: 4, capacity: 16 });
		expect(sustained.result().card).toMatchObject({ passed: false, stage: 'upload-sustained' });
		expect(sustained.snapshot()).toMatchObject({ accepted: 36, completed: 31, rejected: 0 });
		const scaled = finish({ ...upload, profile: 'sustained', workers: 6 });
		expect(scaled.result().card.passed).toBe(true);
		expect(scaled.snapshot()).toMatchObject({ completed: 36, lease: 32 });
		const settled = scaled.snapshot();
		scaled.tick();
		expect(scaled.snapshot()).toEqual(settled);
	});
});

describe('lost receipts and retries', () => {
	it('loses the failed job after early acknowledgement and does not redeliver', () => {
		const trial = finish({ stage: 'receipt', ack: 'handoff', idempotent: false });
		expect(trial.snapshot()).toMatchObject({ completed: 5, deadLetters: 0 });
		expect(trial.snapshot().jobs[0].status).toBe('lost');
		expect(trial.result().card.rows).toContainEqual({ id: 'retries', label: 'Redeliveries', value: 0 });
	});

	it('retries visibility timeouts, backs off explicit failures, and dead-letters after three deliveries', () => {
		const jobs = finish({ stage: 'receipt', ack: 'commit', idempotent: true }).snapshot().jobs;
		expect(jobs[0].trace).toEqual(expect.arrayContaining([
			{ at: 1, text: 'Worker failed before the write' },
			{ at: 4, text: 'Ready for redelivery' },
			{ at: 5, text: 'Worker acknowledged after commit' },
		]));
		expect(jobs[2].status).toBe('dead');
		expect(jobs[2].trace.filter(event => event.text.startsWith('Retry scheduled for')).map(event => event.at))
			.toEqual([2, 6]);
		expect(jobs[2].trace.filter(event => event.text.startsWith('Worker') && event.text.includes('started'))).toHaveLength(3);
	});

	it('applies the same redelivery twice only when destination writes are repeatable', () => {
		const repeated = finish({ stage: 'receipt', ack: 'commit', idempotent: false });
		const idempotent = finish({ stage: 'receipt', ack: 'commit', idempotent: true });
		expect(repeated.result().card.passed).toBe(false);
		expect(repeated.result().card.rows.find(row => row.id === 'duplicate')?.value).toBe(1);
		expect(repeated.snapshot().jobs[1].trace).toContainEqual({ at: 1, text: 'Worker acknowledgement lost after commit' });
		expect(idempotent.result().card.passed).toBe(true);
		expect(idempotent.result().card.rows.find(row => row.id === 'suppressed')?.value).toBe(1);
		expect(idempotent.snapshot()).toMatchObject({ completed: 6, deadLetters: 1 });
	});

	it('limits retries without losing recoverable work and redrives the same job after repair', () => {
		const design = { stage: 'receipt', ack: 'commit', idempotent: true } as const;
		const [low, balanced, high] = ([1, 3, 6] as const).map(deliveries => finish({ ...design, deliveries }));
		expect(low.result().outcomes).toMatchObject({ 'Valid jobs committed and acknowledged by 12 s': 4,
			'Distinct valid writes committed': 5, 'Valid jobs acknowledged by workers': 4, 'Malformed job quarantined': 1 });
		expect(low.snapshot()).toMatchObject({ completed: 4, committed: 5, deadLetters: 3 });
		expect(low.snapshot().jobs[1]).toMatchObject({ id: 2, status: 'dead', written: true, completedAt: null, workerAcknowledgedAt: undefined });
		expect(high.result().outcomes).toMatchObject({ 'Valid jobs committed and acknowledged by 12 s': 6, 'Malformed job quarantined': 0 });
		expect(balanced.result().card.passed).toBe(true);
		expect(balanced.repairMalformed()).toBe(true);
		while (!balanced.done) balanced.tick();
		expect(balanced.snapshot().jobs[2]).toMatchObject({ id: 3, status: 'complete' });
		expect(balanced.result().card.rows).toContainEqual({ id: 'redriven', label: 'Repaired write committed (s)', value: 14 });
		expect(balanced.result().card.passed).toBe(true);
		expect(balanced.repairMalformed()).toBe(false);
	});
});

describe('dispatch policies', () => {
	it('supports parallel order groups while serializing each reservation and shipment', () => {
		const parallel = finish({ stage: 'order', policy: 'parallel' });
		const global = finish({ stage: 'order', policy: 'global' });
		const grouped = finish({ stage: 'order', policy: 'keyed' });
		expect(parallel.snapshot().jobs[1].status).toBe('invalid');
		expect(global.result().card.passed).toBe(false);
		expect(global.result().card.rows.find(row => row.id === 'shipped')?.value).toMatch(/^2 \/ 3/);
		expect(grouped.result().card.passed).toBe(true);
		expect(grouped.snapshot().jobs[2].trace).toContainEqual({ at: 0, text: 'Worker 2 started attempt 1' });
	});

	it.each([
		['arrival', 0, 8, false],
		['urgent', 10, 2, false],
		['weighted', 7, 5, true],
	] as const)('scores %s using both delivery classes', (policy, urgent, routine, passed) => {
		const trial = finish({ stage: 'priority', policy });
		const card = trial.result().card;
		expect(card.passed).toBe(passed);
		expect(card.rows.find(row => row.id === 'urgent')?.value).toContain(urgent + ' / 10');
		expect(card.rows.find(row => row.id === 'routine')?.value).toContain(routine + ' / 8');
	});
});

describe('late consumers and retention', () => {
	it('divides newly arriving work between readers using one shared queue', () => {
		const trial = finish({ stage: 'audit', storage: 'queue' });
		expect(trial.snapshot().readers.map(reader => reader.total)).toEqual([28, 4]);
		expect(trial.result().card.passed).toBe(false);
	});

	it('reconstructs only retained history and tracks each reader independently', () => {
		const short = finish({ stage: 'audit', storage: 'short' });
		const long = finish({ stage: 'audit', storage: 'long' });
		expect(short.snapshot().readers[1]).toMatchObject({ total: 22, lag: 0, offsets: [16, 16], expired: 10 });
		expect(short.snapshot().jobs[0].trace).toContainEqual({ at: 8, text: 'Retention window ended' });
		expect(short.result().card.passed).toBe(false);
		expect(long.snapshot().readers.map(reader => reader.total)).toEqual([32, 32]);
		expect(long.snapshot().jobs[0].trace).toContainEqual({ at: 12, text: 'Audit view committed its offset' });
		expect(long.result().card.passed).toBe(true);
	});
});

describe('the trial clock', () => {
	it('plays every whole second that has ended, whatever stride the host takes', () => {
		const ticked = new QueueTrial(upload), strode = new QueueTrial(upload);
		for (let n = 0; n < 5; n++) ticked.tick();
		// 5.9 s have passed: seconds 0 to 4 are over, the sixth is not.
		strode.advanceTo(5900);
		expect(strode.reached).toBe(5000);
		expect(strode.snapshot()).toEqual(ticked.snapshot());
		strode.advanceTo(5950);
		expect(strode.snapshot()).toEqual(ticked.snapshot());
	});

	it('stops at the end of the trial', () => {
		const trial = new QueueTrial(upload);
		trial.advanceTo(1_000_000);
		expect(trial.done).toBe(true);
		expect(trial.snapshot().time).toBe(trial.end);
		expect(trial.snapshot().depthHistory.length).toBe(trial.end + 1);
	});
});

