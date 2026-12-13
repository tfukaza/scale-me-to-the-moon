import { drills, earliestPlannedIncident, latestPlannedIncident, planIncident, inWindow, type Hazard, type Incident } from './incidents';
import { publicFaultTargets } from './fault-targets';
import { hourly, type Board, type Machine, type Offer } from './topology';
import { recordTiming, type TimingHistogram } from './scorecard';

export const surgeLength = 30;
export const surgeReadTarget = 95;
export const surgeAuthorTarget = 2;
const plannedWarningOffset = 15;
const onsetOffset = (kind: Hazard, time: number) => Math.min(surgeLength - drills[kind].duration, time - plannedWarningOffset);
export function faultOnsets(kind: Hazard) {
	const first = onsetOffset(kind, earliestPlannedIncident);
	const last = onsetOffset(kind, latestPlannedIncident);
	return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
export function eligibleSurgeTargets(board: Board, kind: Hazard) {
	const publicRoutes = publicFaultTargets(board);
	return kind === 'app-outage' ? [...publicRoutes.apps] : [...publicRoutes.writers];
}
export interface ForecastFault { target: Pick<Machine, 'id'|'label'>; onset: number }

interface ReplyCoverage {
	delivered: number;
	demandSeconds: number;
	replySeconds: number;
}
interface DemandSecond {
	offered: number;
	onTime: number;
	delivered: number;
}
interface OutageCoverage {
	late: number;
	missing: number;
	demandSeconds: number;
	secondsMeetingTarget: number;
}
interface SurgeChange {
	at: number;
	action: string;
}
function countSeconds(mask: number) {
	let count = 0;
	while (mask) {
		mask &= mask - 1;
		count++;
	}
	return count;
}

const counters = () => ({
	reads: 0,
	onTime: 0,
	freshOnTime: 0,
	staleReads: 0,
	wrongDataset: 0,
	onTimeWrongDataset: 0,
	cacheMisses: 0,
	connectionRefusals: 0,
	poolTimeouts: 0,
	peakDbConnections: 0,
	/** The primary's worst figures in any second of the surge, and its asked/answered rates in its busiest second. */
	dbLowestSpeed: 100,
	dbPeakCoresBusy: 0,
	dbPeakAsked: 0,
	dbPeakAnswered: 0,
	invalidations: 0,
	lostWrites: 0,
	fresh: 0,
	incidentReads: 0,
	incidentOnTime: 0,
	incidentFreshOnTime: 0,
	maxCost: 0,
	rentSeconds: 0,
	timing: {} as TimingHistogram,
	replies: { delivered: 0, demandSeconds: 0, replySeconds: 0 } as ReplyCoverage | null,
	relaySeconds: null as DemandSecond[] | null,
	relayChanges: [] as SurgeChange[],
});
export class Surges {
	start: number | null = null;
	incident: Incident | null = null;
	counts = counters();
	last: {
		end: number;
		score: number;
		deadlineScore?: number;
		staleReads?: number;
		metrics?: { reads: number; onTime: number; freshOnTime: number; authors: number;
			cacheMisses?: number; connectionRefusals?: number; poolTimeouts?: number; peakDbConnections?: number;
			dbLowestSpeed?: number; dbPeakCoresBusy?: number; dbPeakAsked?: number; dbPeakAnswered?: number;
			invalidations?: number; lostWrites?: number;
			wrongDataset?: number; onTimeWrongDataset?: number;
			incidentReads: number; incidentMet: number; maxCost: number; rentSeconds: number; timing: TimingHistogram;
			replies?: ReplyCoverage; outage?: OutageCoverage };
		passed: boolean;
		goals?: { read: boolean; author: boolean; lease: boolean };
		incident: Incident | null;
		missed: string[];
		changes?: readonly SurgeChange[];
	} | null = null;
	private fixedTarget = false;

	checkpoint() {
		return { start: this.start, incident: this.incident, counts: this.checkpointCounts(), last: this.last,
			fixedTarget: this.fixedTarget };
	}

	restore(saved: ReturnType<Surges['checkpoint']>) {
		this.start = saved.start;
		this.incident = saved.incident;
		this.fixedTarget = saved.fixedTarget === true;
		this.restoreCounts(saved.counts);
		this.last = saved.last;
	}

	get deadlineScore() {
		return this.counts.reads ? (100 * this.counts.onTime) / this.counts.reads : null;
	}
	restoreCounts(counts: Partial<typeof this.counts>) {
		this.counts = { ...counters(), ...counts, relaySeconds: counts.relaySeconds?.map(second => ({ ...second })) ?? null,
			relayChanges: counts.relayChanges?.slice() ?? [] };
		if (counts.replies === undefined && this.counts.reads > 0) this.counts.replies = null;
	}
	checkpointCounts() {
		return { ...this.counts, relaySeconds: this.counts.relaySeconds?.map(second => ({ ...second })) ?? null,
			relayChanges: this.counts.relayChanges.slice() };
	}

	recordRelayChange(at: number, action: string) {
		if (!this.peak(at) && (this.start === null || at !== this.start + surgeLength)) return;
		const changes = this.counts.relayChanges;
		if (changes.length === 80) changes.shift();
		changes.push({ at, action });
	}
	score(offer: Offer) {
		const c = this.counts;
		if (!c.reads) return null;
		return 100 * (offer.requireFreshReads ? c.freshOnTime : c.onTime - c.onTimeWrongDataset) / c.reads;
	}

	schedule(start: number, board: Board, offer: Offer, seed: number, fault?: ForecastFault) {
		this.start = start;
		this.counts = counters();
		if (offer.id === 'relay') {
			this.counts.relaySeconds = Array.from({ length: surgeLength }, () => ({ offered: 0, onTime: 0, delivered: 0 }));
		}
		this.incident = null;
		this.fixedTarget = !!fault;
		if (!offer.hazard) return;
		const event = planIncident(offer.hazard, seed, fault ? [fault.target] : eligibleSurgeTargets(board, offer.hazard));
		const duration = event.end - event.start;
		event.start = start + (fault?.onset ?? onsetOffset(offer.hazard, event.start));
		event.end = event.start + duration;
		this.incident = event;
	}
	activate(second: number, board: Board) {
		const event = this.incident;
		if (!event || event.start !== second || this.fixedTarget) return;
		const actual = planIncident(event.kind, event.seed, eligibleSurgeTargets(board, event.kind));
		event.target = actual.target;
		event.label = actual.label;
	}

	peak(second: number) {
		return this.start !== null && second >= this.start && second < this.start + surgeLength;
	}

	offered(at: number) {
		if (!this.peak(at / 1000)) return;
		this.counts.reads++;
		const index = Math.floor(at / 1000) - this.start!;
		const second = this.counts.relaySeconds?.[index];
		if (second) second.offered++;
		const replies = this.counts.replies;
		if (replies) replies.demandSeconds |= 1 << index;
		if (this.incident && inWindow(this.incident, at)) this.counts.incidentReads++;
	}

	delivered(at: number, milliseconds: number, stale: boolean, wrongDataset = false) {
		if (!this.peak(at / 1000)) return;
		recordTiming(this.counts.timing, milliseconds);
		const index = Math.floor(at / 1000) - this.start!;
		const second = this.counts.relaySeconds?.[index];
		if (second) second.delivered++;
		const replies = this.counts.replies;
		if (replies) {
			replies.delivered++;
			replies.replySeconds |= 1 << index;
		}
		if (stale) this.counts.staleReads++;
		if (wrongDataset) {
			this.counts.wrongDataset++;
			if (milliseconds <= 200) this.counts.onTimeWrongDataset++;
		}
		if (milliseconds > 200) return;
		if (second) second.onTime++;
		this.counts.onTime++;
		if (!stale) this.counts.freshOnTime++;
		if (this.incident && inWindow(this.incident, at)) {
			this.counts.incidentOnTime++;
			if (!stale) this.counts.incidentFreshOnTime++;
		}
	}

	sampleCost(second: number, board: Board, advancing = false) {
		if (!this.peak(second)) return;
		const cost = hourly(board);
		this.counts.maxCost = Math.max(this.counts.maxCost, cost);
		if (advancing) this.counts.rentSeconds += cost;
	}

	status(second: number) {
		if (this.start === null) return 'Serve the first public read to schedule a surge.';
		if (second < this.start) return 'Next surge in ' + (this.start - second) + 's';
		if (this.peak(second)) return 'Peak demand · ' + (this.start + surgeLength - second) + 's left';
		return 'Scoring surge';
	}
	private outageCoverage(): OutageCoverage | undefined {
		if (!this.incident || !this.counts.relaySeconds) return;
		const coverage = { late: 0, missing: 0, demandSeconds: 0, secondsMeetingTarget: 0 };
		for (const [index, second] of this.counts.relaySeconds.entries()) {
			if (!second.offered) continue;
			coverage.demandSeconds++;
			if (second.onTime * 100 >= second.offered * surgeReadTarget) coverage.secondsMeetingTarget++;
			if (inWindow(this.incident, 1000 * (this.start! + index))) {
				coverage.late += second.delivered - second.onTime;
				coverage.missing += second.offered - second.delivered;
			}
		}
		return coverage;
	}

	finish(offer: Offer) {
		const c = this.counts;
		const missed: string[] = [];
		const score = this.score(offer) ?? 0;
		const requiresFresh = offer.requireFreshReads;
		const delivery = requiresFresh ? 'fresh and within 200 ms' : 'within 200 ms';
		const read = score >= surgeReadTarget && c.wrongDataset === 0;
		const author = c.fresh === surgeAuthorTarget && c.lostWrites === 0;
		const lease = c.maxCost <= offer.budget;
		if (score < surgeReadTarget) missed.push(score.toFixed(1) + '% of reads ' + delivery + ' (goal ' + surgeReadTarget + '%)');
		if (c.wrongDataset) missed.push(c.wrongDataset + ' public replies returned a different dataset.');
		if (c.fresh !== surgeAuthorTarget) missed.push(c.fresh + '/' + surgeAuthorTarget + ' fresh author reads');
		if (c.lostWrites) missed.push(c.lostWrites + (c.lostWrites === 1 ? ' saved edit was' : ' saved edits were') + ' lost before reaching the database');
		if (!lease) missed.push('$' + c.maxCost + '/hr exceeds $' + offer.budget);
		const incidentGood = requiresFresh ? c.incidentFreshOnTime : c.incidentOnTime;
		const incidentRead = !this.incident || (!!this.incident.target && c.incidentReads > 0 && incidentGood >= (surgeReadTarget / 100) * c.incidentReads);
		const outage = this.outageCoverage();
		if (this.incident && !this.incident.target) missed.push('No active serving target was available for the incident.');
		else if (!incidentRead)
			missed.push('Incident reads below ' + surgeReadTarget + '% ' + delivery);
		this.last = {
			end: this.start! + surgeLength,
			score,
			deadlineScore: this.deadlineScore ?? 0,
			staleReads: c.staleReads,
			metrics: { reads: c.reads, onTime: c.onTime, freshOnTime: c.freshOnTime, authors: c.fresh,
				cacheMisses: c.cacheMisses, connectionRefusals: c.connectionRefusals, poolTimeouts: c.poolTimeouts,
				peakDbConnections: c.peakDbConnections, dbLowestSpeed: c.dbLowestSpeed, dbPeakCoresBusy: c.dbPeakCoresBusy,
				dbPeakAsked: c.dbPeakAsked, dbPeakAnswered: c.dbPeakAnswered, invalidations: c.invalidations, lostWrites: c.lostWrites, wrongDataset: c.wrongDataset, onTimeWrongDataset: c.onTimeWrongDataset,
				incidentReads: c.incidentReads, incidentMet: incidentGood, maxCost: c.maxCost,
				rentSeconds: c.rentSeconds, timing: c.timing,
				...(outage ? { outage } : {}),
				...(c.replies ? { replies: { delivered: c.replies.delivered,
					demandSeconds: countSeconds(c.replies.demandSeconds),
					replySeconds: countSeconds(c.replies.replySeconds & c.replies.demandSeconds) } } : {}) },
			passed: !missed.length,
			goals: { read: read && incidentRead, author, lease },
			incident: this.incident,
			missed,
			...(offer.id === 'relay' ? { changes: c.relayChanges } : {}),
		};
	}
}
