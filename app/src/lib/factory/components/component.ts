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
export interface Sample {
	ports: Record<string, number>;
	status?: Record<string, Status>;
	phase?: string;
}
export type Step = (input: Record<string, number>, second: number) => Sample;
/** Each installation gets its own step closure and state on creation. */
export function component<const I extends string, const O extends string, const M extends string>(
	inputs: readonly I[],
	outputs: readonly O[],
	monitors: Record<M, Monitor>,
	create: (
		seed: number,
	) => (
		input: Record<I, number>,
		second: number,
	) => { ports: Record<O, number>; status?: Record<M, Status>; phase?: string },
) {
	return { inputs, outputs, monitors, create };
}
