import { LiveAttempt } from '../live-attempt';
import { installedMission } from '../workshop-run';
import type { Installation } from '../equipment';
import { score } from '../runtime';

export function playLive(id: string, b: Installation, seed: number) {
	const a = new LiveAttempt(id, b, seed);
	a.run.advanceTo(1000);
	a.command({ type: 'build', x: 512, y: 416, id: a.spare });
	a.command({ type: 'wire', id: a.spare });
	a.command({ type: 'copy' });
	a.run.advanceTo(10000);
	a.command({ type: 'catch' });
	a.run.advanceTo(10500);
	a.command({ type: 'verify' });
	a.command({ type: 'switch' });
	a.run.finish();
	return score(installedMission(id, a.board), a.run);
}
