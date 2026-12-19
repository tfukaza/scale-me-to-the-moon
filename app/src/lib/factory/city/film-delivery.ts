import { missedDeadline } from '../../game/resources/deadline';
import type { Job } from '../video';
import type { Objects } from './operations';
import type { CitySample } from './state';
import type { Transit } from './network';

export type Rendition = Job['type'];

export interface FilmAddress {
	store: string;
	file: number;
	rendition: Rendition;
}

export interface FilmRead extends FilmAddress {
	status: 'Rendering' | 'Ready' | 'File missing';
}

export interface FilmPickupProfile {
	checkEveryMs: number;
	checks: number;
	dueMs: Readonly<Record<Rendition, number>>;
}

export interface FilmPickup {
	address: FilmAddress;
	upload: CitySample;
	profile: FilmPickupProfile;
	opensAt?: number;
	attempts: number;
	sent?: number;
	refused?: number;
	pending?: number;
	last?: CitySample;
	deliveredAt?: number;
	noticeMode?: true;
	listener?: FilmListener;
	notice?: FilmNotice;
	publication?: FilmPublication;
	loggedNotice?: true;
	fallbackStarted?: true;
}

export interface FilmListener {
	host: string;
	pod?: number;
	gateway?: { id: string; epoch: number };
	returnPath: Transit[][];
}

export interface FilmNotice {
	readyAt: number;
	arrivedAt?: number;
	failed?: string;
	replays?: number;
}

export interface FilmPublication {
	readyAt: number;
	log?: string;
	sending?: true;
	confirmed?: true;
	offset?: number;
	expired?: true;
}

export interface FilmRecord {
	offset: number;
	address: FilmAddress;
	subscriber: string;
	at: number;
}

export interface FilmDispatch {
	log: string;
	address: FilmAddress;
	subscriber: string;
	offset: number;
	pod: number;
	wire: Transit[];
}

export interface FilmTopic {
	next: number;
	records: FilmRecord[];
	offsets: Record<string, number>;
	flights: Record<string, FilmDispatch>;
}

export type ScreeningMode = 'uploads' | 'poll' | 'notice' | 'notice-and-poll' | 'log-notice';

export interface ScreeningProfile {
	creators: number;
	uploadEveryMs: number;
	openAfterMs: number;
	fallbackAfterMs?: number;
	rendition: Rendition;
	pickup: FilmPickupProfile;
}

export interface ScreeningWave {
	id: number;
	source: CitySample;
	store: string;
	startedAt: number;
	opensAt: number;
	mode: ScreeningMode;
	profile: ScreeningProfile;
	uploads: Record<number, CitySample | null>;
}

export function screeningReading(wave: ScreeningWave, pickups: Record<string, FilmPickup>, now: number) {
	const uploads = Object.entries(wave.uploads).map(([id, upload]) => {
		const file = upload?.upload?.receipt?.file;
		const pickup = file === undefined ? undefined : pickups[filmKey({ store: wave.store, file, rendition: wave.profile.rendition })];
		const late = pickup ? pickupReading(pickup, now).late : false;
		const delivered = pickup?.deliveredAt !== undefined;
		return { id: Number(id), upload, pickup, delivered, timely: delivered && !late,
			status: screeningStatus(upload, wave.mode !== 'uploads', pickup, delivered, late) };
	});
	let acknowledged = 0, delivered = 0, timely = 0, sent = 0, refused = 0, notices = 0, missedNotices = 0, fallbacks = 0, logged = 0;
	for (const row of uploads) {
		if (row.upload?.ok && row.upload.upload?.receipt) acknowledged++;
		if (row.delivered) delivered++;
		if (row.timely) timely++;
		sent += row.pickup?.sent ?? 0;
		refused += row.pickup?.refused ?? 0;
		if (row.pickup?.notice?.arrivedAt !== undefined) notices++;
		else if (row.pickup?.notice?.failed || row.pickup?.publication?.expired) missedNotices++;
		if (row.pickup?.fallbackStarted) fallbacks++;
		if (row.pickup?.publication?.offset !== undefined) logged++;
	}
	return { ...wave, uploads, acknowledged, delivered, timely, sent, refused, notices, missedNotices, fallbacks, logged };
}

function screeningStatus(upload: CitySample | null, withPickups: boolean, pickup: FilmPickup | undefined,
	delivered: boolean, late: boolean) {
	if (!upload) return 'Uploading';
	if (!upload.ok) return 'Upload failed';
	if (!withPickups) return 'Stored';
	if (delivered) return late ? 'Late' : 'On time';
	if (pickup?.pending !== undefined) return 'Checking';
	if (pickup?.last?.wanFailure?.kind === 'at-capacity') return 'Read refused · WAN full';
	if (pickup?.publication?.expired && pickup.notice?.arrivedAt === undefined) return 'Notice expired';
	return late ? 'Deadline missed' : 'Waiting';
}

export function filmKey(address: FilmAddress) {
	return JSON.stringify([address.store, address.file, address.rendition]);
}

/** Only the addressed store can return this file. Readiness is observed at arrival. */
export function readFilm(store: string, files: Objects, requested: FilmAddress, at: number): FilmRead {
	const film = files.films?.[requested.file];
	const ready = film?.[requested.rendition]?.delivered;
	return { store, file: requested.file, rendition: requested.rendition,
		status: !film ? 'File missing' : ready !== undefined && ready <= at ? 'Ready' : 'Rendering' };
}

export function canCheckFilmAgain(pickup: FilmPickup) {
	return pickup.deliveredAt === undefined && pickup.pending === undefined &&
		!!(pickup.last || pickup.publication?.expired || pickup.notice?.failed);
}

export function pickupReading(pickup: FilmPickup, now: number) {
	const start = pickup.upload.upload!.started;
	const allowance = pickup.profile.dueMs[pickup.address.rendition];
	const delivered = pickup.deliveredAt;
	const late = missedDeadline(delivered ?? now, start + allowance);
	const duration = delivered === undefined ? undefined : delivered - start;
	return { allowance, duration, late, canCheckAgain: canCheckFilmAgain(pickup) };
}
