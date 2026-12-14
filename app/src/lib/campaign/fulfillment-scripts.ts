import type { Installation } from './equipment';
import type { GuidedScript, ScriptedObjective, StoryPage } from './guided-scripts';

const app = (b: Installation) => b.nodes.find(n => n.tool === 'app');
const linked = (b: Installation) => b.links.some(([a,d]) => a === app(b)?.id && b.nodes.some(n => n.tool === 'db' && n.id === d));
const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const measure = (title: string, detail: string, done: ScriptedObjective['done'], intro?: StoryPage[]): ScriptedObjective =>
	({ id: title, title, detail, done, intro, cue: { kind: 'measure' } });
const final = (detail: string) => measure('Measure the change', detail, c => c.passed);
const setting = (key: string, value: string, detail: string, intro: StoryPage[], skip?: string): ScriptedObjective => ({
	id: value, title: 'Try ' + value, detail, intro: intro.length ? intro : undefined,
	done: ({ board }) => {
		const selected = app(board)?.settings[key];
		return selected === value || (skip !== undefined && selected === skip);
	},
	cue: { kind: 'inspect', station: app, point: 'policy:' + key },
});
function tutorial(opening: StoryPage[], objectives: ScriptedObjective[], debrief: string, last = false): GuidedScript {
	return {
		guideInspector: true, explainSuccess: true, opening, objectives, lesson: [...opening, ...objectives.flatMap(o => o.intro ?? [])],
		debrief: () => debrief, complete: last ? 'All four orders made pickup. Return to Scenarios.' : 'Open the result to continue at Comet Parcel.',
	};
}

const chain = [
	page('The last backpack', 'You’re the backend engineer at Comet Parcel. A hiking shop has hired your team to handle its orders. The pickup van is due any minute.',
		'Lina wants the last blue backpack for a weekend hike. A second shopper has just ordered the same bag. Only one can get it.'),
	page('Who gets the bag?', 'The warehouse sets the bag aside for the first order it can fill. That’s a [[reservation]]. Only then should the shop tell the van driver to collect it.',
		'The shipping job depends on the reservation succeeding. Engineers call that relationship a [[dependency]].'),
	page('Two workers at checkout', 'For each order, the shop’s Node.js app sends two jobs to a queue in RabbitMQ. One Celery worker can reserve the bag while the other tells the van driver to collect it.',
		'The shop chose [[Parallel]] so both workers could stay busy. But reserving takes 3 seconds and shipping takes just 1. Can a shipping job finish before anyone checks the shelf?'),
	{ title: 'What happens to Lina?', action: 'Next', paragraphs: [], example: {
		headers: ['Time','Worker A','Worker B'], rows: [['0 s','Reserve','Ship'],['1 s','Still checking','Finished'],['3 s','Reserved','Too late']],
		decision: 'A queue can deliver jobs in order even when workers finish them in reverse. Look for [[Reservation missing]] in the Shipment column.',
	} },
	{ ...page('Before the van leaves', 'Lina is order 1. Orders 2 and 3 are for other items in stock. Order 4 is the second request for the backpack.',
		'Ship orders 1 to 3 by [[8 seconds]]. Never ship before a reservation succeeds. Order 4 must stay behind.',
		'First, [[Measure]] the current checkout. Find order 1 under [[Order progress]]. Did the bag ship while the reservation was still pending?'), action: 'Test checkout' },
];
const chainChoice: StoryPage[] = [
	page('What about order 4?', 'With one job at a time, each pair takes 4 seconds. Only two fit before pickup. Order 4 can still trigger a shipment even after the warehouse says “Sold out.”'),
	{ title: 'Send the second job only on success', paragraphs: [
		'In a [[Celery chain]], the app specifies the next task in advance. The worker submits it only when the first task succeeds. Here an empty shelf fails the reservation.',
		'Different orders can run side by side. This works because the shop knows both steps at checkout.',
	], code: {
		caption: 'One order · pseudocode',
		text: 'reserve(order_id)\n  on success: ship(order_id)',
		takeaway: 'For order 4, the reservation fails. The worker never sends the shipping job.',
	}, action:'Next' },
	{ title:'Which job enters the queue?', paragraphs: ['Follow the reservation, then trace what happens if the bag is available.'], action:'Try a chain', diagram: {
		description: 'A reservation passes through RabbitMQ to a worker. Only a successful worker sends the next task back to RabbitMQ.',
		platforms: [{ x:0,y:0,width:480,height:128 }],
		nodes: [{id:'app',tool:'app',label:'Node.js',x:64,y:64},{id:'q',tool:'queue',label:'RabbitMQ',x:240,y:64},{id:'w',tool:'worker',label:'Celery',x:416,y:64}],
		routes: [{label:'Reserve',path:['app','q','w']},{label:'On success',path:['w','q'],labels:{q:'Ship job'}}],
	} },
];

