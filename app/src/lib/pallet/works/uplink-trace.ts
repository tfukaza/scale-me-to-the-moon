import { missedDeadline } from '../../game/resources/deadline';
import type { VisitFocus } from '../../game/resources/client';
import type { RequestSlip } from '../../game/resources/order';
import type { Step } from '../../game/resources/module-grid';
import type { ProgramReplay, ProgramTrace } from './roof-program';
import { exitHold, explainingHold, socketName } from './roof-hold';
import type { ReplayPace } from './replay-pace';
import type { Mark, Receipt } from './types';

export interface UplinkTrip {
	readonly input: Mark;
	readonly request: RequestSlip;
	readonly name: string;
	readonly action: 'pickup' | 'save';
	readonly trace?: ProgramTrace;
	readonly result: Mark;
	readonly received: boolean;
	readonly refusedSave?: UplinkTrip;
	readonly index: number;
}

interface StoreContact {
	readonly mark: Mark;
	readonly ticket: UplinkTrip;
	readonly prior?: StoreContact;
}

export interface UplinkFocus {
	readonly ticket: UplinkTrip;
	readonly back?: UplinkTrip;
	readonly missing?: boolean;
}

export type InspectTrip = (ticket: UplinkTrip, instant: number, back?: UplinkTrip) => void;

const ms = (x: number) => Math.round(x * 100) / 100 + '\u00a0ms';

/** Match the offer the crew made. A new route can change the reply,
 * the packet number and even whether the offer made it onto the fiber. */
function sameOffer(a: UplinkTrip, b: UplinkTrip) {
	const left = a.request, right = b.request;
	const v = a.input.visit, w = b.input.visit;
	if (v || w) {
		if (!v || !w || v.id !== w.id || v.start !== w.start || v.submission !== w.submission) return false;
	} else if (left.recipient !== right.recipient) return false;
	if (left.at !== right.at || left.address !== right.address || left.operation !== right.operation ||
		left.object !== right.object || left.rendition?.media !== right.rendition?.media ||
		left.order.actual.length !== right.order.actual.length) return false;
	// Reads have no payload. Only compare the pieces actually submitted.
	return left.order.actual.every((part, i) => {
		const other = right.order.actual[i];
		return part.part === other.part && part.key === other.key && part.revision === other.revision &&
			part.cargo === other.cargo && part.stamp === other.stamp;
	});
}

/** Index the dock offers in their original order, including refusals.
 * A save and two pickups can have identical keys and the same caller.
 * Only the request slip identifies a trip from send to final delivery. */
export class UplinkTrace {
	readonly trips: UplinkTrip[] = [];
	private readonly visits = new Map<number, UplinkTrip>();
	private readonly storage = new Map<UplinkTrip, StoreContact>();
	private readonly inputs = new Map<RequestSlip, UplinkTrip>();
	current?: UplinkTrip;
	pinned?: UplinkTrip;
	missing = false;
	/** Distinguish previewing an idle dock from visiting an event at t=0. */
	parked = true;
	result?: Mark;
	step?: Step;
	blockedBy?: number;

