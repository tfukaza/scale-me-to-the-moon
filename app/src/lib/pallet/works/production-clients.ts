import { ClientAgent, type ClientReading } from '../../game/resources/client';
import type { RequestSlip } from '../../game/resources/order';
import type { Batch, Tape } from './line-core';
import { ms, type Effects } from './line-effects';
import type { ProgramTrace } from './roof-program';
import type { Mark } from './types';

const duration = (t: number) => t >= 1000 && Number.isInteger(t) ? t / 1000 + ' s' : ms(t) + ' ms';

/** Read the actual queue receipt and availability of the requested copy.
 * The original submission distinguishes two renditions of the same source.
 * An archive customer cannot use a copy stranded on a worker. */
export function productionClients(batch: Batch, tape: Tape, effects: Effects) {
	if (!tape.program || !batch.work.some(job => job.customer)) return;
	const submissions = new Map<RequestSlip, ProgramTrace>();
	for (const host of tape.program.hosts) for (const trace of host.traces)
		if (trace.submission) submissions.set(trace.submission, trace);
	const copies = new Map<RequestSlip, Mark>();
	for (const mark of tape.marks)
		if (mark.request?.rendition && !(batch.publish && mark.stage === 'Encoded'))
			copies.set(mark.request, mark);

	const people = new Map<string, ClientAgent>();
	const readings: ClientReading[] = [];
	for (const job of batch.work) {
		if (!job.customer || job.operation !== 'produce' || job.at > batch.duration) continue;
		const input = effects.inputFor(job);
		if (!input) continue;
		const { id, name } = job.customer;
		let person = people.get(id);
		if (!person) people.set(id, person = new ClientAgent(id));
		const visit = person.begin(job.at, { due: job.expiry });
		const trace = submissions.get(input);
		const receipt = trace?.outcome;
		const copy = copies.get(input);
		const title = job.kind + ' #' + job.key;
		const destination = batch.publish ? ' in S3' : '';
		const limit = job.expiry === undefined ? '' : job.at === 0 ? ' by ' + duration(job.expiry)
			: ' within ' + duration(job.expiry - job.at);
		const request = 'Send a ticket. I need ' + title + ' ready' + destination + limit + '.';
		let result: string | undefined, missed: string | undefined;
		let update: ClientReading['update'];
		const output = copy?.stage === 'Queued' || copy?.stage === 'Processing' || copy?.stage === 'Blocked' ? undefined : copy;
		if (output && output.at < (receipt?.at ?? batch.duration)) visit.available(output.at);
		if (!trace && copy?.stage === 'Blocked') visit.close(copy.at, 'rejected');
		else if (!receipt || trace.stop) visit.close(receipt?.at ?? batch.duration, 'unconfirmed');
		else {
			visit.accept(trace.id, receipt.at);
			const ticket = 'Ticket in ' + ms(receipt.at - job.at) + ' ms.';
			update = { at: receipt.at, text: ticket };
			if (!output?.slip)
				visit.close(Math.max(receipt.at, copy?.at ?? batch.duration), 'unavailable');
			else {
				visit.finish(Math.max(receipt.at, output.at), output.slip.complete);
				if (!output.slip.complete) missed = ticket + ' The parts were wrong.';
				else if (output.slip.lateByMs) missed = ticket + ' ' + title + ' was ' + ms(output.slip.lateByMs) + ' ms late.';
				else result = ticket + ' ' + title + ' is ready' + destination + '.';
			}
		}
		readings.push({ ...visit.reading(name, request, result, missed), submission: trace?.id, update });
	}
	return readings;
}
