import type { InstalledHop } from '../service/connections';
import type { ServiceSlot } from '../service/machine-service';
import type { Hop, ReplyEvent, WebEvent } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Outcome, Trace } from '../service/workload';
import type { Capacity, Floor, Kernel, Service } from './kernel';
import type { StoreWork, TrafficStay } from '../traffic';

/** Service a machine granted a request. `waitsAt` names the machine whose connection the request waited for. */
export type Granted = ServiceSlot & {
	readonly waitsAt?: TrafficStay['waitsAt'];
	readonly store?: StoreWork;
	/** The answer is prepared before the reservation ends, then held until dispatch. */
	readonly readyAt?: number;
};
/** A request the machine turned away, and how long it would have waited there. */
export interface Rejection {
	readonly failure: string;
	readonly wait: number;
	/** The kind of failure the caller is told of. Unset, the machine was too busy to take it. */
	readonly outcome?: Outcome;
}
/** The machine keeps the request and moves it on by its own clock, with `due` events: a server platform's modules. */
export interface Held {
	readonly held: true;
}
export type Admission = Granted | Rejection | Held;

export type ReplyContext = Pick<ReplyEvent, 'miss'> & { local?: boolean };
/** What one machine sends another outside a request and its reply: a changed row, an event. */
export type Message = Extract<WebEvent, { cable: InstalledHop }>;

/**
 * What one kind of machine does. A station holds no state of its own: everything a machine remembers is kept
 * by the kernel under the machine's id, so one station serves every machine of its kind and survives any edit.
 */
export interface Station<K extends Kernel<Floor> = Kernel, C extends Service = Capacity> {
	/** A destination can require a caller to acquire a connection before sending. */
	connect?(trace: Trace, caller: Machine, node: Machine, at: number, hop: Omit<Hop, 'node'>, k: K): boolean;
	/** A request arrives. Reserves the machine's service for it, or turns it away. */
	admit(trace: Trace, node: Machine, at: number, hop: Hop, k: K, capacity: C): Admission;
	/** The machine has finished its work on the request and acts on it: forwards it, answers it or fails it. */
	serve(trace: Trace, node: Machine, at: number, hop: Hop, k: K): void;
	/** A reply comes back over `link` to this machine. Returns true when the machine holds it for further work. */
	returned?(trace: Trace, node: Machine, at: number, reply: ReplyContext, link: InstalledHop, k: K): boolean;
	/** A message arrives over its cable. Returns true when the machine took it. */
	receive?(message: Message, node: Machine, at: number, k: K): boolean;
	/** Work the machine started for itself, such as a transcode on a worker slot, may have come due at `at`. */
	due?(node: Machine, at: number, k: K): void;
	/** The clock reaches a whole second, for machines with timed work such as a health check. */
	wake?(node: Machine, at: number, k: K): void;
	/** The machine is without power at `at`, or was taken off the floor, and keeps nothing it held in memory. */
	powerLost?(node: Machine, at: number, k: K): void;
	/** The floor was edited at `at`. A machine changed in place drops what it can no longer hold. */
	edited?(node: Machine, at: number, k: K): void;
	/** A request this machine was keeping a place for ended somewhere else. */
	abandoned?(trace: Trace, node: Machine, at: number, k: K): void;
	/** How busy the machine is right now, from 0 to 1, and how many requests wait for it, when its processor does not say. */
	load?(node: Machine, at: number, k: K): { readonly busy: number; readonly waiting: number } | undefined;
}