	constructor(
		private readonly program: ProgramReplay,
		receipt: Receipt,
		private readonly slots: number,
		private readonly pace: ReplayPace,
	) {
		const routes = new Map<Mark, ProgramTrace>();
		for (const host of program.hosts) for (const trace of host.traces)
			if (trace.outcome) routes.set(trace.outcome, trace);
		const ends = new Map<RequestSlip, number>();
		for (const [index, mark] of receipt.marks.entries()) {
			if (mark.request && mark.order && !mark.adapter) ends.set(mark.request, index);
		}
		const saves = new Map<string, UplinkTrip>();
		for (const input of receipt.marks) {
			const request = input.request;
			if (!request || (!input.adapter && input.bufferFull !== 'sender')) continue;
			const index = ends.get(request);
			if (index === undefined) continue;
			const result = receipt.marks[index];
			const name = '#' + (this.trips.length + 1);
			const action = request.operation === 'Read' ? 'pickup' : 'save';
			// A wrong copy still reached the customer. Match a refused write
			// only to a subsequent request for that exact record and edition.
			const received = result.op === 'reply' || (result.roundTripMs !== undefined && !!result.order?.actual.length);
			const wanted = result.order?.wanted[0], got = result.order?.actual[0];
			const save = saves.get(request.address);
			const sent = save?.request.order.actual[0];
			const refusedSave = request.operation === 'Read' && received && wanted && got &&
				wanted.key === got.key && wanted.revision !== got.revision &&
				save?.result.bufferFull && save.result.at <= request.at &&
				sent?.key === wanted.key && sent.revision === wanted.revision ? save : undefined;
			const trip: UplinkTrip = { input, request, index, result, trace: routes.get(result), name, action, received, refusedSave };
			if (request.operation === 'Update' || request.operation === 'Create') saves.set(request.address, trip);
			this.trips.push(trip);
			this.inputs.set(request, trip);
			if (input.visit?.submission !== undefined) this.visits.set(input.visit.submission, trip);
		}
		// Walk journal order once. A read snapshots at service start. A
		// commit at the same millisecond counts only if it ran first.
		const writes = new Map<string, StoreContact>();
		for (const mark of receipt.marks) {
			if (mark.stockCode === undefined || mark.version === undefined) continue;
			const ticket = this.forCustomer(mark.visit);
			if (!ticket) continue;
			const key = mark.pad + '/' + mark.stockCode;
			if (mark.completesService && mark.op === 'write') {
				const save = { mark, ticket };
				this.storage.set(ticket, save);
				writes.set(key, save);
			} else if (mark.op === 'read' && mark.originRead !== undefined) {
				const prior = writes.get(key);
				this.storage.set(ticket, { mark, ticket, prior: prior?.mark.version === mark.version ? prior : undefined });
			}
		}
	}

	forCustomer(visit?: VisitFocus) {
		if (visit?.submission === undefined) return;
		const trip = this.visits.get(visit.submission);
		if (trip?.input.visit?.id === visit.id && trip.input.visit.start === visit.start) return trip;
	}

	owner(mark?: Mark) {
		const slip = mark?.request ?? mark?.inFlight;
		return slip ? this.inputs.get(slip) : this.forCustomer(mark?.visit);
	}

	/** Only the version actually observed at this store can implicate a
	 * competing save. A future edit and a matching key on another disk
	 * cannot explain the copy already in the customer's hands. */
	precedingSave(ticket: UplinkTrip, now: number) {
		const { result } = ticket;
		const wanted = result.order?.wanted[0], got = result.order?.actual[0];
		if (now < result.at || !ticket.received || !wanted || !got ||
			wanted.key !== got.key || wanted.revision === got.revision) return;
		const prior = this.storage.get(ticket)?.prior;
		return prior?.mark.version === got.revision ? prior : undefined;
	}

	stored(ticket: UplinkTrip, now: number) {
		const record = this.storage.get(ticket);
		if (!record || record.mark.at > now) return;
		const { mark } = record;
		const earlier = this.precedingSave(ticket, now);
		const prefix = earlier ? 'Saved ' + ms(earlier.mark.at) + ' → ' : '';
		return prefix + (mark.op === 'write' ? 'Saved' : 'Read') + ' v' + mark.version + ' at ' + ms(mark.at);
	}

	refit(previous?: UplinkTrip) {
		if (!previous) return;
		let match: UplinkTrip | undefined;
		for (const trip of this.trips) {
			if (!sameOffer(previous, trip)) continue;
			if (match) return; // Never substitute one simultaneous offer for another.
			match = trip;
		}
		return match;
	}

	/** A refusal is a measured outcome, but the kit on the rejected
	 * pallet is not a revision delivered back to its owner. */
	summary(trip: UplinkTrip, now: number) {
		const { request, result } = trip;
		if (now < result.at) return;
		const elapsed = ms(result.at - request.at);
		const late = result.slip?.lateByMs;
		const duration = late ? elapsed + ' · ' + ms(late) + ' late' : elapsed;
		if (result.bufferFull === 'sender') return 'Dock full · ' + duration;
		if (result.bufferFull === 'intake') return 'Intake full · ' + duration;
		if (!trip.received) return (result.diagnosis?.summary ?? result.text).replace(/\.$/, '') + ' · ' + duration;
		const got = result.order?.actual[0], wanted = result.order?.wanted[0];
		if (!got) return 'Empty reply · ' + duration;
		if (wanted && got.key !== wanted.key) return 'Wrong kit · ' + duration;
		const version = 'v' + got.revision;
		if (wanted && got.revision !== wanted.revision) return version + ' · needed v' + wanted.revision + ' · ' + duration;
		return version + (result.slip?.complete ? '' : ' · wrong parts') + ' · ' + duration;
	}

