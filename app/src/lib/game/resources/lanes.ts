import { messageHopMs, type Packet, type Traffic } from '../traffic';

interface Job { remaining: number; finish: () => void; start?: () => void }
/** One line of work measured in units. The head of the line is served first and may take several rounds. */
class WorkLine {
	private jobs: Job[] = [];
	private head = 0;
	get length() { return this.jobs.length - this.head; }
	add(remaining: number, finish: () => void, start?: () => void) { this.jobs.push({ remaining, finish, start }); }
	serve(budget: number) {
		while (this.length && budget > 0) {
			const job = this.jobs[this.head];
			const work = Math.min(job.remaining, budget);
			if (job.start && work > 0) {
				job.start();
				job.start = undefined;
			}
			job.remaining -= work;
			budget -= work;
			if (!job.remaining) { this.head++; job.finish(); }
		}
		if (this.head && this.head * 2 >= this.jobs.length) {
			this.jobs.splice(0, this.head);
			this.head = 0;
		}
		return budget;
	}
}

/**
 * Lanes that each do a fixed budget of work units per round, such as the partitions of a store's disk. Work
 * joins the end of its lane; a lane serves its quick line before its regular one, so a short lookup is not
 * stuck behind a long scan on the same partition. The owner calls `step` once per round of its clock.
 */
export class WorkLanes {
	private readonly lanes: { quick: WorkLine; regular: WorkLine }[];
	/**
	 * @param nodes the floor id of each lane
	 * @param hub the machine work crosses from to reach a lane, when `traffic` records the crossings
	 * @param now the owner's clock in simulated ms
	 */
	constructor(private readonly nodes: readonly string[], private readonly hub = '', private readonly traffic?: Traffic,
		private readonly now: () => number = () => 0) {
		this.lanes = nodes.map(() => ({ quick: new WorkLine(), regular: new WorkLine() }));
	}
	/** How many pieces of work wait in lane `lane`, counting the one being served. */
	depth(lane: number) { return this.lanes[lane].regular.length + this.lanes[lane].quick.length; }
	/** The optional start observer sees the first unit served, even if
	 * this job has not finished when the workload closes. */
	enqueue(lane: number, work: number, quick: boolean, finish: () => void, packet?: Packet, start?: () => void) {
		const line = quick ? this.lanes[lane].quick : this.lanes[lane].regular;
		const traffic = this.traffic;
		if (!traffic || !packet) {
			line.add(work, finish, start);
			return;
		}
		const node = this.nodes[lane], cable = this.hub + '>' + node, at = this.now();
		traffic.count(cable);
		traffic.leg(packet, this.hub, node, at, at + messageHopMs);
		const stay = traffic.stay(packet, node, at + messageHopMs, Infinity, Infinity);
		line.add(work, () => {
			const done = this.now();
			traffic.settle(stay, stay.arrive, done);
			traffic.countReply(cable);
			traffic.leg(packet, this.hub, node, done, done + messageHopMs, true);
			finish();
		}, start);
	}
	/** One round: every lane spends `budget` units, on its quick line first. */
	step(budget: number) {
		for (const lane of this.lanes) lane.regular.serve(lane.quick.serve(budget));
	}
}
