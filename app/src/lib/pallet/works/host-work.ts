import type { Processor } from '../../factory/machine-service';
import { serveProcessor } from '../../game/stations/processor';
import { messageHopMs } from '../../game/traffic';
import type { Batch, StationPlan, Tape, Work } from './line-core';
import type { Mark } from './types';
import type { Effects } from './line-effects';

/** The cost of a job travels with its contents, regardless of who picks it up. */
export function jobCost(batch: Batch, job: Work) {
	return job.operation === 'produce' && batch.msPerPiece && job.box && !job.foreground
		? batch.msPerPiece * job.box.payload.length
		: job.work;
}

type Schedule = (at: number, run: (at: number) => void) => void;

/** Admit jobs on the same app CPU as foreground calls. A job handed
 * to the broker before a host failure is no longer owned by the app. */
export function intakeFor(
	batch: Batch, plan: StationPlan, tape: Tape, effects: Effects, schedule: Schedule,
) {
	const host = batch.host;
	if (!host) return;
	const cores = plan.hostFloors ?? 1;
	const speed = plan.cpuSpeed ?? 1;
	const lanes: number[] = Array(cores).fill(0);
	const cpu: Processor = { free: 0, lanes };
	const outage = batch.incident;
	if (outage) schedule(outage.start, () => {
		cpu.free = outage.end;
		lanes.fill(outage.end);
		if (cpu.held) cpu.held.length = 0;
	});
	tape.count('lease', cores * speed * host.cpuRent);
	return (job: Work, send: (arrival: number) => void) => {
		const { at, key } = job;
		const input = effects.inputFor(job);
		const local = plan.inline && !job.foreground;
		const process = job.foreground || local;
		const parse = job.foreground ? 0 : host.intakeMs / speed;
		const cost = parse + (process ? jobCost(batch, job) / speed : 0);
		const slot = serveProcessor(cpu, at, 1000 * cores, Infinity, cores + host.waiting, cost);
		if (slot === 'queue') return effects.blocked(job, at, 'full');
		const { start, end, lane = 0 } = slot;
		const visit: NonNullable<Mark['hostVisit']> = {
			arrived: at, start, end, lane, action: job.foreground ? 'read' : local ? 'process' : 'forward',
		};
		const cut = outage && at < outage.start ? outage.start : Infinity;
		if (start > at) {
			const wait = tape.record(at, 0, 'wait', key, job.kind + ' #' + key + ' · CPU busy', undefined, Math.min(cut, start));
			if (wait) {
				if (input) wait.inFlight = input;
				wait.hostVisit = visit;
				wait.stage = 'Queued';
				wait.waitingFor = job.foreground ? 'read' : 'write';
			}
		}
		if (parse && start < cut) {
			const entry = tape.record(start, 0, 'work', key, 'Accept #' + key, undefined, Math.min(cut, start + parse));
			if (entry) {
				if (input) entry.inFlight = input;
				entry.cpu = lane;
				entry.hostVisit = visit;
			}
		}
		const begin = start + parse;
		if (process && begin < cut) {
			const work = tape.record(begin, 0, 'work', key, job.kind + ' #' + key + ' · Server platform', undefined, Math.min(end, cut));
			if (work) {
				if (input) work.inFlight = input;
				work.cpu = lane;
				work.hostVisit = visit;
				if (local) work.localWorkKind = host.machine;
				if (end > batch.duration || end > cut) work.serviceEnd = end;
			}
		}
		if (end > cut) {
			schedule(cut, () => effects.blocked(job, cut, 'interrupted'));
		} else if (end > batch.duration) effects.unfinished(job, 0, end - batch.duration);
		else if (process) schedule(end, (done) => effects.output(job, begin, done, 0, schedule, lane));
		else if (end + messageHopMs > batch.duration) effects.unfinished(job, 0);
		else schedule(end + messageHopMs, send);
	};
}
