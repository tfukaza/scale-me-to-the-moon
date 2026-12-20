import { bindBoard, type Shift } from './catalog';
import { controlKinds, type Line, type OrderCard } from './types';

/** One customer, one editable installation. A goal is a new measurement
 * window on it. The source names a board profile, never a grading rule. */
export interface Scenario {
	readonly id: string;
	readonly rank: 'New Grad' | 'Junior' | 'Senior' | 'Staff';
	readonly title: string;
	readonly premise: string;
	readonly goals: readonly ScenarioGoal[];
	/** A guided stage that teaches the controls; menus mark it with the graduation cap. */
	readonly tutorial?: boolean;
}

export interface ScenarioGoal {
	readonly source: string;
	readonly board?: Pick<Shift, 'card' | 'measure' | 'measureBuild'>;
	readonly title: string;
	readonly brief: string;
	readonly followup?: string;
}

/** Register new demand through the same application adapter as the board
 * library. Only compilation assigns the rank, goal position and progress key. */
export function scenarioBoard<T extends OrderCard>(run: Line<T>['run'], card: T) {
	return bindBoard(card, run);
}

export function profileGoal<T extends OrderCard>(run: Line<T>['run'], card: T, followup?: string): ScenarioGoal {
	return {
		source: card.id + '/' + card.goal,
		title: card.title,
		brief: card.brief,
		followup,
		board: scenarioBoard(run, card),
	};
}

/** Project the story onto a physical board without changing the application
 * it measures. All cards in an installation use the same pin identities. */
export function compileScenarios(scenarios: readonly Scenario[], boards: readonly Shift[]): Shift[] {
	const library = new Map(boards.map((s) => [s.key, s]));
	const levels = new Map<string, number>();
	const ids = new Set<string>();
	const keys = new Set<string>();
	return scenarios.flatMap(({ rank, id, title, premise, goals, tutorial }) => {
		if (ids.has(id) || !goals.length) throw new Error('Invalid scenario ' + id);
		ids.add(id);
		const level = (levels.get(rank) ?? 0) + 1;
		levels.set(rank, level);
		let first: OrderCard | undefined;
		return goals.map(({ source, board, title: name, brief, followup }, i): Shift => {
			const key = 'kits/' + source;
			const profile = board ?? library.get(key);
			if (!profile || keys.has(key)) throw new Error('Missing or duplicate goal ' + key);
			keys.add(key);
			const { card, measure } = profile;
			const measureBuild = 'measureBuild' in profile ? profile.measureBuild : undefined;
			const initial = first ??= card;
			if (card.pads.length !== initial.pads.length || card.sockets.length !== initial.sockets.length ||
				card.sockets.some((socket, index) => socket !== initial.sockets[index])) {
				throw new Error('Incompatible installation in ' + id + ' at ' + source);
			}
			for (const socket of card.sockets)
				if (controlKinds.filter((kind) => socket[kind] !== undefined).length > 1)
					throw new Error('Socket ' + socket.title + ' in ' + source + ' sets two control kinds');
			return {
				key, rank, level, chapter: title, total: goals.length, premise, followup, tutorial, measure, measureBuild,
				card: { ...card, id, goal: i + 1, title: name, brief },
			};
		});
	});
}

/** The main action resumes the first open requirement in this installation.
 * A search result and the numbered shortcuts always address a specific goal. */
export function destination(goals: readonly Shift[], completed: readonly string[]) {
	return goals.find((goal) => !completed.includes(goal.key)) ?? goals[0];
}

/** Use a direct goal's own checkpoint first. An unvisited follow-up can
 * inherit the most recent earlier build, including after reload or a jump. */
export function checkpoint(
	target: Shift,
	course: readonly Shift[],
	builds: ReadonlyMap<string, readonly number[]>,
) {
	if (builds.has(target.key)) return target;
	if (!target.premise) return;
	for (let i = course.indexOf(target) - 1; i >= 0; i--) {
		const earlier = course[i];
		if (earlier.card.id !== target.card.id) break;
		if (builds.has(earlier.key)) return earlier;
	}
}
