import { relays } from './regional-installation';
import type { Scenario } from './scenario';
import { cheaperScreening, contracts, liftoff, missingSecond, pairedExports, rehearsal } from './upper-boards';

export const upperScenarios: Scenario[] = [
	{
		id: 'launch-archive',
		rank: 'Senior',
		title: 'Launch archive',
		premise: 'Crews submit rocket builds and come back for the blueprint and finished package. Can they trust every receipt through countdown?',
		goals: [
			{
				source: 'video-site/1',
				title: 'An order for the pad',
				brief: 'Serve 24 blueprint reads and 36 two-MB downloads per second. Store seven of eight rocket builds in S3 by 20 s. The last can still be in flight.',
			},
			{
				source: 'video-site/2',
				title: 'A receipt for every kit',
				followup: 'Crews want receipts within 1 s as 72 orders arrive in waves.',
				brief: 'Take 72 three-part orders in 24 s. Aim for a receipt in 1 s and a stored package in 10 s at p95. Leave at most five accepted builds unfinished.',
			},
			{
				source: 'video-site/3',
				title: 'Everyone wants model 0',
				followup: 'One design makes the shortlist and draws 80% of all lookups.',
				brief: 'Four in five lookups ask for model 0. Serve 120 blueprint reads and 180 package downloads per second on average while keeping up with new builds.',
			},
			{
				source: 'video-site/4',
				title: 'The launch count',
				followup: 'The range wants 120 launch stamps/s counted within 10 s.',
				brief: 'Crews send 120 launch stamps per second on average, mostly for model 0. Count each stamp within 10 s while serving blueprints and packages.',
			},
			{
				source: 'video-site/5',
				title: 'Two power cuts',
				followup: 'A power drill takes A offline at 6–12 s and B at 16–22 s.',
				brief: 'A loses the server platform, PostgreSQL and Redis at 6–12 s. B follows at 16–22 s. Keep the launch count within 10 s of events and leave at most five builds unfinished.',
			},
			{
				source: 'video-site/6',
				title: 'The final countdown',
				followup: 'Crews order six builds/s until 29 s and need every promised build by 30 s.',
				brief: 'Take six builds/s until 29 s. A fails at 8–14 s and B at 20–26 s. Finish every acknowledged build by 30 s. Keep reads within 500 ms at p99 and the 730-hour bill within $90,000.',
			},
		],
	},
	{
		id: 'launch-screenings',
		rank: 'Senior',
		title: 'Launch screenings',
		premise: 'The projection crew needs six launch films. Their render farm also serves the visitors asking for blueprints and take-home kits.',
		goals: [
			{
				source: 'overnight-farm/1',
				title: 'Six film masters',
				brief: 'Six masters reach RabbitMQ at 1 s. Each FFmpeg Pod needs a GPU for 4.5 s. The render host has a NoSchedule taint. Spot hosts disappear at 5–8 s. Finish by 18 s.',
			},
			{
				source: 'overnight-farm/2',
				title: 'Kits for the audience',
				followup: 'Visitors order kits at 1, 6, 11 and 16 s. Ship six films and four kits by 20 s. Log 3,350 blueprint replies.',
				brief: 'Six film orders arrive at 1 s. Spot is down from 5 to 8 s. Kits arrive at 1, 6, 11 and 16 s. Each export takes 2 s on the app host. Ship all ten by 20 s and log 3,350 of 3,400 blueprint replies.',
			},
			{
				source: 'overnight-farm/3',
				board: pairedExports,
				title: 'A pair of late orders',
				followup: 'Kits now arrive at 2, 4, 14 and 16 s. Each scheduled worker takes one kit. Can the last export finish by 20 s?',
				brief: 'Six film orders arrive at 1 s. Spot is down from 5 to 8 s. Kits arrive at 2, 4, 14 and 16 s. Each scheduled worker exports one kit in 2 s. Ship all ten by 20 s and log 3,350 of 3,400 blueprint replies.',
			},
			{
				source: 'overnight-farm/4',
				board: cheaperScreening,
				title: 'A cheaper screening',
				followup: 'The theater cuts its lease to 7 credits and Spot now disappears at 6–9 s.',
				brief: 'Spend at most 7 credits. Spot hosts disappear at 6–9 s. Render six masters from 1 s and export kits arriving at 2, 4, 14 and 16 s. Finish by 20 s and keep logging.',
			},
			{
				source: 'overnight-farm/5',
				board: missingSecond,
				title: 'A missing second',
				followup: 'The shared logging agent restarts at 9 s. The theater allows one extra credit.',
				brief: 'The host logging agent is down from 9 to 10 s. Missed logs cannot be recovered. Log 3,350 of 3,400 blueprint replies and ship six films and four kits by 20 s. Spot is down from 6 to 9 s. Spend at most 8 credits.',
			},
		],
	},
	{
		id: 'mission-relay',
		rank: 'Senior',
		title: 'Mission relay',
		premise: 'Two launch sites share a blueprint service. Can a crew at either entrance fetch the right edition within 200 ms when a link fails?',
		goals: [
			{
				source: 'relay-cables/1', board: relays[0],
				title: 'An old address',
				brief: 'TTL sets how long crews reuse a DNS address. West loses fiber at 5–12 s, East at 13–16 s. Serve 70 Sky reads/s within 200 ms.',
			},
			{
				source: 'relay-cables/2', board: relays[1],
				title: 'One surviving entrance',
				followup: 'Now serve 150 reads/s within 200 ms. East loses fiber at 2–4 s, West at 5–8 s. West loses power at 10–15 s.',
				brief: 'Serve 150 Sky reads/s within 200 ms. East loses fiber at 2–4 s, West at 5–8 s. West loses power at 10–15 s.',
			},
			{
				source: 'relay-cables/3', board: relays[2],
				title: 'The signed edition',
				followup: 'Editions in East must stamp 150 copies/s. Allow 200 ms per read. East stays up. West still has both outages. The WAN fails at 8–9 s.',
				brief: 'At 150 reads/s, fetch a stamp from Editions in East and return Sky within 200 ms. West loses fiber at 5–8 s and power at 10–15 s. The WAN fails at 8–9 s.',
			},
			{
				source: 'relay-cables/4', board: relays[3],
				title: 'The last revision',
				followup: 'At 200 reads/s, return stamped copies within 200 ms. Same outages, 11 credits.',
				brief: 'Serve 200 reads/s for 11 credits. Each copy needs a stamp from Editions in East within 200 ms total. West loses fiber at 5–8 s and power at 10–15 s. The WAN fails at 8–9 s.',
			},
			{
				source: 'relay-cables/5', board: relays[4],
				title: 'The launch broadcast',
				followup: 'Now 99% need stamped copies in 200 ms for 20 credits. Reads rise from 150 to 230/s at 8–18 s. East loses public fiber at 9–15 s. West loses power at 20–26 s.',
				brief: 'Return 99% of copies stamped by Editions in East within 200 ms for 20 credits. Expect 150 reads/s and 230/s during the broadcast at 8–18 s. East loses public fiber at 9–15 s. West loses power at 20–26 s.',
			},
		],
	},
	{
		id: 'control-room',
		rank: 'Staff',
		title: 'Control room',
		premise: 'One service handles routine fin requests, urgent capsule disputes and rocket reviews. How can crews follow a review and trust its result after a crash?',
		goals: [
			{
				source: 'agent-platform/1',
				title: 'Checks and disputes',
				followup: 'Check cone, nozzle and tank. Can the server platform handle the fins before the capsule arrives?',
				brief: 'Each wave brings a review, an urgent capsule and two routine fin jobs. Collect cone, nozzle and tank checks before tool use and publication. Allow 950 ms for support and 1,650 ms for reviews.',
			},
			{
				source: 'agent-platform/2',
				title: 'A working tracking ID',
				followup: 'Three observers follow each job and need a working ID within 155 ms.',
				brief: 'Give every crew a usable ID within 155 ms. Observers must see the saved result within 350 ms. Allow at most 150 status reads across all twelve jobs.',
			},
			{
				source: 'agent-platform/3',
				title: 'The provider limit',
				followup: 'Two reviews per wave now compete for three simultaneous model calls.',
				brief: 'Two reviews compete with each urgent capsule. Six observers follow each job. A fourth simultaneous model call triggers a retry. Avoid retries and keep support within 650 ms.',
			},
			{
				source: 'agent-platform/4',
				title: 'A review interrupted',
				followup: 'Two workers crash and crews need recovery within 950 ms without repeated checks.',
				brief: 'One worker fails during the tank check and another during tool use. Recover within 950 ms. Keep all 15 jobs visible and finish without repeating a completed check.',
			},
		],
	},
	{
		id: 'flight-computer',
		rank: 'Staff',
		title: 'Flight computer',
		premise: 'Pad crews ask short questions about cones while engineers order long tank reports. Keep the first words coming without leaving reports unfinished.',
		goals: [
			{
				source: 'llm-serving/1',
				title: 'A word from the pad',
				followup: 'One tank report, then three cone chats. Queue A takes first pick.',
				brief: 'Each of three waves starts with a five-tank summary, then three cone chats. Each tank represents 20 output tokens. A chat needs 24. Keep chat first tokens within 800 ms at p95 for $18/hr.',
			},
			{
				source: 'llm-serving/2',
				title: 'A slot goes dark',
				followup: 'The reports grow to nine tanks just as the largest GPU loses a slot.',
				brief: 'The largest GPU loses a slot. Three 180-token reports arrive before the first cone chat. Serve seven chats and five reports with first tokens within 800 ms and completion within 3.4 s at p95.',
			},
			{
				source: 'llm-serving/3',
				board: rehearsal,
				title: 'Rehearsal budget',
				followup: 'The GPU is repaired and the rehearsal budget falls to $23/hr.',
				brief: 'Both GPUs are healthy. Every 2 s, two nine-tank reports arrive just before two cone chats. Serve three waves for $23/hr. Keep chat first tokens within 800 ms and completion within 1.8 s at p95.',
			},
			{
				source: 'llm-serving/4',
				board: liftoff,
				title: 'A wave every second',
				followup: 'Waves now arrive every second and the largest GPU loses a slot on a $38/hr budget.',
				brief: 'The largest GPU loses a slot. Each second brings two nine-tank reports and two cone chats, three times. Spend up to $38/hr. Keep chat first tokens within 800 ms and completion within 1.8 s at p95.',
			},
		],
	},
	{
		id: 'fleet-contract',
		rank: 'Staff',
		title: 'Fleet contract',
		premise: 'The rocket works must price its next contract before it knows how many parts crews will order. What should it own, rent or commit to in advance?',
		goals: [
			{
				source: 'capacity-plan/1',
				board: contracts[0],
				title: 'Six months of growth',
				followup: 'Follow the 16 lots ordered on day 91. Rentals boot in 6 h and new Pods start in 1 h.',
				brief: 'Cone orders grow from 4 to 6, 9 and 12 lots/h. Day 91 brings 16 lots/h for eight days. Two Pods on a host fill one lot/h together. Serve 99.8% over 180 days for 15,000 credits, including up to 1,600 to buy hosts.',
			},
			{
				source: 'capacity-plan/2',
				board: contracts[1],
				title: 'The spending cut',
				followup: 'The bill must fall. Compare buying a host with covering rental hours.',
				brief: 'Supply 180 days of cone orders for 8,500 credits, including up to 1,600 to buy hosts. Orders peak at 16 lots/h on days 91–98. One purchased host fails on days 130–132. Keep every shortage within 12 hours.',
			},
			{
				source: 'capacity-plan/3',
				board: contracts[2],
				title: 'Three sales forecasts',
				followup: 'Compare three peaks at 12, 16 or 18 lots/h. All three use your policy.',
				brief: 'Day 91 begins eight days at 12, 16 or 18 cone lots/h. Each forecast needs 99% service and no shortage over 12 hours. Keep the mean 180-day bill within 7,750 credits and buy at most 2,400 credits of hardware.',
			},
			{
				source: 'cloud-migration/1',
				board: contracts[3],
				title: 'A year of tank orders',
				followup: 'The hardware limit is lifted. Paying to transfer a year of tank orders changes the bill.',
				brief: 'Fill 5 to 14 lots/h, then 6. Purchased hosts arrive on day 30. One fails on days 152–154. Each rental equivalent serving data adds 2 credits/day. Include outstanding commitments in the 12,600-credit bid.',
			},
		],
	},
];
