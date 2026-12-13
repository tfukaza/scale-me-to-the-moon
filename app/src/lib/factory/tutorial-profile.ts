import { defaultSimulationSeed, startSimulation, type SimulationProfile } from '../campaign/simulation-profile';
import { Factory, type FactoryWorkload } from './engine';
import { byInterval } from '../game/model-run';
import { newService } from './service';
import { copyBoard, offers, type Board } from './topology';
import type { Tutorial } from './tutorial';

interface TutorialInputs {
	readonly factory: Factory;
	readonly lesson: Tutorial;
}

interface TutorialProfile extends SimulationProfile<TutorialInputs> {
	readonly id: string;
	readonly defaultSeed: number;
	readonly offer: typeof offers[number];
	readonly traffic: FactoryWorkload;
	readonly warmupSeconds: number;
	readonly sampleSeconds: number;
	readonly deadlineMs: number;
	readonly targets: { readonly timelyReads: number; readonly freshAuthorReads: number };
}

export const tutorialProfile: TutorialProfile = {
	id: 'intro',
	defaultSeed: defaultSimulationSeed,
	offer: offers[0],
	traffic: { readsPerSecond: () => 26, hot: 0.9, authorEvery: 4 },
	warmupSeconds: 3,
	sampleSeconds: 5,
	deadlineMs: 200,
	targets: { timelyReads: 95, freshAuthorReads: 1 },

	prepare({ factory, lesson }: TutorialInputs) {
		return {
			interval: 1000,
			duration: (tutorialProfile.warmupSeconds + tutorialProfile.sampleSeconds) * 1000,
			model: {
				// The lesson plays the factory a second at a time.
				advanceTo: byInterval(1000, () => lesson.tick(factory)),
				metrics() {
					const check = lesson.snapshot(factory).audienceCheck;
					const metrics: Record<string, number> = {};
					if (check) {
						if (check.onTimePercent !== null) metrics['On-time reads'] = check.onTimePercent;
						metrics['Fresh author reread'] = check.freshAuthorReplies;
					}
					return metrics;
				},
			},
		};
	},
};

export function tutorialFactory(board: Board, seed = tutorialProfile.defaultSeed, service = newService('online')) {
	return new Factory(board, tutorialProfile.offer, seed, service, tutorialProfile.traffic);
}

export function startTutorialMeasurement(board: Board, lesson: Tutorial, seed?: number) {
	const factory = tutorialFactory(copyBoard(board), seed);
	if (!lesson.startAudienceCheck(factory)) return;
	return { factory, run: startSimulation(tutorialProfile, { factory, lesson }, seed) };
}
