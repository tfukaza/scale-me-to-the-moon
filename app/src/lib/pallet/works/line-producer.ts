import type { FiniteRun } from '../../game/engine/finite-run';
import { gridHost } from '../../game/resources/module-grid';
import type { ProgramTrace } from './roof-program';
import { stopText } from '../../game/resources/packet-line';
import { Reservations } from '../../game/resources/reservations';
import { messageHopMs as hop } from '../../game/traffic';
import { workClass, type StationPlan, type Tape, type Work } from './line-core';
import type { Effects } from './line-effects';
import type { Mark } from './types';

type Admit = (at: number, priority: boolean) => boolean;

/** A producer hands a delivery to the real broker. The worker may already
 * have taken it by the time its acceptance crosses the return cable. */
export function jobProducer(run: FiniteRun, program: NonNullable<StationPlan['producer']>, tape: Tape, effects: Effects) {
	const host = gridHost(run, program);
	const cpu = new Reservations<number>();
	const traces: ProgramTrace[] = [];
	tape.program = {
		grid: program.grid, width: program.width, offset: program.offset, options: program.options,
		storage: 'RabbitMQ', hosts: [{ pad: 0, grid: program.grid, width: program.width, traces }],
	};

	return (job: Work, id: number, at: number, admit: Admit) => {
		const { key } = job;
		const label = job.kind + ' #' + key;
		const input = effects.inputFor(job);
		const trace: ProgramTrace = {
			id, key: String(key), initial: workClass(job), at, steps: [], end: tape.duration,
			submission: input, jobName: job.kind, due: job.expiry, customer: job.customer,
		};
		traces.push(trace);
		let accepted: boolean | undefined;
		function record(time: number, op: Mark['op'], text: string, from?: number, until?: number) {
			const mark = tape.record(time, 0, op, key, label + ' · ' + text, from, until);
			if (mark) {
				mark.deliveryId = id;
				if (input) mark.inFlight = input;
			}
			return mark;
		}
		run.schedule(at + hop, () => host.receive(trace, {
			work(arrive, duration, index) {
				const start = cpu.reserve(0, arrive, duration);
				const work = record(start, 'work', 'Module ' + (index + 1), undefined, start + duration);
				if (work) work.workerSlot = 0;
				return start;
			},
			call(_, source, release, respond, index) {
				// A second Call can retry a refusal. A receipt cannot be
				// submitted as another copy of the original job.
				if (source !== 'storage' || accepted) {
					release();
					return respond(accepted ? 'already-saved' : 'no-source');
				}
				const priority = program.grid[index]?.priority === true;
				run.schedule(run.engine.now + hop, arrive => {
					release();
					accepted = admit(arrive, priority);
					run.schedule(arrive + hop, returned => {
						const reply = record(returned, 'reply', accepted ? 'Queue accepted' : 'Queue full', 1);
						if (reply) {
							reply.departed = arrive;
							if (!accepted) reply.stage = 'Blocked';
						}
						respond({ arrive, start: arrive, end: arrive, value: accepted ? 'receipt' : undefined });
					});
				});
			},
			reply(value, delivered) {
				if (!accepted || value !== 'receipt') return delivered(false);
				run.schedule(run.engine.now + hop, end => {
					trace.outcome = record(end, 'reply', 'Queue receipt delivered');
					if (trace.outcome) trace.outcome.roundTripMs = end - at;
					tape.count('confirmed');
					delivered(true);
				});
			},
			stop(reason) {
				const detail = reason === 'already-saved' ? 'Already queued. Send the receipt to Reply.'
					: reason === 'no-source' ? 'Connect the Call to the queue.'
					: reason === 'no-value' ? 'Reply has no queue receipt.' : stopText[reason];
				const why = accepted === false ? 'Queue full. ' : accepted ? 'Queued without a receipt. ' : '';
				const mark = record(run.engine.now, 'drop', why + detail);
				if (!mark) return;
				mark.diagnosis = { pad: accepted === false ? 1 : 0, summary: mark.text };
				if (!accepted && job.operation === 'produce') effects.productionMiss(job, mark);
				trace.outcome = mark;
				tape.sample('confirmed', mark);
			},
		}));
	};
}