	/** Explain sender time separately from wire latency and work on the roof. */
	dispatchWait(trip: UplinkTrip, now: number) {
		const { input, request } = trip;
		if (input.adapter && now >= input.adapter.start && input.adapter.start > request.at)
			return ms(input.adapter.start - request.at) + ' queued at dock';
	}

	/** One seek per measured instant. A refusal at dispatch and an
	 * immediate adapter start each have only one stop at the dock. */
	stops(trip: UplinkTrip) {
		const { input, request, trace, result } = trip;
		const stops: { at: number; label: string }[] = [];
		function add(at: number | undefined, label: string) {
			if (at !== undefined && at >= request.at && at < result.at) stops.push({ at, label });
		}
		add(request.at, 'Dispatch');
		if (input.adapter) {
			add(input.adapter.start, 'Send');
			add(input.adapter.end, 'Fiber');
		}
		if (trace) {
			add(trace.entered, 'Intake');
			for (const step of trace.steps) {
				const call = step.call ?? step.unanswered;
				if (!call || step.returnOnly) continue;
				add(call.arrive, this.program.storage);
				if (step.call && step.call.start > call.arrive) add(step.call.start, 'Service');
			}
			add(exitHold(trace)?.start, 'Hold');
		}
		const store = this.storage.get(trip)?.mark;
		if (store) add(store.at, store.op === 'write' ? 'Commit' : 'Read');
		stops.push({ at: result.at, label: 'Outcome' });
		stops.sort((a, b) => a.at - b.at);
		return stops.filter((stop, i) => !i || stop.at !== stops[i - 1].at);
	}

	/** Begin a little before the measured bottleneck. A simultaneous
	 * burst may have no prior frame at all. Show that exact refusal. */
	watch(trip: UplinkTrip) {
		const { input, request, result, trace } = trip;
		const until = result.at;
		const hold = trace && explainingHold(trace);
		const snapshot = this.storage.get(trip);
		let title = 'Trace ' + trip.name;
		let roof: number | undefined;
		let start = input.adapter?.start ?? request.at;
		if (result.bufferFull === 'sender') {
			title = 'Watch dock';
			start = this.pace.simulatedAt(Math.max(0, this.pace.screenAt(until) - 1800));
		} else if (result.bufferFull === 'intake') title = 'Watch intake';
		else if (trip.received && result.stale?.length && snapshot) {
			title = 'Watch read';
			start = snapshot.mark.at;
		} else if (hold) {
			title = 'Watch exit';
			roof = this.program.hosts.findIndex(host => trace && host.traces.includes(trace));
			start = hold.start;
		} else if (input.adapter && input.adapter.start > request.at) {
			title = 'Watch send';
			start = Math.max(request.at, this.pace.simulatedAt(Math.max(0, this.pace.screenAt(start) - 850)));
		}
		return { title, roof, from: this.pace.simulatedAt(Math.max(0, this.pace.screenAt(start) - 300)), until };
	}

	private visible(now: number) {
		let oldest: UplinkTrip | undefined, latest: UplinkTrip | undefined;
		for (const trip of this.trips) {
			if (trip.request.at > now) break;
			if (trip.result.at === now && trip.result.bufferFull) return trip;
			if (trip.result.at > now) oldest ??= trip;
			else if (!latest || latest.result.at < trip.result.at) latest = trip;
		}
		return oldest ?? latest;
	}

	seek(now: number, parked: boolean, focus?: Mark) {
		this.parked = parked;
		const trip = this.current = this.missing ? undefined :
			this.pinned ?? (parked ? undefined : focus ? this.owner(focus) : this.visible(now));
		const active = trip && !parked && now >= trip.request.at ? trip : undefined;
		this.result = active && active.result.at <= now ? active.result : undefined;
		this.step = this.result ? undefined : active?.trace?.steps.findLast(s => s.arrive <= now && now < s.end);
		const { step } = this;
		this.blockedBy = step && step.blockedAt !== undefined && now >= step.blockedAt && !step.belt?.length && trip?.trace
			? trip.trace.steps[trip.trace.steps.indexOf(step) + 1]?.index : undefined;
	}

	private machine(i: number) {
		const block = this.program.grid[i];
		return block ? socketName[block.kind] : 'socket';
	}

