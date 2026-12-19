export interface ObservedRevision {
	readonly revision: number;
	readonly request: number;
}

export interface RevisionCheck {
	/** A minimum supplied by the caller from an earlier delivery. */
	readonly minimum?: number;
	readonly returned?: number;
}

export function meetsRevision({ minimum, returned }: RevisionCheck) {
	return minimum === undefined || (returned !== undefined && returned >= minimum);
}

type Observations = Record<string, ObservedRevision>;

function observationKey(reader: string, dataset?: string, scope?: string) {
	return JSON.stringify(scope === undefined ? [reader, dataset] : [reader, dataset, scope]);
}

export function lastSeen(memory: Observations, reader: string, dataset?: string, scope?: string): ObservedRevision | undefined {
	return memory[observationKey(reader, dataset, scope)];
}

/** Called only when a reply reaches the reader. An out-of-order reply
 * cannot replace a newer observation or cross into another dataset. */
export function observe(memory: Observations, reader: string, next: ObservedRevision, dataset?: string, scope?: string) {
	const key = observationKey(reader, dataset, scope);
	if (memory[key] && next.revision <= memory[key].revision) return false;
	memory[key] = next;
	return true;
}
