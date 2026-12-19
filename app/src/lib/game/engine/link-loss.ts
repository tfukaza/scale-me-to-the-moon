/** Probability of losing a transmitted message on a directed logical link. */
export interface LinkLoss {
	readonly from: string;
	readonly to: string;
	readonly probability: number;
}

export class LinkLosses {
	private readonly draws = new Map<string, { probability: number; draw: () => number }>();

	constructor(profile: readonly LinkLoss[], stream: (name: string) => () => number) {
		for (const { from, to, probability } of profile) {
			if (!Number.isFinite(probability) || probability < 0 || probability > 1)
				throw new RangeError('Link loss probability must be between zero and one.');
			const key = from + '>' + to;
			if (probability > 0) this.draws.set(key, { probability, draw: stream('link-loss:' + key) });
			else this.draws.delete(key);
		}
	}

	drops(from: string, to: string) {
		if (!this.draws.size) return false;
		const link = this.draws.get(from + '>' + to);
		return link !== undefined && link.draw() < link.probability;
	}
}
