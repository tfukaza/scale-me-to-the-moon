import type cells from './scenario-cells.json';
type Exhibit = keyof typeof cells;

// Pair each subject with the machinery the player will encounter.
// The cap is the shared marker for a guided scenario across every rank.
// One thumbnail per campaign stage, chosen from the machinery it teaches.
const stages = {
	'blueprint-depot': 'search',
	'launch-crews': 'mongodb',
	'museum-tickets': 'redis',
	'launch-replays': 'ffmpeg',
	'launch-uplink': 'acknowledgement',
	'review-room': 'blender',
	'two-launch-sites': 'junction',
	'fifth-disk': 'cassandra',
	'assembly-shift': 'pod',
	'launch-control': 'node-cloud',
	'recovery-line': 'recovery',
	'launch-archive': 's3',
	'launch-screenings': 'film',
	'mission-relay': 'cloudflare',
	'nozzle-reservations': 'parcel',
	'control-room': 'celery',
	'flight-computer': 'node-server',
	'fleet-contract': 'ledger',
	moonshot: 'waves',
	'sky-prints': 'frames',
} as const satisfies Record<string, Exhibit>;

export function stageArt(id: string): Exhibit {
	return Object.hasOwn(stages, id) ? stages[id as keyof typeof stages] : 'workshop-cap';
}
