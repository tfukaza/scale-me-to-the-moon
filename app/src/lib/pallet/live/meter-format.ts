import { meterInfo, type MeterId } from '$lib/game/live/meters';
import type { Goal } from '$lib/game/live/streak';

/** A meter's reading as the player reads it, in its own unit. */
export function formatMeter(id: MeterId, value: number | null) {
	if (value === null) return '—';
	const unit = meterInfo[id].unit;
	const money = (digits: number) => (value < 0 ? '−$' : '$') + Math.abs(value).toFixed(digits);
	if (unit === '$') return money(0);
	if (unit === '$/s') return money(2) + '/s';
	if (unit === '$/hr') return money(0) + '/hr';
	if (unit === '%') return value.toFixed(value >= 99.95 ? 0 : 1) + '%';
	if (unit === 'ms') return Math.round(value) + ' ms';
	return String(Math.round(value));
}

/** A goal's bound: "≥ 95%", "≤ $48/hr", "reach $500". */
export function goalTarget(goal: Goal) {
	const bound = goal.atLeast ?? goal.atMost ?? 0;
	return (goal.once ? 'reach ' : goal.atLeast !== undefined ? '≥ ' : '≤ ') + formatMeter(goal.meter, bound);
}

/** A goal in a sentence: "Uptime ≥ 95%". */
export const goalText = (goal: Goal) => meterInfo[goal.meter].label + ' ' + goalTarget(goal);
