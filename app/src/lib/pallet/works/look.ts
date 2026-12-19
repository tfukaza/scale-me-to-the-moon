// What each campaign building looks like on the floor, decided once.
//
// The canvas painter (`printFloor`) and the DOM hit layer in
// `PalletWorks.svelte` both read `padLooks`, so a building's artwork and
// its pointer target can never disagree. To give a building new art, add a
// family here, paint it in `printFloor` and, if the art needs a shaped hit
// area, return it from `hitShape`.
//
// This is art selection only. Work and throughput always come from the
// fitted machine; a look never changes an outcome.
import { padDef } from './pad-type';
import { modemPad } from './workshop-deck';
import type { Building } from '../../game/placeables/entities';
import { printerArt } from './printer-floor';
import { bucketArt } from './bucket';
import { searchArt } from './search-reader';
import { wanArt } from './wan-floor';
import { gpuArt } from './gpu-floor';
import { postgresPads } from '../vault-mounts';
import type { Playback } from './playback';
import type { Pad } from './types';

/** Art families drawn as a filmstrip, keyed by the catalog's art field. */
export const filmsByArt = new Map<string, string>([
	['mysql', 'mysql'], ['ffmpeg', 'ffmpeg'], ['printer', printerArt], ['bucket', bucketArt],
	['kafka', 'kafka'], ['search', searchArt],
	['kube-service', 'kube-service'], ['node-server', 'node-server'], ['node-cloud', 'node-cloud'],
	['nginx', 'nginx'], ['wan', wanArt], ['gpu', gpuArt], ['terminal', 'terminal'],
	['otel', 'otel'], ['nftables', 'nftables'], ['envoy', 'envoy'],
]);

/** The filmstrip a pad's catalog art names, if it has one. */
export function filmFor(pad: Pad) {
	return filmsByArt.get(padDef(pad).art);
}

/** A pad whose catalog type carries a module roof (Node.js). */
export function modulePlatform(pad: Pad) {
	return !!padDef(pad).roof;
}

export function hasModelHead(pad: Pad) {
	return filmFor(pad) === printerArt;
}

// A named host, renderer or GPU may also be a worker. Only the exposed
// dispatch press uses the Celery silhouette, including generic order work.
export function hasPress(play: Playback, i: number) {
	if (play.receipt.scale) return false;
	const { card } = play.shift;
	const pad = card.pads[i];
	const fitted = play.receipt.fitted?.[i];
	return pad.kind === 'worker' && pad.type !== 'volume-bay' && !fitted?.vacant && !filmFor(pad) && !play.bays[i] &&
		!play.stations[i].schedule && !play.stations[i].encoder && !fitted?.host && !fitted?.controller &&
		(!pad.type || pad.type === 'celery');
}

/** A host with a small, fixed slot count draws the compact Pod rack. */
export function hasRack(play: Playback, i: number) {
	const host = play.receipt.fitted?.[i]?.host;
	return !!host && host.placements.length > 0 && host.capacity > 0 && host.capacity <= 10;
}

/** The fitted controller issues placements; it draws the Kubernetes film. */
export function hasController(play: Playback, i: number) {
	const { card } = play.shift, fitted = play.receipt.fitted?.[i];
	if (!fitted?.controller) return false;
	return !!fitted.fixedPods || card.pads[i].kind === 'worker' ||
		card.sockets.some(s => s.pad === i && (s.podGauge || s.podControl));
}

/** The artwork family a building draws with, in the order the floor picks it. */
export type Family =
	| 'volume' | 'fleet-yard' | 'program' | 'fleet-controller' | 'controller'
	| 'local-roof' | 'local-deck' | 'log' | 'timer' | 'task' | 'gpu' | 'gate' | 'seal' | 'wan'
	| 'mysql' | 'bucket' | 'encoder' | 'pod-press' | 'schedule' | 'collector' | 'search'
	| 'rack' | 'service' | 'film'
	| 'client' | 'app' | 'broker' | 'parts-rack' | 'table-reader' | 'vault' | 'dns' | 'edge' | 'celery' | 'machine';

export interface Look {
	readonly family: Family;
	/** The building stands on the two-tile instrument plinth. */
	readonly instrument: boolean;
	/** The building occupies a two-tile task plinth. */
	readonly task: boolean;
}