const groups = [
	page('A call from Lina', 'The hiking shop has set aside Lina’s backpack. She calls Comet Parcel from the trail station. “Could you send it here instead of my house?”',
		'The clerk submits her new address and immediately asks for a shipping label. If the printer uses the old address, the bag will miss her hike.'),
	page('Why the chain ends here', 'At checkout we knew the next step in advance. Now the customer can edit an address at any time, and the clerk decides when to print. Neither action automatically triggers the other.',
		'This board follows those two requests at the label desk. Each update arrives first, but the printer could finish before the new address is saved.'),
	page('One line for each group', 'Making every label wait behind Lina’s address change could delay the whole van. The label desk uses a broker with a [[Grouped FIFO]] queue. Node.js gives each request a group, like a separate line at the counter.',
		'Here the queue waits for one job to finish before giving a worker the next job in that group. The other worker can take a job from another group.'),
	page('Which number should we use?', 'Every request has its own [[job ID]]. The update and the print request also carry the same [[order ID]] because both concern Lina’s purchase.',
		'The app uses Job ID to group messages today. That gives each request a line of its own.'),
	{ title:'One order, two jobs', paragraphs:[], action:'Next', example:{
		headers:['Job ID','Order ID','Work'], rows:[['1','1','Update · 3 s'],['2','1','Print · 1 s']],
		decision:'The clerk’s request arrives a quarter of a second after the update. Which address will be on the label?',
	} },
	{ ...page('Three parcels need labels', 'Two other customers have changed their addresses too. Print all three labels by [[8 seconds]] without using a single old address.',
		'First, [[Measure]] with Job ID. Look for [[Old address]] in the Label column for order 1. Which requests should wait for each other?'), action:'Test the labels' },
];
const byOrder: StoryPage[] = [{
	title:'Give each order its own line', action:'Try order IDs',
	paragraphs:['One group makes all customers wait for each other. Use the [[order ID]] as the [[ordering key]] so only related tasks wait. The broker preserves arrival order. It cannot fix a print request sent before the address change.'],
	about:{title:'Where is this used?',paragraphs:['Amazon SQS FIFO calls this a message group ID. Here each worker takes one message at a time and confirms it after processing. A real consumer receiving a batch must preserve the order within it.']},
	diagram:{
		description:'Each order’s update and print jobs go to the same group. Separate groups can run side by side.',
		platforms:[{x:0,y:96,width:128,height:128},{x:336,y:0,width:128,height:320}],
		nodes:[{id:'app',tool:'app',label:'Node.js',x:64,y:160},{id:'a',tool:'queue',art:'log',label:'Group 1',x:400,y:64},{id:'b',tool:'queue',art:'log',label:'Group 2',x:400,y:256}],
		routes:[{label:'Order 1',path:['app','a']},{label:'Order 2',path:['app','b']}],
	},
}];

const recovery = [
	page('A bigger job for Comet Parcel', 'Lina’s backpack reached the trail station. Now the hiking shop wants Comet Parcel to decide when a paid order is ready for the van.',
		'Until now, the shop handled payment separately. For the next van, you have four new orders, numbered 1 to 4. This time each shipment needs proof of both payment and stock.'),
	page('Two messages, either one first', 'The bank sends a payment confirmation. The warehouse sends a stock confirmation. Each sends just once and includes the order number.',
		'This board follows the [[dispatcher]], the part of Node.js that decides when to put a shipping job in RabbitMQ. The label desk still handles addresses separately.'),
	page('A checklist for each order', 'Putting messages in order can’t tell us whether we have both checks. The dispatcher matches the two messages by order number. That’s called [[correlation]].',
		'It keeps a checklist in [[memory]], the space a running program uses to remember things. This is fast and needs no extra equipment.'),
	{ title:'What does order 2 need?', paragraphs:[], action:'Next', example:{
		headers:['Time','Message','Action'], rows:[['2 s','Payment','Remember it'],['6 s','Stock','Ship if paid']],
		decision:'Order 3 gets stock first. The dispatcher needs a separate checklist for each order.',
	} },
	page('Maintenance during pickup', 'The team needs to restart Node.js for an update at [[5 seconds]]. RabbitMQ and both workers will stay online.',
		'Order 2’s payment arrives before the restart. Its stock confirmation arrives after. What will the new process remember?'),
	{ ...page('Four orders before pickup', 'Ship all four orders by [[11 seconds]], each with both confirmations.',
		'First, [[Measure]] the Healthy practice run. Watch orders 2 and 3 fill in their checklists. Choose [[Try the restart]] in the results and measure again with the same messages.'), action:'Watch the checklist' },
];
const durable: StoryPage[] = [
	page('Two parcels still waiting', 'When Node.js restarted, it lost the checklists in memory. Order 2 had already been paid for. Order 3 already had stock. Neither provider sends the missing confirmation again.',
		'What if we saved each check in a database outside Node.js? [[PostgreSQL]] can keep one row per order. The dispatcher can read that row even after it restarts.'),
	{
		title: 'What goes in the checklist?',
		paragraphs: ['The dispatcher uses the [[order ID]] on each message to update the same row in PostgreSQL. Store each confirmation separately because either one can arrive first.'],
		code: {
			caption: 'Example row · order 2 at 2 seconds',
			text: 'order_id = 2\npaid = true\nstock_confirmed = false',
			takeaway: 'Here [[false]] means we’re still waiting. At 6 seconds the warehouse confirms stock. If the payment survived the restart, both checks are now true.',
		},
		action: 'Next',
	},
	{
	title:'Where should the checklist live?', action:'Add storage',
	paragraphs:['Information that survives a restart is called [[durable state]]. Saving each check in PostgreSQL costs an extra $12/hr and adds 50 ms per update here.',
		'Memory was enough during healthy practice. For this pickup, connect the database and tell Node.js to use it. Can all four parcels still make the deadline?'],
	diagram:{
		description:'Memory lives inside the app. A database stores the checklist outside the restarting process.',
		platforms:[{x:0,y:0,width:480,height:128}],
		nodes:[{id:'in',tool:'fiber',label:'Payment',x:64,y:64},{id:'app',tool:'app',label:'Node.js',x:240,y:64},{id:'db',tool:'db',label:'PostgreSQL',x:416,y:64}],
		routes:[{label:'Memory',path:['in','app']},{label:'Durable',path:['in','app','db']}],
	},
}];

