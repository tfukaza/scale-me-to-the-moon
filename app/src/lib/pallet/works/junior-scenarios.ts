import { roofWidth, roofTiles, lane } from '../../game/resources/node-program';
import { sites } from './two-sites';
import { profileGoal, type Scenario } from './scenario';
import { assemblyShift } from './assembly-shift';
import { launchControl } from './junior-launch-control';
import { recoveryLine } from './recovery-line';
import { juniorPath } from './junior-path';
import { programPins, programSockets } from './roof-program';
import { fifthDisk } from './fifth-disk';
import { reviewRoom } from './review-room';
import type { KitCard } from './kit-path';

const [steady, burst, grant] = juniorPath.cards.filter((c) => c.id === 'request-path');
const mixed = juniorPath.extra!.get(grant)!;
const hardware = [
	{ ...steady.sockets[0], help: 'Send one kit in 24, 12 or 6 ms for 2, 4 or 8 credits. The cable takes another 4 ms.' },
	{ ...steady.sockets[1], title: 'CPUs', options: ['1', '2', '4'], help: 'Each CPU adds one intake place and runs one instruction at a time. Each costs 2 credits.' },
	{ ...steady.sockets[2], title: 'Rack', help: 'A place at the server platform costs one credit. It lets a pallet wait for a CPU.' },
	steady.sockets[3],
];
const uplinkRoof = { offset: hardware.length, width: roofWidth, speed: 1.5, options: { openService: true, showSettings: true } };
const uplinkSockets = [...hardware, ...programSockets(1, roofTiles, undefined, uplinkRoof.options)];
const saveLane = programPins(lane(), undefined, uplinkRoof.options);
function uplinkGoal(card: KitCard, equipment: readonly number[], followup?: string) {
	return profileGoal<KitCard>(juniorPath.run, {
		...card,
		id: 'launch-uplink-roof',
		sockets: uplinkSockets,
		roof: uplinkRoof,
		links: [[0, 1], [1, 2]],
		start: [...equipment, ...saveLane],
		callers: card.load.requests.map(({ key, expect }) => ({
			id: 'crew-' + key,
			name: 'Crew ' + (key + 1),
			subject: (expect === 1 ? 'the original kit ' : expect === 2 ? 'the replacement kit ' : 'kit ') + (key + 1),
		})),
	}, followup);
}
const uplink: Scenario = {
	id: 'launch-uplink',
	rank: 'Junior',
	title: 'The launch uplink',
	premise: 'Northstar crews send replacement kits to the launch dock. Each crew needs a receipt from PostgreSQL before it can use the new parts.',
	goals: [
		uplinkGoal({
			...steady,
			title: 'One kit every 12 ms',
			promise: '10 receipts · 85 ms each',
			brief: 'Ten crews send kits 12 ms apart. Follow a missed pallet. Did it leave the dock? Did the server platform have room for it? The adapter sends one kit at a time. Each CPU adds one intake place.',
			lesson: 'A faster adapter cleared the dock. The next kit could still get turned away if every CPU and waiting place was taken.',
		}, [0, 0, 0, 0]),
		uplinkGoal({
			...burst,
			title: 'Eight together',
			limit: 130,
			promise: '8 receipts · 130 ms each',
			brief: 'The launch bell rings and eight loaded pallets arrive together. The dock’s send buffer includes the kit on the adapter. The server platform has its own waiting rack. Which side turns away the last crew?',
			lesson: 'All eight kits needed a place at the dock at the same instant. At the server platform a rack can hold a kit until a CPU becomes free.',
		}, [1, 1, 0, 0], 'Eight kits arrive together. The send buffer includes the pallet on the adapter.'),
		uplinkGoal({
			...grant,
			title: 'A smaller grant',
			promise: '8 receipts · 150 ms each · 23 credits',
			brief: 'The same eight crews can wait 20 ms longer. PostgreSQL costs 3 credits, CPUs cost 2 each and each buffer or rack space costs 1. The 24, 12 and 6 ms adapters cost 2, 4 and 8.',
			lesson: 'A slower adapter gave the server platform time to clear a place between deliveries. The crews could afford both the extra wait and the smaller bill.',
		}, [2, 1, 1, 2], 'The same eight crews can wait 20 ms longer. Which piece of equipment can you afford to slow down?'),
		uplinkGoal({
			...mixed,
			goal: 4,
			title: 'Before and after',
			limit: 110,
			promise: '12 trips · 110 ms each · 27 credits',
			brief: 'Four crews each request their old kit and send a replacement at the bell. At 48 ms all four ask for the new kit. Follow crew 2 on the server platform. A Filter can send loaded saves and empty pickup tickets in different directions.',
			lesson: 'Each Call has one outbound lift. Two routes can use the same database, but a shared Reply can make the returning copies wait again.',
			check: mixed.check.map((check) => check.metric === 'budget' ? { ...check, target: 27 } : check),
		}, [1, 1, 1, 2], 'Four crews request the old kit, send a replacement and ask for the new kit at 48 ms. Watch the single lift on each Call.'),
	],
};

export const juniorScenarios: Scenario[] = [uplink, reviewRoom, sites, fifthDisk, assemblyShift, launchControl, recoveryLine];
