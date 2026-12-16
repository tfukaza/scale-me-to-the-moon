import type { CrateStamp } from '../factory/lunar-transit';
import { aperture, box } from './cargo';

// The rail position is the centre of the rollers. The foot of the
// shared 24-pixel case is seven pixels nearer the player. Lower it
// behind the stationary rim rather than shrinking it to fit a slot.
export const queueCarton: CrateStamp = (c, kind, x, y, _phase, sink, job) => {
	const u = Math.round(x), v = Math.round(y);
	const drop = Math.round(sink * 2);
	if (drop >= 26) return;
	if (drop) aperture(c, u, v, 12);
	box(c, u, v + 7 + drop, job.stockKey, job.version);
	// A carrier tab projects above the rear lip. Keep service class
	// and retry eligibility separate from the seal and the revision.
	if (kind !== 'waiting') {
		const tab = v - 19 + drop;
		c.fillStyle = '#142735';
		c.fillRect(u - 4, tab, 8, 5);
		c.fillStyle = kind === 'urgent' ? '#ffb061' : '#d9adff';
		c.fillRect(u - 3, tab + 1, kind === 'delayed' ? 2 : 6, 3);
		if (kind === 'delayed') c.fillRect(u + 1, tab + 1, 2, 3);
	}
	if (drop) c.restore();
};
