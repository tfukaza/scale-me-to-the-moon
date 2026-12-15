import { lineWins } from './kit-line-fixture';
import { pathWins } from './kit-path-fixture';
import { recordWins } from './kit-records-fixture';
import { stampWins } from './kit-stamps-fixture';
import { juniorWins } from './junior-wins';
import { advancedFleet } from '../advanced-fleet';
import { seniorVideo } from '../senior-video';
import { staffAI } from '../staff-ai';
import { seniorVideoWins } from './senior-video-wins';
import { advancedFleetWins } from './advanced-fleet-wins';
import { staffAIWins } from './staff-ai-wins';
import type { OrderCard } from '../types';

export const builds: Record<string, readonly number[]> = {
	...lineWins,
	...pathWins,
	...recordWins,
	...stampWins,
	...juniorWins,
};

function add(cards: readonly OrderCard[], wins: readonly (readonly number[])[]) {
	cards.forEach((card, i) => (builds[card.id + '/' + card.goal] = wins[i]));
}
add(advancedFleet.cards, advancedFleetWins);
add(seniorVideo.cards, seniorVideoWins);
add(staffAI.cards, staffAIWins);
