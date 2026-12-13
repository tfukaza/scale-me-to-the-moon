import { Wakes } from '../../game/engine/wakes';
import { BrokerQueue, type BrokerRules } from '../../game/resources/broker';
import { WorkerSlots } from '../../game/resources/workers';
import { fifo } from '../../game/work-queue';
import { work, type PartHost, type Work, type WorkSource } from './component';

/**
 * How a part holds requests for others: oldest first, as many as arrive, each handed out once and let go when
 * the part that took it has finished. A part with a limit of its own turns the newest away itself.
 */
export const holding: BrokerRules = { capacity: Infinity, policy: fifo, ack: 'commit', deliveries: 1 };

export interface CrewRules {
	/**
	 * How long a slot is busy with one piece of work, from taking it to handing it back: a part that does `n`
	 * pieces a second gives 1000 / n. The crossing to the part is part of that time.
	 */
	cycleMs(): number;
	/** Whether a free slot may start work at `at`. A crew without this rule always may. */
	ready?(at: number): boolean;
	started?(at: number): void;
	finished?(at: number): void;
}

/**
 * The worker slots of a part that takes work other parts hold. A free slot asks the sources in the order given,
 * so the first one is served first. The part calls `run` when work may wait and at every moment the crew asked for.
 */
export class Crew {
	private readonly slots = new WorkerSlots<Work, WorkSource>();
	private readonly wakes: Wakes;
	private at = 0;

	constructor(private readonly host: Pick<PartHost<string, string>, 'take' | 'give' | 'wake' | 'hopMs'>,
		sources: readonly WorkSource[], count: number, private readonly rules: CrewRules) {
		this.slots.add('', sources, count);
		this.wakes = new Wakes(time => host.wake(time));
	}

	get idle() {
		for (const slot of this.slots.slots) if (slot.job === undefined) return true;
		return false;
	}

	/** Asks for a round at `time`, once however often it is asked. */
	wakeAt(time: number) { this.wakes.at(time); }

	/** Hands back the work that is due at `at`, then starts what the sources hand out on every free slot. */
	run(at: number) {
		this.at = at;
		this.wakes.begin(at);
		this.slots.finish(at, this.finish);
		this.slots.dispatch(at, this.accepts, this.start);
	}

	private readonly finish = (done: Work, _slot: unknown, source: WorkSource) => {
		this.host.give(source, done, this.at);
		this.rules.finished?.(this.at);
	};
	private readonly accepts = () => this.rules.ready?.(this.at) ?? true;
	private readonly start = (taken: Work, _slot: unknown, source: WorkSource) => {
		const end = this.host.take(source, taken, this.at, Math.max(0, this.rules.cycleMs() - this.host.hopMs));
		this.wakes.at(end);
		this.rules.started?.(this.at);
		return end - this.at;
	};
}

/**
 * A buffer of requests that another part works off. A request that finds room in the buffer is accepted and
 * waits there as long as it takes. One that finds none waits at the door: it is accepted when a part takes it or
 * room opens, and turned away when neither has happened by the time a request may wait at a busy machine. A
 * request goes on once its work is done.
 */
export function buffer(host: Pick<PartHost<'buffer', 'accepted' | 'rejected'>, 'read' | 'count' | 'offer' | 'hold' | 'fail' | 'pass' | 'wake'>,
	kind: string, patienceMs: number) {
	const held = new BrokerQueue<Work>(holding);
	/** The requests waiting at the door. */
	const atDoor = new Map<number, Work>();
	let rejected = 0;
	return {
		held,
		/** How many it turned away in the second under way. */
		get rejected() { return rejected; },
		arrive(id: number, at: number) {
			const item = work(id, kind, id, at);
			atDoor.set(id, item);
			held.admit(item);
			host.offer();
			if (item.state !== 'waiting') return;
			host.hold(id);
			if (held.depth > host.read('buffer')) return host.wake(at + patienceMs, id);
			atDoor.delete(id);
			host.count('accepted', id);
		},
		taken(id: number) {
			if (atDoor.delete(id)) host.count('accepted', id);
		},
		wake(at: number, token: number) {
			const item = atDoor.get(token);
			if (!item) return;
			atDoor.delete(token);
			if (held.depth <= host.read('buffer')) return host.count('accepted', token);
			held.drop(item);
			rejected++;
			host.count('rejected', token);
			host.fail(token, at, true);
		},
		done(id: number, at: number) { host.pass(id, at); },
		close() { rejected = 0; },
	};
}
