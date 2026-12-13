/**
 * Lets a model that works in whole simulated seconds be advanced in smaller slices. The model opens a second
 * (schedules its arrivals, rebuilds its routes), its event world runs part-way, and the second closes (statistics,
 * meters) only when the clock reaches its end. Event order is the same as advancing a whole second at once, so
 * slicing changes no outcome; it only lets the floor show the second as it happens.
 */
export interface SecondModel {
	/** The model's clock in simulated ms. */
	now(): number;
	open(second: number): void;
	/** Runs every event before `until` and stops the clock there. */
	advanceBefore(until: number): void;
	close(second: number): void;
}

export class SecondSlices {
	private current: number | null = null;
	constructor(private readonly model: SecondModel) {}

	/** True between seconds, the only moments the model can be saved. */
	get settled() { return this.current === null; }

	/** Advances to `until` ms and returns how many seconds closed on the way. */
	advanceTo(until: number) {
		let closed = 0;
		while (this.model.now() < until) {
			if (this.current === null) {
				this.current = Math.floor(this.model.now() / 1000);
				this.model.open(this.current);
			}
			const second = this.current;
			const boundary = (second + 1) * 1000;
			const stop = Math.min(until, boundary);
			this.model.advanceBefore(stop);
			if (stop === boundary) {
				this.current = null;
				this.model.close(second);
				closed++;
			}
		}
		return closed;
	}

	/** Finishes the second the clock stands in, if any. */
	settle() {
		return this.current === null ? 0 : this.advanceTo((this.current + 1) * 1000);
	}

	/** Forgets an open second, e.g. after restoring a saved boundary. */
	reset() { this.current = null; }
}
