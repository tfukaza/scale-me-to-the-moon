import { link, place, setReplyBlock } from '../factory/topology';
import { Tutorial, tutorialBoard } from '../factory/tutorial';
import { startTutorialMeasurement } from '../factory/tutorial-profile';

export function starterPath() {
	return { app: false, db: false, ingress: false, query: false, replies: true };
}

/** Assemble a fresh private installation. The original tutorial owns the sample and pass condition. */
export function measurePath(path: ReturnType<typeof starterPath>) {
	const board = tutorialBoard();
	const app = path.app && place(board, 'app', 230, 140);
	const db = path.db && place(board, 'primary', 460, 220);
	if (app && path.ingress) {
		link(board, board.nodes[0], app);
		const cable = board.links[0]?.[2];
		if (cable && !path.replies) setReplyBlock(board, cable, true);
	}
	if (app && db && path.query) link(board, app, db);
	const guide = new Tutorial(true, true);
	const attempt = startTutorialMeasurement(board, guide, 7143);
	if (!attempt) return;
	attempt.run.finish();
	const { reading, audienceCheck } = guide.snapshot(attempt.factory);
	return { passed: !!reading, check: audienceCheck, trace: reading?.authorTrace };
}
