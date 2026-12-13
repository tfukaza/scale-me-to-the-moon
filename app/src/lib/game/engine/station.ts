import type { InstalledHop } from '../../factory/connections';
import type { ServiceSlot } from '../../factory/machine-service';
import type { Hop, ReplyEvent, WebEvent } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Floor, Kernel, Service } from './kernel';

/** Service a machine granted a request. `waitsAt` names the machine whose connection the request waited for. */
export type Granted = ServiceSlot & { readonly waitsAt?: string };
/** A request the machine turned away, and how long it would have waited there. */
export interface Rejection {
	readonly failure: string;
	readonly wait: number;
	/** The machine answers the request with this HTTP status at the door. Without one, the request is lost there. */
	readonly status?: number;
}
export type Admission = Granted | Rejection;

export type ReplyContext = Pick<ReplyEvent, 'fill' | 'miss'>;
/** What one machine sends another outside a request and its reply: a cache fill, an eviction, a flushed edit. */
export type Message = Extract<WebEvent, { cable: InstalledHop }>;

/**
 * What one kind of machine does. A station holds no state of its own: everything a machine remembers is kept
 * by the kernel under the machine's id, so one station serves every machine of its kind and survives any edit.
 */
export interface Station<K extends Kernel<Floor> = Kernel, C extends Service = Capacity> {
	/** A request arrives. Reserves the machine's service for it, or turns it away. */
	admit(trace: Trace, node: Machine, at: number, hop: Hop, k: K, capacity: C): Admission;
	/** The machine has finished its work on the request and acts on it: forwards it, answers it or fails it. */
	serve(trace: Trace, node: Machine, at: number, hop: Hop, k: K): void;
	/** A reply comes back over `link` to this machine. Returns true when the machine holds it for further work. */
	returned?(trace: Trace, node: Machine, at: number, reply: ReplyContext, link: InstalledHop, k: K): boolean;
	/** A message arrives over its cable. Returns true when the machine took it. */
	receive?(message: Message, node: Machine, at: number, k: K): boolean;
	/** A message this machine sent was not taken. Returns true when the machine keeps it to send again. */
	undelivered?(message: Message, node: Machine, at: number, k: K): boolean;
	/** Work the machine started for itself, such as a transcode on a worker slot, may have come due at `at`. */
	due?(node: Machine, at: number, k: K): void;
	/** The clock reaches a whole second, for machines with timed work such as a write-behind flush. */
	wake?(node: Machine, at: number, k: K): void;
	/** The machine is without power at `at`, and keeps nothing it held in memory. */
	powerLost?(node: Machine, at: number, k: K): void;
}
