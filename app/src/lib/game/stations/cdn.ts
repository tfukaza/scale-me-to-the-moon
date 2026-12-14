import type { InstalledHop } from '../../factory/connections';
import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Floor, Kernel, Service } from '../engine/kernel';
import type { ReplyContext, Station } from '../engine/station';
import { serveInTurn } from './processor';

/** What a floor that delivers files supplies: which file a request asks for and what each place holds of it. */
export interface AssetFloor extends Floor {
	/** The URL the request asks for. A versioned URL names one version of the file and never changes meaning. */
	url(trace: Trace): string;
	/**
	 * The copies kept by the CDN location nearest the request's sender, keyed by URL. A CDN that only passes
	 * requests through keeps none.
	 */
	copies(trace: Trace, cdn: Machine): Map<string, number> | undefined;
	/** The version the origin serves at the request's URL now. */
	current(trace: Trace): number | undefined;
	/** The reply was produced here: from a copy at the edge, or by the origin. */
	served?(trace: Trace, node: Machine, from: 'edge' | 'origin'): void;
}
type K = Kernel<AssetFloor>;
const isOrigin = (node: Machine) => node.kind === 'app';

abstract class InTurn implements Station<K, Service> {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: K, capacity: Service) {
		return serveInTurn(trace, node, at, capacity);
	}
	abstract serve(trace: Trace, node: Machine, at: number, hop: Hop, k: K): void;
	protected unreachable(trace: Trace, node: Machine, at: number, k: K, reason: string) {
		trace.status = 503;
		trace.failure = node.label + reason;
		k.path.reply(trace, at);
	}
}

/** Where viewers' requests enter: they go to the CDN when one is wired to an origin, otherwise straight to the origin. */
export class ViewerEntry extends InTurn {
	serve(trace: Trace, node: Machine, at: number, _hop: Hop, k: K) {
		const graph = k.route(at), wired = graph.from(node.id);
		const next = wired.find(dest => !isOrigin(dest) && graph.from(dest.id).some(isOrigin)) ?? wired.find(isOrigin);
		if (!next) return this.unreachable(trace, node, at, k, ' has no route to the site.');
		k.path.hop(trace, node, next, at, { role: 'web', reason: 'Request file' });
	}
}

/**
 * A content delivery network: it answers from the copy its nearest location keeps and fetches from the origin
 * when that location has none, keeping what comes back.
 */
export class CdnStation extends InTurn {
	serve(trace: Trace, node: Machine, at: number, _hop: Hop, k: K) {
		const copy = k.copies(trace, node)?.get(k.url(trace));
		if (copy !== undefined) {
			trace.version = copy;
			k.served?.(trace, node, 'edge');
			return k.path.reply(trace, at);
		}
		const origin = k.route(at).from(node.id).find(isOrigin);
		if (!origin) return this.unreachable(trace, node, at, k, ' has no origin to fetch from.');
		k.path.hop(trace, node, origin, at, { role: 'web', reason: 'Fetch from origin' });
	}

	returned(trace: Trace, node: Machine, _at: number, _reply: ReplyContext, _link: InstalledHop, k: K) {
		if (!trace.failure) k.copies(trace, node)?.set(k.url(trace), trace.version);
		return false;
	}
}

/** The site itself, serving the current version of each file. */
export class OriginStation extends InTurn {
	serve(trace: Trace, node: Machine, at: number, _hop: Hop, k: K) {
		const version = k.current(trace);
		if (version === undefined) {
			trace.status = 404;
			trace.failure = 'File unavailable at the origin';
			return k.path.reply(trace, at);
		}
		trace.version = version;
		k.served?.(trace, node, 'origin');
		k.path.reply(trace, at);
	}
}

const viewers = new ViewerEntry(), cdn = new CdnStation(), origin = new OriginStation();
/** The station for each machine of a file-delivery floor, given which machines are CDNs. */
export function assetStations(isCdn: (node: Machine) => boolean) {
	return (node: Machine): Station<K, Service> => isCdn(node) ? cdn : isOrigin(node) ? origin : viewers;
}