	/** A stalled return table is different from waiting for a CPU. */
	private working(step: Step, trace: ProgramTrace, now: number) {
		const { call, blockedAt } = step;
		if (blockedAt !== undefined && this.blockedBy !== undefined)
			return this.machine(this.blockedBy) + ' busy · ' + ms(now - blockedAt);
		if (now < step.start) return 'Waiting for CPU · ' + ms(now - step.arrive);
		if (call && now >= call.depart) {
			if (now < call.arrive) return 'To ' + this.program.storage;
			if (now < call.start) return 'Waiting at ' + this.program.storage;
			if (now < call.end) return this.program.storage + (trace.initial === undefined ? ' read' : ' write');
			if (now < call.returned) return 'Back to Call';
			if (now < call.liftAt) return 'Return lift busy';
			if (now < call.resume) return 'Waiting for CPU · ' + ms(now - call.liftAt);
			return 'Return lift';
		}
		return this.machine(step.index);
	}

	/** The launch clock starts at dispatch, including the time spent
	 * waiting for the adapter. A second pickup has its own cutoff. */
	activity(now: number) {
		if (!this.current) return 'Select a request to follow its kit.';
		const { input, name } = this.current;
		const result = this.result;
		if (result) {
			if (result.bufferFull === 'sender') return 'No send · the kit stayed at the dock.';
			if (result.bufferFull === 'intake') return 'Sent · no space at Intake.';
			const prior = this.current.refusedSave;
			if (prior && result.roundTripMs !== undefined) {
				const site = prior.result.bufferFull === 'sender' ? 'dock' : 'intake';
				return ms(result.roundTripMs) + ' · Save refused at ' + site;
			}
			return name + ' · ' + this.summary(this.current, now);
		}
		if (this.parked || now < input.at) return name + ' · waiting to dispatch';
		const due = input.responseDueAt;
		const prefix = name + ' · ';
		if (due === undefined || !Number.isFinite(due)) return prefix + ms(now - input.at) + ' since dispatch';
		return prefix + (missedDeadline(now, due)
			? ms(now - due) + ' overdue' : ms(Math.max(0, due - now)) + ' left');
	}

	note(now: number) {
		const trip = this.current;
		if (!trip) return;
		const { request, input, trace, result, name, action } = trip;
		const label = name + ' ' + action + ' · ';
		if (this.result) {
			if (result.bufferFull === 'sender') return label + 'Dock full · ' + this.slots + '/' + this.slots;
			if (result.bufferFull === 'intake') return label + 'Server platform intake full';
			if (result.diagnosis) return label + result.diagnosis.summary.replaceAll(' ms', '\u00a0ms');
			if (result.op === 'drop' || !result.slip?.complete) {
				const parts = result.order;
				if (request.operation === 'Read' && result.roundTripMs !== undefined && parts?.actual.length && parts.wanted.length) {
					const got = parts.actual[0].revision, wanted = parts.wanted[0].revision;
					if (got !== wanted) return label + 'Got\u00a0v' + got + ' · needed\u00a0v' + wanted;
				}
				return label + this.summary(trip, now);
			}
			const late = result.slip.lateByMs;
			if (late && input.adapter && input.adapter.start > request.at)
				return label + ms(input.adapter.start - request.at) + ' queued · ' + ms(late) + ' late';
			return label + (late ? ms(late) + ' late' : 'Delivered in ' + ms(result.at - request.at));
		}
		if (this.parked || now < request.at) return label + 'Dispatch at ' + ms(request.at);
		if (input.adapter) {
			if (now < input.adapter.start) return label + 'Queued at dock · ' + ms(now - request.at);
			if (now < input.adapter.end) return label + 'Sending · ' + ms(input.adapter.end - input.adapter.start);
			const arrival = trace?.entered ?? (result.bufferFull === 'intake' ? result.at : undefined);
			if (arrival !== undefined && now < arrival) return label + 'Fiber · ' + ms(arrival - input.adapter.end);
		}
		if (trace) {
			if (this.step) return label + this.working(this.step, trace, now);
			if (trace.entered !== undefined && now >= trace.entered && !trace.steps.length) return label + 'At the server platform';
			if (trace.entered !== undefined && now >= trace.entered && now < trace.steps[0].arrive)
				return label + 'Waiting at Intake';
			if (trace.steps.length && now >= trace.steps.at(-1)!.end) return label + 'Returning to dock';
		}
		return label + 'On the fiber';
	}
}
