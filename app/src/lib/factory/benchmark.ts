import { MonitorTransitions, type RunEvent } from '../measure/run';
import type { AccessSession } from './access-session';
import type { FieldSession } from './field-db/session';
import { exchangeWaves, waveSeconds, type LinkExchange } from './link-exchange';
import { goalReading, type BenchmarkFrame, type ScoreGoal } from './scorecard';
import { premiereLeaseLimit, type RenderFarm } from './video';

export function accessGoals(session: AccessSession): ScoreGoal[] {
	const s = session.snapshot();
	return [
		goalReading('access', 'Correct access decisions', s.correct, s.offered, 'count'),
		{ ...goalReading('policy', 'Final policy replay', s.qualification?.correct ?? null, s.offered, 'count'), pendingLabel: 'At close' },
		goalReading('leaks', 'Protected releases', s.releases, 0, 'count', true, s.offered),
		goalReading('edits', 'Unauthorized writes', s.unwantedWrites, 0, 'count', true, s.offered),
	];
}

export function* measureAccess(session: AccessSession): Generator<BenchmarkFrame, void> {
	let seen = 0;
	while (true) {
		const traces = session.snapshot().traces;
		const events = traces.slice(seen).map((t): RunEvent => ({ at: t.request.at,
			label: t.request.actorLabel + ' · ' + t.request.label, kind: t.correct ? 'traffic' : 'impact', critical: !t.correct,
			detail: t.resourceLabel + ' · ' + t.decision + ' · ' + t.checks.join(' → ') }));
		seen = traces.length;
		yield { events, stage: 'Testing access rules', elapsed: session.time, total: session.duration,
			goals: accessGoals(session) };
		if (session.done) return;
		session.tick();
	}
}

export function fieldGoals(session: FieldSession): ScoreGoal[] {
	const s = session.snapshot();
	return [
		...s.stats.map(row => goalReading(row.op, row.op + ' correct within 200 ms',
			row.offered ? 100 * row.good / row.offered : null, 95, '%')),
		goalReading('incorrect', 'Incorrect outcomes', s.outcomes.incorrect, 0, 'count', true, s.stats.reduce((total, row) => total + row.offered, 0)),
		{ ...goalReading('unanswered', 'Unanswered at close', s.done ? s.outcomes.unanswered : null, 0, 'count', true), pendingLabel: 'At close' },
		{ ...goalReading('records', 'Final record errors', s.done ? s.stateErrors : null, 0, 'count', true), pendingLabel: 'At close' },
	];
}

export function* measureField(session: FieldSession): Generator<BenchmarkFrame, void> {
	const chunk = 10 * Math.ceil(session.duration / 300);
	const issues = new MonitorTransitions();
	let arrived = 0;
	while (true) {
		const events = issues.read(session.snapshot().monitor);
		while (arrived < session.wave.arrivals.length && session.wave.arrivals[arrived].at < session.time) {
			const arrival = session.wave.arrivals[arrived++];
			events.push({ at: arrival.at / 1000, kind: 'traffic', label: arrival.op + ' · ' + arrival.incident, target: arrival.id });
		}
		events.sort((a,b) => a.at - b.at);
		yield { stepSeconds: chunk / 1000, events, stage: session.wave.name, elapsed: session.time / 1000, total: session.duration / 1000, goals: fieldGoals(session) };
		if (session.done) return;
		session.tick(chunk);
	}
}

export function exchangeGoals(session: LinkExchange): ScoreGoal[] {
	const s = session.snapshot();
	return [
		goalReading('redirect', 'Correct redirects within 200 ms', s.redirects, 95, '%'),
		goalReading('publish', 'Publishes within 200 ms', s.writes, 95, '%'),
		...(session.wave ? [goalReading('pages', 'Current pages within 200 ms', s.pages, 95, '%')] : []),
		...(session.wave === 2 ? [goalReading('lease', 'Bonus lease target', s.cost, 15, '$/hr', true)] : []),
	];
}

export function* measureExchange(session: LinkExchange): Generator<BenchmarkFrame, void> {
	const issues = new MonitorTransitions();
	while (true) {
		const events = issues.read(session.snapshot().monitor);
		const snapshot = session.snapshot();
		for (const op of ['Redirect', 'Creator page', 'Publish'] as const) {
			const sample = snapshot.last[op];
			if (sample && (session.time === 1 || session.done)) events.push({at: session.time, kind:'traffic',
				label: op + ' · ' + sample.input, detail: sample.latency + ' ms · ' + sample.result.join(', ')});
		}
		yield { events, stage: exchangeWaves[session.wave].name, elapsed: session.time, total: waveSeconds, goals: exchangeGoals(session) };
		if (session.done) return;
		session.tick();
	}
}

export function openingGoals(farm: RenderFarm): ScoreGoal[] {
	return [goalReading('previews', 'Previews ready for opening', farm.checkpoint?.previews ?? farm.counts.previews, 8, 'count'),
		goalReading('lease', 'Worker lease', farm.hourlyLease, premiereLeaseLimit, '$/hr', true)];
}

export function* measureOpening(farm: RenderFarm): Generator<BenchmarkFrame, void> {
	while (true) {
		const events: RunEvent[] = farm.jobs.filter(j => j.done === farm.time).map(j => ({
			at: farm.time, kind: 'traffic', label: 'Film ' + j.upload + ' · ' + j.type + ' ready', target: 'Worker ' + j.worker }));
		if (farm.checkpoint) events.push({ at: farm.time, kind: 'result', label: 'Festival opening',
			detail: farm.counts.previews + ' of 8 previews ready', critical: farm.counts.previews < 8 });
		yield { stepSeconds: 0.25, events, stage: 'Rendering eight films', elapsed: farm.time, total: 6, goals: openingGoals(farm) };
		if (farm.checkpoint) return;
		farm.step();
	}
}
