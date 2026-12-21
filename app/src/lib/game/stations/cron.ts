import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';
import { targets } from './routing';
import { internalTrace } from './trigger';

/**
 * A cron. Every `every` seconds it sends one request of its own to each machine it is cabled to: a server platform
 * gets the endpoint it is set to, a database the statement. The request is about row `runs`, counted up each time,
 * and its reply comes back to the cron. Nobody is waiting on it, so no promise counts it.
 */
export class CronStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, _node: Machine, at: number, _hop: Hop, k: Kernel) {
		k.path.reject(t, at, 'A cron takes no requests: it sends its own.');
	}

	wake(cron: Machine, at: number, k: Kernel) {
		const rule = cron.cron;
		if (!rule || Math.round(at / 1000) % rule.every !== 0 || !k.online(cron.id, at)) return;
		const memory = k.memory(cron.id), run = memory.runs = (memory.runs ?? 0) + 1;
		for (const target of targets(k, cron)) {
			const statement = target.kind === 'primary' ? rule.statement : undefined;
			if (target.kind === 'primary' ? !statement : rule.endpoint === undefined) continue;
			const t = internalTrace(k, cron, at, {
				kind: statement && statement.verb !== 'select' ? 'edit' : 'read', key: run, op: 'page',
				...(statement ? { statement } : { endpoint: rule.endpoint }),
			});
			k.path.hop(t, cron, target, at, { via: cron.id, reason: statement ? 'Scheduled statement' : 'Scheduled ' + rule.endpoint });
		}
	}
}
