import type { Delivery } from '../../game/resources/broker';

export interface Monitor {
	name: string;
	art: string;
	idle: string;
}
export interface Status {
	detail: string;
	up: boolean;
}
export const status = (detail: string, up = true): Status => ({ detail, up });

/** How long a part takes over a request it deals with at once. */
export const serveMs = 6;

/** A request one part holds until another part has done the work on it. */
export interface Work extends Delivery {
	/** When it began to wait. */
	readonly since: number;
}
export function work(id: number, kind: string, key: string | number, since: number): Work {
	return { id, kind, key, since, eligible: since, attempts: 0, state: 'waiting' };
}

/** The work another part holds, as a part that takes from it sees it. */
export interface WorkSource {
	/** Hands out the next piece of work that `accepts` allows, oldest first. */
	take(at: number, accepts?: (work: Work) => boolean): Work | undefined;
	/** How many pieces wait. */
	readonly depth: number;
}

/**
 * What a part can reach on the floor it is installed on. `I` names its inputs and `O` its outputs. All times are
 * simulated ms.
 */
export interface PartHost<I extends string, O extends string> {
	readonly linkLoss?: import('../../game/engine/link-loss').LinkLosses;
	readonly now: number;
	/** How long work takes to cross to this part from the part that holds it. */
	readonly hopMs: number;
	/** What input `name` reads at this moment: a fixed number, a design control, the age of an event or another part's output. */
	read(name: I): number;
	/** The work held by the part wired to input `name`. */
	source(name: I): WorkSource;
	/**
	 * Adds one to output `port` for the second under way. With a request, the count also belongs to the second
	 * that request set out in, which is where a promise kept on arrival looks for it.
	 */
	count(port: O, id?: number): void;
	/** The request leaves this part at `at`: on to the part wired to take it, or back the way it came. */
	pass(id: number, at: number): void;
	/** The request ends at this part at `at`. `refused` marks one the part turned away at its door. */
	fail(id: number, at: number, refused?: boolean): void;
	/** The request waits in this part from now on, until another part takes it or it ends. */
	hold(id: number): void;
	/** A request of the part's own starts here now. */
	spawn(): number;
	/** Asks for `wake` at `at`, with a number of the part's choosing. */
	wake(at: number, token?: number): void;
	/** Tells the parts that take this part's held work that some waits, in the order the recipe lists them. */
	offer(): void;
	/** Takes `work` from `source` at `at` for `serviceMs` of work at this part. Returns when that work ends. */
	take(source: WorkSource, work: Work, at: number, serviceMs: number): number;
	/** Hands finished `work` back to the part that held it. */
	give(source: WorkSource, work: Work, at: number): void;
}

/** What one installed part does. It keeps its own state: each installation is created on its own. */
export interface PartBehaviour<O extends string, M extends string> {
	/** A second begins. A part that follows a schedule, such as a fault, reads it here. */
	open?(second: number): void;
	/** A request reaches the part. */
	arrive?(id: number, at: number): void;
	/** A request passes the point the part watches. */
	passing?(at: number): void;
	/** A moment the part asked for has come. `token` is the number it gave, or -1. */
	wake?(at: number, token: number): void;
	/** Work may wait in a queue the part takes from. */
	work?(at: number): void;
	/** Another part took request `id` from the work this part holds. */
	taken?(id: number, at: number): void;
	/** Another part finished work this part held: request `id` is back at `at`. */
	done?(id: number, at: number): void;
	/** What output `port` stands at, for an output that is a level and not a count. */
	level?(port: O): number | undefined;
	/** How each monitor reads. Counts in it are of the second under way. */
	status?(): Record<M, Status>;
	phase?(): string | undefined;
	/** The work the part holds for other parts to take. */
	readonly held?: WorkSource & { settle(work: Work): void };
	/** The second ended: what the part counted for its monitors starts again. */
	close?(second: number): void;
}

/** How requests and work reach a part. */
export interface Flow<I extends string, O extends string> {
	/** Requests reach the part on this input, and the ones that go on are counted on this output. */
	readonly stream?: readonly [requests: I, passed: O];
	/** The part watches requests pass this input and starts requests of its own, counted on this output. */
	readonly tap?: readonly [requests: I, started: O];
	/** Inputs that name a part whose held work this part takes. */
	readonly takes?: readonly I[];
}

/**
 * A kind of part. Each installation gets its own behaviour and state from `create`. A part acts on one request
 * at a time, at the moment the request reaches it, and counts what it did on its outputs.
 */
export function component<const I extends string, const O extends string, const M extends string>(
	inputs: readonly I[],
	outputs: readonly O[],
	monitors: Record<M, Monitor>,
	create: (seed: number, host: PartHost<I, O>) => PartBehaviour<O, M>,
	flow: Flow<I, O> = {},
) {
	return { inputs, outputs, monitors, create, stream: flow.stream, tap: flow.tap, takes: flow.takes ?? [] };
}
