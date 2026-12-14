import { playCue, resultCue } from '$lib/audio/cues';
import { recordScorecard, type Scorecard } from './scorecard';

export function finishRun(card: Scorecard, cue: ReturnType<typeof resultCue> | 'goal' = resultCue(card.passed)) {
	const watched = card.log?.cases[0];
	if (watched && card.log?.cases.length === 1 && card.passed !== undefined) {
		watched.passed ??= card.passed;
		if (!watched.events.some(event => event.kind === 'result')) {
			watched.events.push({ at: watched.elapsed ?? watched.events.at(-1)?.at ?? 0, kind: 'result',
				label: card.passed ? 'Goals met' : 'Goals missed', detail: card.rows.slice(0, 3)
					.map(row => row.label + ' · ' + (row.value ?? '—') + (row.unit ? ' ' + row.unit : '')).join(' / ') });
		}
	}
	playCue(cue);
	return recordScorecard(card);
}
