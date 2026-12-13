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
/** What a part did this second with the requests that reached it, each named by its id. */
export interface Handled {
	/** The requests that reached the part this second, where they are not the ones it was handed: a part that starts requests of its own. */
	entered?: readonly number[];
	/** The requests that went on from the part this second, in the order they left. One held since an earlier second can be among them. */
	passed: readonly number[];
	/** The requests that ended at the part this second. A request neither passed nor failed is still held there. */
	failed: readonly number[];
	/** When each passed request left, in ms into the second, where the part knows it. */
	leftAt?: readonly number[];
}
/** The requests handed to a part this second, in arrival order. `spawn` names a request the part starts itself. */
export interface Requests {
	readonly ids: readonly number[];
	spawn(): number;
}
export interface Sample {
	ports: Record<string, number>;
	status?: Record<string, Status>;
	phase?: string;
	handled?: Handled;
}
export type Step = (input: Record<string, number>, second: number, requests: Requests) => Sample;
/**
 * Each installation gets its own step closure and state on creation. A part that requests pass through names its
 * `stream`: the input that counts the requests reaching it and the output that counts those going on. It then
 * reports each request by id in `handled`, and the two counts are the lengths of those lists.
 */
export function component<const I extends string, const O extends string, const M extends string>(
	inputs: readonly I[],
	outputs: readonly O[],
	monitors: Record<M, Monitor>,
	create: (
		seed: number,
	) => (
		input: Record<I, number>,
		second: number,
		requests: Requests,
	) => { ports: Record<O, number>; status?: Record<M, Status>; phase?: string; handled?: Handled },
	stream?: readonly [requests: I, passed: O],
) {
	return { inputs, outputs, monitors, create, stream };
}