/** One look per pad, read from each pad's building entity (in pad order):
 * its catalog definition and its registered footprint. */
export function padLooks(play: Playback, buildings: readonly Building[]): Look[] {
	const { card } = play.shift, { receipt, stations } = play;
	const bay = buildings.findIndex(b => b.type === 'volume-bay');
	const programs = new Set(receipt.installedPrograms?.map(host => host.pad));
	for (const { pad } of receipt.program?.hosts ?? []) programs.add(pad);
	return buildings.map((building, i): Look => {
		const s = stations[i], { def } = building;
		const rack = hasRack(play, i);
		const task = !rack && building.footprint().tiles === 2;
		const plinth = task && !!def.instrument;
		const look = (family: Family): Look => ({ family, instrument: plinth, task });
		const film = filmsByArt.get(def.art);
		if (i === bay && receipt.disks) return look('volume');
		if (receipt.scale && i === 2) return look('fleet-yard');
		if (programs.has(i)) return look('program');
		if (receipt.scale && i === 1) return look('fleet-controller');
		if (hasController(play, i)) return look('controller');
		if (play.bays[i]) return look(def.roof ? 'local-roof' : 'local-deck');
		if (s.log) return look('log');
		if (s.kind === 'cron') return look('timer');
		if (s.kind !== 'client' && task && !plinth) return look('task');
		if (film === gpuArt && !receipt.fitted?.[i]?.host) return look('gpu');
		if (film === 'nginx') return look('gate');
		if (play.addresses?.counters.has(i)) return look('seal');
		if (film === wanArt) return look('wan');
		if (s.mysql) return look('mysql');
		if (s.bucket) return look('bucket');
		if (s.encoder) return look('encoder');
		if (building.type === 'pod-press') return look('pod-press');
		if (s.schedule || play.fleet?.tracks.some(t => t.schedules[i])) return look('schedule');
		if (film === 'otel' && play.reads) return look('collector');
		if (s.search) return look('search');
		if (rack) return look('rack');
		if (def.roof) return look('service');
		if (film) return look('film');
		switch (s.kind) {
			case 'client': return look('client');
			case 'app': return look('app');
			case 'queue': return look('broker');
			case 'cache': return look(play.addresses?.log.server === i ? 'dns' : 'edge');
			case 'worker': return look(hasPress(play, i) ? 'celery' : 'machine');
			default: {
				const parts = card.cargo === 'assemblies'
					? receipt.marks.some(m => m.pad === i && m.connector !== undefined && m.component !== undefined)
					: card.cargo === 'models' && i === 3;
				return look(parts ? 'parts-rack' : s.reader ? 'table-reader' : 'vault');
			}
		}
	});
}

/** The shaped pointer target drawn over a building's art, if any. */
export type HitShape =
	| 'crane' | 'dns' | 'seal' | 'entrance' | 'host-bank' | 'pod-press' | 'vault'
	| 'gpu' | 'instrument' | 'blender' | 'celery' | 'broker';

/** Hit targets follow the same look as the painter, so a target always
 * sits on the artwork the player sees. */
export function hitShape(play: Playback, i: number, look: Look, schedule?: string): HitShape | undefined {
	const pad = play.shift.card.pads[i];
	if (look.family === 'client' && i === modemPad(play.shift.card.pads)) return 'crane';
	if (look.family === 'dns') return 'dns';
	if (look.family === 'seal') return 'seal';
	if (look.family === 'rack' && play.addresses?.entrances.has(i)) return 'entrance';
	if (look.family === 'schedule' && (schedule === 'rentals' || schedule === 'depot')) return 'host-bank';
	if (look.family === 'pod-press') return 'pod-press';
	// The table reader stands in the same vault housing.
	if ((look.family === 'vault' || look.family === 'table-reader') && postgresPads([pad])[0]) return 'vault';
	if (look.family === 'gpu' && play.receipt.fitted?.[i]?.installedSlots !== undefined) return 'gpu';
	if (look.instrument) return 'instrument';
	if (look.family === 'task' && hasModelHead(pad)) return 'blender';
	if (look.family === 'celery') return 'celery';
	if (look.family === 'broker' && play.stations[i].broker) return 'broker';
}
