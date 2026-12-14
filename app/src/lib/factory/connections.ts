import { RegionalNetwork, regionOf, connects } from '../game/infrastructure/regions';
import { backbonePaths } from './components/backbone-paths';
import { compatible, cableMismatch, type Board, type Machine } from './topology';
import type { WorldIncident } from './world-events';

/** One view of the installed graph for this simulation instant. */
export type RouteInspection = ReturnType<Connections['inspect']>;
export interface InstalledHop {
	from: string;
	to: string;
	installation?: string;
}

export function forwardingTarget(candidates: readonly Machine[], cursor: number): Machine | undefined {
	if (candidates.length) return candidates[cursor % candidates.length];
}

export class Connections {
	readonly network?: RegionalNetwork;
	private machines: Map<string, Machine>;
	private cables = new Map<string, string | undefined>();
	private blockedReplies = new Set<string>();
	private adjacency = new Map<string, Machine[]>();
	private failures = new Map<string, { next: Machine; reason: string; rejected: boolean }>();
	private invalid = new Map<string, string[]>();
	private forwarding = new Map<string, Machine[]>();
	constructor(
		board: Board,
		incident: WorldIncident | null = null,
		offline = (id: string) => incident?.kind === 'app-outage' && incident.target === id,
		/** Machines every route leaves out, such as a site without power once health checks have noticed. */
		gone: (id: string) => boolean = () => false,
	) {
		const nodes = new Map(board.nodes.map((n) => [n.id, n]));
		this.machines = nodes;
		if (board.infrastructure) this.network = new RegionalNetwork(board.infrastructure);
		const reaches = (start: string, target: string) => {
			const seen = new Set<string>(), visit = [start];
			while (visit.length) {
				const id = visit.pop()!;
				if (id === target) return true;
				if (seen.has(id)) continue;
				seen.add(id);
				for (const [from,to] of board.links) if (from === id) visit.push(to);
			}
			return false;
		};
		for (const [from, to, id, replyPolicy] of board.links) {
			if (id && id === incident?.wireId) continue;
			if (incident?.kind === 'device-down' && (from === incident.target || to === incident.target)) continue;
			if (gone(from) || gone(to)) continue;
			const dest = nodes.get(to);
			const source = nodes.get(from);
			if (!source || !dest) continue;
			if (regionOf(source) !== regionOf(dest) &&
				!this.network?.plan.links.some(l => connects(l, regionOf(source), regionOf(dest)))) {
				const reason = 'Install a private inter-region link.';
				this.invalid.set(from, [reason]);
				this.failures.set(from, { next: dest, reason, rejected: true });
				continue;
			}
			this.cables.set(from + '>' + to, id);
			if (replyPolicy === 'block') this.blockedReplies.add(from + '>' + to);
			if (!compatible(source.kind, dest.kind)) {
				const messages = this.invalid.get(from) ?? [];
				const reason = cableMismatch(source, dest) + (reaches(to, from) ? ' This cable closes a routing loop.' : '');
				messages.push(reason);
				this.invalid.set(from, messages);
				this.failures.set(from, {
					next: dest,
					reason: cableMismatch(source, dest),
					rejected: true,
				});
				continue;
			}
			if (incident?.kind === 'backbone-isolation') {
				const source = nodes.get(from);
				if (source?.kind === 'client') {
					const paths = backbonePaths(
						true,
						!!source.externalAuthority,
						dest.kind === 'router' && !!dest.independentTransit,
					);
					if (!paths.dns || !paths.secondary) {
						this.cables.delete(from + '>' + to);
						continue;
					}
				}
			}
			const list = this.adjacency.get(from) ?? [];
			list.push(dest);
			this.adjacency.set(from, list);
		}
		// Compatibility rules guarantee that these layers form a directed acyclic graph.
		for (const [id, messages] of this.invalid) {
			const failure = this.failures.get(id)!;
			failure.reason = messages.sort().join(' ');
		}
		// A CDN forwards like a balancer, and the routers and fibers in front of it need its targets first.
		for (const kind of ['balance', 'edge', 'router', 'client']) {
			for (const node of board.nodes.filter((n) => n.kind === kind)) {
				for (const dest of this.from(node.id)) {
					if (!this.next(dest.id).length && (dest.kind === 'balance' || dest.kind === 'router' || dest.kind === 'edge'))
						this.failures.set(node.id, {next: dest, rejected: false, reason: 'No eligible web target at ' + dest.label + '.'});
					const cause = this.failures.get(dest.id);
					if (cause && dest.kind !== 'app' && !this.next(dest.id).length)
						this.failures.set(node.id, { next: dest, reason: cause.reason, rejected: false });
				}
				this.forwarding.set(
					node.id,
					this.from(node.id).filter((n) =>
						n.kind === 'app'
							? node.kind !== 'balance' || node.healthChecks === false || !offline(n.id)
							: this.next(n.id).length > 0,
					),
				);
			}
		}
	}
	inspect(node: Machine, version?: number) {
		const replica = node.kind === 'replica';
		const primaries = (replica ? [...this.machines.values()] : this.from(node.id)).filter(n => n.kind === 'primary');
		const count = this.next(node.id).length;
		return {kind: node.kind, primaries, version, writer: node.writerId ?? primaries[0]?.id,
			source: node.sourceId ?? primaries[0]?.id, paused: !!node.replicationPaused,
			web: node.kind === 'balance' ? count + (count === 1 ? ' eligible web target.' : ' eligible web targets.') : '',
			issues: this.diagnostics(node.id)};
	}
	machine(id: string) { return this.machines.get(id); }
	wire(a: string,b: string) { return this.cables.get(a + '>' + b); }
	repliesBlocked(from: string, to: string) { return this.blockedReplies.has(from + '>' + to); }
	hop(from: string, to: string): InstalledHop {
		return { from, to, installation: this.wire(from, to) };
	}
	installed(link: InstalledHop) {
		const key = link.from + '>' + link.to;
		return this.cables.has(key) && this.cables.get(key) === link.installation;
	}
	canReply(link: InstalledHop) {
		return this.installed(link) && !this.repliesBlocked(link.from, link.to);
	}
	forward(nodeId: string, cursor: number) {
		const candidate = forwardingTarget(this.next(nodeId), cursor);
		if (candidate) return candidate;
		const failure = this.failure(nodeId);
		return failure && !failure.rejected ? failure.next : undefined;
	}
	diagnostics(id: string) { return this.invalid.get(id) ?? []; }
	failure(id: string) {
		return this.failures.get(id);
	}
	from(id: string) {
		return this.adjacency.get(id) ?? [];
	}
	next(id: string) {
		return this.forwarding.get(id) ?? [];
	}
	/** Concrete public routes for services that submit work to a particular backend. */
	servicePaths(client: Machine, backend: 'counter' | 'primary') {
		const paths: Machine[][] = [];
		const path = [client];
		const visit = (node: Machine) => {
			if (node.kind === 'app') {
				const dest = this.from(node.id).find(n => n.kind === backend &&
					(backend !== 'primary' || !node.writerId || n.id === node.writerId));
				if (dest) paths.push([...path, dest]);
				return;
			}
			for (const next of this.next(node.id)) {
				path.push(next);
				visit(next);
				path.pop();
			}
		};
		visit(client);
		return paths;
	}
	reachableApps(source: string) {
		const found = new Set<Machine>();
		const visited = new Set<string>();
		const visit = (id: string) => {
			if (visited.has(id)) return;
			visited.add(id);
			for (const n of this.next(id))
				if (n.kind === 'app') found.add(n);
				else visit(n.id);
		};
		visit(source);
		return [...found];
	}
}
