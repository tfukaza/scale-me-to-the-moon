import { Clickstream, type Pipeline } from './clickstream';
import { Factory } from './engine';
import { copyBoard, type Board, type Offer } from './topology';

export interface ForecastResult {
	seed: number;
	asset: string;
	start: number;
	end: number;
	performance: number;
	passed: boolean;
}
function seeds(first: number) {
	return Array.from({ length: 8 }, (_, i) => (first + 65537 * i) % 1000000);
}
export function testFactory(board: Board, offer: Offer, first: number): ForecastResult[] {
	if (!offer.hazard) return [];
	return seeds(first).map((seed) => {
		const sim = new Factory(copyBoard(board), offer, true, seed);
		while (sim.active) sim.tick();
		const result = sim.result(),
			event = sim.incident!;
		return {
			seed,
			asset: event.label,
			start: event.start,
			end: event.end,
			performance: result.incidentScore,
			passed: result.passed,
		};
	});
}
export function testPipeline(config: Pipeline, first: number): ForecastResult[] {
	return seeds(first).map((seed) => {
		const sim = new Clickstream({ ...config }, seed);
		while (!sim.done) sim.tick();
		const result = sim.result(),
			event = sim.incident;
		return {
			seed,
			asset: event.label,
			start: event.start,
			end: event.end,
			performance: result.report,
			passed: result.passed,
		};
	});
}