export const fulfillmentScripts: Record<string, GuidedScript> = {
	'task-chain': tutorial(chain, [
		measure('Measure checkout','Select Measure. Look for a shipment that beats its reservation.', c => 'Premature shipments' in c.metrics),
		setting('workflow','One at a time','Set [[Workflow]] to [[One at a time]] on Node.js. See what the second worker gives up.', [
			page('Make every job wait?', 'Parallel works for independent parcels. Here jobs can overtake each other. [[One at a time]] waits for each job to end, leaving the second worker idle. Will waiting alone keep the sold-out bag off the van?'),
		], 'Celery chain'),
		measure('Measure one worker','Select Measure. Check both the deadline and the sold-out item.', c => c.metrics['Premature shipments'] === 0 || app(c.board)?.settings.workflow === 'Celery chain'),
		setting('workflow','Celery chain','Set [[Workflow]] to [[Celery chain]] on Node.js so a failed reservation never triggers shipping.',chainChoice),
		final('Select Measure. Check that order 4 never ships.'),
	], 'Lina got the last backpack. All three available orders made pickup because the two workers could reserve different items together. Each Celery chain released its shipping job only on success, so order 4 never shipped.'),
	'keyed-order': tutorial(groups, [
		measure('Measure label printing','Select Measure. Compare job groups and old addresses.',c => 'Old addresses printed' in c.metrics),
		setting('groupBy','One group','Set [[Message group]] to [[One group]] in Node.js to prevent overlapping jobs.',[
			page('Keep every message in line?', 'A different group per job allows unrelated work to run freely, but also lets the print job race its update. One shared group prevents overlap. Test what happens when everyone shares it.'),
		],'Order ID'),
		measure('Measure one group','Select Measure. Are all three labels ready by pickup?',c => c.metrics['Old addresses printed'] === 0 || app(c.board)?.settings.groupBy === 'Order ID'),
		setting('groupBy','Order ID','Set [[Message group]] to [[Order ID]] on Node.js so other orders can proceed.',byOrder),
		final('Select Measure. Check the print times and addresses.'),
	], 'Lina’s label showed the trail station. Using the order ID put her update and print request in the same line. The other worker could handle another order at the same time, so all three correct labels made pickup.'),
	'order-recovery': tutorial(recovery, [
		measure('Measure the dispatcher','Select Measure. After Healthy practice, choose Try the restart and measure again. Watch orders 2 and 3.', c => 'Orders shipped by 11 s' in c.metrics),
		{ id:'add-db',title:'Add PostgreSQL',detail:'Build [[PostgreSQL]] to store confirmations outside Node.js.',intro:durable,done:c=>c.board.nodes.some(n=>n.tool==='db'),cue:{kind:'build',tool:'db'} },
		{ id:'connect-db',title:'Connect Node.js to PostgreSQL',detail:'Connect Node.js to PostgreSQL so it can write the checklist.',done:c=>linked(c.board),cue:{kind:'inspect',station:app,point:'destination'} },
		setting('tracking','PostgreSQL','Set [[Order progress]] to [[PostgreSQL]] in Node.js. A cable alone leaves the checklist in memory.',[]),
		final('Select Measure. Check both confirmations for each order after the restart.'),
	], 'After the restart, Node.js found order 2’s payment and order 3’s stock check in PostgreSQL. When their other confirmations arrived, both orders could ship. All four made pickup.',true),
};
