export interface ClickJourney {
	id: number;
	wave: number;
	arrival: number;
	deadline: number;
	redirected: boolean;
	completed: number | null;
	steps: { time: number; text: string }[];
}
export const newJourneyState = () => ({
	samples: [] as ClickJourney[],
	pinned: 0,
	pinNext: false,
	origins: {} as Record<number, number>,
});
export type JourneyState = ReturnType<typeof newJourneyState>;
export function recordArrival(
	state: JourneyState,
	id: number,
	time: number,
	wave: number,
	deadline: number,
	sample: boolean,
) {
	if (!sample && !state.pinNext) return;
	const trace: ClickJourney = {
		id,
		wave,
		arrival: time,
		deadline,
		redirected: false,
		completed: null,
		steps: [],
	};
	state.samples.unshift(trace);
	if (state.pinNext) {
		state.pinned = id;
		state.pinNext = false;
	}
	state.samples = state.samples.filter((t, i) => i < 10 || t.id === state.pinned);
	return trace;
}
export function step(trace: ClickJourney | undefined, time: number, text: string) {
	if (!trace || trace.steps.at(-1)?.text === text) return;
	if (trace.steps.length >= 12) trace.steps.splice(2, 1);
	trace.steps.push({ time, text });
}
