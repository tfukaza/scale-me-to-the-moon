import { menuChapters } from '../../campaign/chapters';
import { extras, kitShifts, register, type Shift } from './catalog';
import { seniorVideo } from './senior-video';
import { advancedFleet } from './advanced-fleet';
import { staffAI } from './staff-ai';

const upper = [...register(seniorVideo), ...register(advancedFleet), ...register(staffAI)];

// A new scenario in the original desk need not have a physical board yet.
// Include each ported chapter in desk order, with every one of its goals.
function chapters(rank: 'Senior' | 'Staff'): Shift[] {
	return menuChapters(rank)
		.filter((c) => upper.some(({ card }) => card.id === c.id))
		.flatMap((c, index) =>
			c.workloads.map((_, i) => {
				const match = upper.find(({ card }) => card.id === c.id && card.goal === i + 1);
				if (!match) throw new Error('Missing board ' + c.id + '/' + (i + 1));
				const { extra, ...entry } = match;
				const base: Shift = {
					...entry,
					rank,
					chapter: c.title,
					key: 'kits/' + c.id + '/' + (i + 1),
					total: c.workloads.length,
					level: index + 1,
				};
				if (extra) extras.set(base, { ...base, ...extra, key: base.key + '/extra', bonus: true });
				return base;
			}),
		);
}

export const workshopBoards = [...kitShifts, ...chapters('Senior'), ...chapters('Staff')];
