import { compatible, cableMismatch, type Board, type Machine } from './topology';

export interface InstalledHop {
	from: string;
	to: string;
	installation?: string;
}

function forwardingTarget(candidates: readonly Machine[], cursor: number): Machine | undefined {
	if (candidates.length) return candidates[cursor % candidates.length];
}

export class Connections {
	private machines: Map<string, Machine>;
	private cables = new Map<string, string | undefined>();
	private blockedReplies = new Set<string>();
	private adjacency = new Map<string, Machine[]>();
	private failures = new Map<string, { next: Machine; reason: string; rejected: boolean }>();
	private invalid = new Map<string, string[]>();
	private forwarding = new Map<string, Machine[]>();
	/** Triggers each machine reports to over event cables, kept apart from the machines it sends requests to. */
	private listening = new Map<string, Machine[]>();
	constructor(
		board: Board,
		/** Machines every route leaves out, such as a site without power once health checks have noticed. */
		gone: (id: string) => boolean = () => false,
	) {
		const nodes = new Map(board.nodes.map((n) => [n.id, n]));
		this.machines = nodes;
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
			if (gone(from) || gone(to)) continue;
			const dest = nodes.get(to);
			const source = nodes.get(from);
			if (!source || !dest) continue;
			this.cables.set(from + '>' + to, id);
			if (replyPolicy === 'block') this.blockedReplies.add(from + '>' + to);
			if (dest.kind === 'trigger' && !compatible(source.kind, dest.kind)) {
				const list = this.listening.get(from) ?? [];
				list.push(dest);
				this.listening.set(from, list);
				continue;
			}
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
					this.from(node.id).filter((n) => n.kind === 'app' || this.next(n.id).length > 0),
				);
			}
		}
	}
	machine(id: string) { return this.machines.get(id); }
	/** Every installed machine. */
	get nodes() { return this.machines.values(); }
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
	/** The triggers machine `id` reports its events to. */
	listeners(id: string) {
		return this.listening.get(id) ?? [];
	}
	next(id: string) {
		return this.forwarding.get(id) ?? [];
	}
}
