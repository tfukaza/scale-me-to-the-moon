import { Migration } from '../game/resources/migration';

export const strategies = { Modulo: 'modulo', 'Hash ring': 'ring', 'Virtual nodes': 'virtual' } as const;
export function routing(choice: string) {
	return strategies[choice as keyof typeof strategies] ?? 'ring';
}
export const limits = { spread: 80, moved: 240, onTime: 95 };
export const migrationTraffic = {
	duration: 30000, interval: 100, deadline: 200, reads: [6, 19],
	copyRates: [3, 12], replayRate: 4, editEvery: 10, probeEvery: 5,
} as const;

export class LinkMigration extends Migration {
	get strategyLabel() {
		return Object.keys(strategies).find(label => routing(label) === this.input.strategy) ?? '';
	}
	private get failure() {
		if (this.loss) return 'At ' + this.cutAt / 1000 + ' s, ' + this.loss + ' links were missing or stale at cutover.';
		if (this.switched && !this.checked) return 'The team switched traffic without verifying the new owners.';
		return '';
	}
	get phase() {
		if (this.switched) return 'Serving new map';
		if (!this.wired) return this.spare ? 'Connect PostgreSQL' : 'Add PostgreSQL';
		if (!this.rate) return 'Ready to copy';
		if (this.copied < this.layout.moves.length) return 'Copying';
		if (!this.following || this.delta.size || this.replaying) return 'Catch up writes';
		return this.checked ? 'Verified' : 'Verify records';
	}
	stats() {
		return {
			'On time (%)': this.sent ? (100 * this.timely) / this.sent : 0,
			'Wrong redirects': this.wrong,
			'Lost updates': this.loss,
			'Verified before rush': Number(this.checked && this.cutAt <= this.input.surge),
			'Records moved': this.copied,
			'Spread (records)': this.layout.spread,
		};
	}
	status() {
		return {
			following: this.following,
			time: this.now,
			phase: this.phase,
			copied: this.copied,
			total: this.layout.moves.length,
			pending: this.delta.size + this.replaying,
			checked: this.checked,
			switched: this.switched,
			reason:
				this.failure ||
				(this.cutAt > this.input.surge
					? 'Complete a verified cutover before the rush.'
					: this.layout.spread > limits.spread
						? 'One server owns too many links. Compare the ranges on the map.'
						: this.layout.moves.length > limits.moved
							? 'Changing the divisor reassigned too many links.'
							: this.timely < this.sent * limits.onTime / 100
								? 'Queues grew too long. Allow more time for the copy.'
								: undefined),
			metrics: this.stats(),
		};
	}
}
