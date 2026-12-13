import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';

/** Megabytes object storage moves in the time it takes to answer one small request. */
export const objectMBPerUnit = 2;

/** How many small requests' worth of work a file of `sizeMB` takes to store or serve. */
export function objectWork(sizeMB = 0) {
	return Math.max(1, sizeMB / objectMBPerUnit);
}

/**
 * Object storage such as S3. It keeps files by key and answers each request once it has moved the file's bytes,
 * so a large upload or video segment holds it longer than a small one. It is the end of the line: it never
 * forwards a request.
 */
export class ObjectStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity, objectWork(trace.sizeMB));
	}

	serve(t: Trace, _node: Machine, at: number, _hop: Hop, k: Kernel) {
		k.path.reply(t, at);
	}
}
