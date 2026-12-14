// Public market (New Grad): a gateway that only lets public routes in, then authorization that checks ownership
// where the edit is saved. Written to the quality bar in docs/game/curriculum.md.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';
import { recipeControl } from './workshop-design';

const backToBoard = 'Back to the board';
const filterKey = recipeControl('firewall-rules', 'filter');
const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const first = (tool: Tool) => (board: Installation): Installed | undefined => tools(board, tool)[0];
const gateway = first('gateway'), app = first('app'), db = first('db'), fiber = first('fiber');
const filtered = (board: Installation) => tools(board, 'gateway').some(node => node.settings[filterKey] === 'Public routes only');
const backDoor = (board: Installation) =>
	board.links.some(([from, to]) => tools(board, 'fiber').some(f => f.id === from) && tools(board, 'app').some(a => a.id === to));
const appListensPublicOnly = (board: Installation) => tools(board, 'app').every(node => node.settings.marketRoutes === 'Catalog and listings');
const writeRule = (board: Installation) => app(board)?.settings.write ?? 'Anyone';
const readRule = (board: Installation) => app(board)?.settings.read ?? 'Anyone';
const ownershipCheck = (board: Installation) => db(board)?.settings.ownershipCheck ?? 'At admission';
const measured = (metric: string) => (context: GuideContext) => context.metrics[metric] !== undefined;

const opening: StoryPage[] = [
	{
		title: 'The night before launch',
		paragraphs: [
			'You’re a backend engineer at Copernicus Market, an online marketplace where independent sellers open their own shops.',
			'Ada makes pottery. She’s sent your team a photo and a price for her Moon mug. Tomorrow, anyone will be able to browse the catalog and find it without signing in.',
		],
		action: 'Next',
	},
	{
		title: 'How Ada gets paid',
		paragraphs: [
			'When someone buys a mug, the market collects the payment. The finance team uses a private page to see how much the market owes Ada and every other seller.',
			'Until now, staff used one internal app to prepare the catalog and manage payouts. Tomorrow we’re opening the catalog to the internet.',
		],
		action: 'Next',
	},
	{
		title: 'A question from finance',
		paragraphs: [
			'“I don’t see a link to payouts in the shop. What happens if I type the address into my browser?”',
			'A guest can ask the server for a page just by typing its address. Hiding the link won’t stop the request. The same [[Node.js]] app answers requests for the catalog at /catalog and for the finance team’s page at /staff/payouts.',
		],
		action: 'Next',
	},
	{
		title: 'Two ways into the shop',
		paragraphs: [
			'To protect the payouts page, your team put a server running [[NGINX]] between the internet and Node.js. A server that receives requests and forwards them to an app is called a [[reverse proxy]]. Here it acts as the shop’s gateway.',
			'During launch setup, the team also connected Node.js directly to the internet for testing. Both connections are still live on your test board.',
		],
		action: 'Next',
	},
	{
		title: 'Can the gateway see both requests?',
		paragraphs: [],
		example: {
			headers: ['A guest asks for payouts', 'Who sees the request first?'],
			rows: [
				['Through the gateway', 'NGINX'],
				['Directly to the app', 'Node.js'],
			],
			decision: 'NGINX can refuse a request before it reaches the app. What happens when the guest uses the other connection?',
		},
		action: 'Next',
	},
	{
		title: 'Before the catalog goes live',
		paragraphs: [
			'Guests must be able to browse [[/catalog]] through every public connection you keep. No guest should see [[/staff/payouts]] through any of them.',
			'Follow the two cables from [[Public fiber]], then select [[Measure]] to test both addresses as a guest.',
		],
		action: 'Trace the connections',
	},
];

const rehearsal: StoryPage = {
	title: 'Measure opening day',
	paragraphs: [
		'The test browser visits /catalog and /staff/payouts as a guest through each connection. In the results, [[200]] means the page loaded and [[403]] means access was refused.',
		'The catalog must load everywhere. The payouts page must never reach a guest.',
	],
	action: 'Back to the board',
};

const leaked: StoryPage[] = [
	{
		title: 'Payouts on the open internet',
		paragraphs: [
			'The catalog loaded, but so did /staff/payouts. Any guest who guessed the address could see every seller’s earnings.',
			'NGINX currently forwards every request. Node.js serves the report whether the guest comes through NGINX or connects directly.',
		],
		action: 'How do I stop it?',
	},
	{
		title: 'Which pages should NGINX forward?',
		paragraphs: ['An [[HTTP route]] tells the server how to handle a request for a path such as /catalog. Which paths do guests need?'],
		lists: [
			{
				heading: 'Allow only public routes at NGINX',
				tone: 'good',
				items: [
					'An [[allowlist]] names the paths to forward. Here NGINX forwards /catalog and /listings and refuses the rest',
					'NGINX rejects new staff pages by default because they are absent from the list',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'Every new public page has to be added to the list, or guests cannot reach it',
				],
			},
			{
				heading: 'Not a fit',
				items: [
					'A blocklist of known staff paths is easy to forget to update when someone adds a new one',
					'Keeping the address secret is not protection. Paths leak through links, logs and guesses',
				],
			},
		],
		action: 'Allow public routes only',
	},
];

const sideEntrance: StoryPage[] = [
	{
		title: 'A side entrance',
		paragraphs: [
			'Better, but one staff request still got through.',
			'Look at the two cables on [[Public fiber]]. One goes to NGINX. The other goes straight to Node.js, left over from testing. Requests on that cable never pass NGINX, so its rule never sees them.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Close it, or lock it',
		paragraphs: ['How should we protect the payouts page on the direct connection?'],
		lists: [
			{
				heading: 'Remove the direct cable',
				tone: 'good',
				items: [
					'Every visitor has to come through NGINX, so one rule covers everyone',
					'Fewer ways in means fewer places to get wrong',
				],
			},
			{
				heading: 'Also lock the app',
				items: [
					'Node.js can serve only the catalog and listings on its public side, and keep staff pages for the staff dashboard',
					'With this second layer of protection, a new entrance still leads to an app that refuses staff requests from guests. That’s [[defense in depth]]',
					'The two sets of rules must stay in sync',
				],
			},
		],
		action: 'Close the side entrance',
	},
];

function coachEntrance({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const leaks = metrics['Staff requests leaked'] ?? 0, catalog = metrics['Public paths returning the catalog (%)'] ?? 0;
	if (catalog < 100) return [{
		title: 'Not quite: guests could not load the catalog',
		paragraphs: ['Some way into the market no longer reaches Node.js. Check that Public fiber connects to NGINX and NGINX connects to Node.js.'],
		action: backToBoard,
	}];
	if (!leaks) return;
	if (!filtered(board)) return leaked.slice(0, 1).map(page => ({ ...page, title: 'Not quite: payouts on the open internet', action: backToBoard }));
	if (backDoor(board)) return sideEntrance.slice(0, 1).map(page => ({ ...page, title: 'Not quite: a side entrance', action: backToBoard }));
}

const appOpening: StoryPage[] = [
	{
		title: 'The Moon mug changes hands',
		paragraphs: [
			'Copernicus Market is live. Guests can browse the online shops, and the finance team’s payouts page stays private.',
			'Ada wants to spend more time making pottery. Bo, another seller, is taking over online sales of her Moon mug. The market lets Ada transfer the existing product page, called a [[listing]], so customers can keep using the same link.',
		],
		action: 'Next',
	},
	{
		title: 'Bo’s first support ticket',
		paragraphs: [
			'“I took over the listing this morning. A customer just sent me a screenshot that says ‘Withdrawn by Ada’. How could Ada change my page?”',
			'Just before the handover, Ada tried to take the mug off sale while she counted stock. Her request was still waiting when the market saved the transfer to Bo.',
		],
		action: 'Next',
	},
	{
		title: 'Who can change the listing?',
		paragraphs: [
			'Could the gateway stop Ada’s edit? Both sellers use the same page. Blocking that address would stop Bo too.',
			'Signing in tells the app who sent the edit. That’s [[authentication]]. Deciding whether that person may change this listing is [[authorization]]. Only the current owner may edit it.',
		],
		action: 'Next',
	},
	{
		title: 'What changes in storage?',
		paragraphs: [
			'Node.js receives edits. The market stores each listing in one row in [[PostgreSQL]]. Its [[primary key]] identifies that listing even when its owner or title changes.',
		],
		code: {
			caption: 'Example row in listings · before transfer',
			text: "listing_id = 'mug'\nowner_id   = 'ada'\ntitle      = 'Moon mug'",
			takeaway: 'After the transfer, [[owner_id]] holds Bo’s ID. The [[listing_id]] stays the same, so the old link still opens the same mug.',
		},
		action: 'Next',
	},
	{
		title: 'One edit, two different owners',
		paragraphs: [],
		example: {
			headers: ['Event', 'Listing owner'],
			rows: [
				['Ada asks to withdraw the mug', 'Ada'],
				['The transfer is saved', 'Bo'],
				['Ada’s edit reaches the database', 'Bo'],
			],
			decision: 'Would checking the owner only when the request arrives have prevented Bo’s problem?',
		},
		action: 'Next',
	},
	{
		title: 'Replay the handover',
		paragraphs: [
			'Reject Ada’s late edit. A guest should still see “Moon mug”. When Bo renames it “Blue moon mug”, the next guest should see that new title.',
			'Keep the catalog public and payouts private. Select [[Measure]] to see which edits the current design saves.',
		],
		action: 'Inspect the listing',
	},
];

const appRehearsal: StoryPage = {
	title: 'Follow the two edits',
	paragraphs: [
		'In the replay, [[PATCH]] means a request to change the listing. Compare Ada’s request with Bo’s. Which title does a guest see after each edit?',
	],
	action: 'Back to the board',
};

const anyone: StoryPage[] = [
	{
		title: 'Anyone can edit anything',
		paragraphs: [
			'The first guest saw “Withdrawn by Ada” on Bo’s listing.',
			'[[Write permission]] is set to [[Anyone]]. The app accepts edits without checking who owns the listing. Which rule would let Bo edit his own page while protecting other sellers’ pages?',
		],
		action: 'Who should be allowed?',
	},
	{
		title: 'Who can edit a listing?',
		paragraphs: ['Write permission decides who may change a listing.'],
		lists: [
			{
				heading: 'Listing owner',
				tone: 'good',
				items: [
					'Node.js compares the signed-in seller with the listing’s owner, stored in PostgreSQL',
					'Ada can edit Ada’s listings, and only those',
				],
			},
			{
				heading: 'Not a fit',
				items: [
					'[[Merchants]] checks whether the person is a seller. Ada and Bo both qualify, even after the transfer',
					'[[Nobody]] freezes all edits. Bo would lose the ability to rename his own mug',
				],
			},
		],
		action: 'Only the owner',
	},
];

const stale: StoryPage[] = [
	{
		title: 'A check that went out of date',
		paragraphs: [
			'Node.js checked Ada’s permission when her request arrived. She still owned the listing, so the check passed. By the time PostgreSQL saved her edit, Bo was the owner.',
			'The answer changed between checking permission and using it. Engineers call this a [[time-of-check to time-of-use race]]. It can happen even when both sellers follow the rules.',
		],
		action: 'How can we prevent it?',
	},
	{
		title: 'Check where the edit is saved',
		paragraphs: [
			'PostgreSQL can check the owner as part of the update. Ada’s request then means “withdraw the mug only if Ada still owns this listing.”',
			'[[When the request arrives]] can turn away a stranger early. [[In the database write]] makes the seller wait for the database but catches ownership changes up to the moment the database saves the edit, called the [[commit]].',
		],
		action: 'See the update',
	},
	{
		title: 'Which row can Ada change?',
		paragraphs: [
			'Here’s a simplified [[SQL]] statement, an instruction for the database. The app gets the seller ID from Ada’s signed-in account. Both conditions after [[WHERE]] must hold.',
		],
		code: {
			caption: 'Example SQL · Ada’s delayed edit',
			text: "UPDATE listings\nSET title = 'Withdrawn by Ada'\nWHERE listing_id = 'mug'\n  AND owner_id = 'ada';",
			takeaway: 'The listing ID matches, but the owner is now Bo. No row matches both conditions, so the database leaves the title alone.',
		},
		action: 'Check in the write',
	},
];

function coachTransfer({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const reads = metrics['Correct listing reads (%)'] ?? 0, stalePast = metrics['Former owner edits saved'] ?? 0;
	const bo = metrics['New owner edits saved (%)'] ?? 0, leaks = metrics['Staff requests leaked'] ?? 0;
	if (leaks) return [{
		title: 'Not quite: payouts leaked again',
		paragraphs: ['A guest reached /staff/payouts. Keep NGINX on public routes only and the side entrance closed, as in the last goal.'],
		action: backToBoard,
	}];
	if (readRule(board) !== 'Anyone' && reads < 100) return [{
		title: 'Not quite: guests could not browse',
		paragraphs: [
			'Read permission is ' + readRule(board) + ', so guests who are not signed in were turned away from the listing.',
			'Browsing is public. Set Read permission back to Anyone, and protect edits with Write permission instead.',
		],
		action: backToBoard,
	}];
	if (bo < 100) return [{
		title: 'Not quite: Bo could not edit his listing',
		paragraphs: ['Write permission is ' + writeRule(board) + ', which also refused the new owner. Set Write permission to Listing owner.'],
		action: backToBoard,
	}];
	if (!stalePast) return;
	if (writeRule(board) !== 'Listing owner') return anyone.slice(0, 1).map(page => ({
		...page, title: 'Not quite: anyone can edit anything', action: backToBoard,
		paragraphs: writeRule(board) === 'Anyone' ? page.paragraphs : [
			'Ada’s edit went through. With [[Merchants]], any signed-in seller can edit the listing. Ada is still a seller even after the transfer.',
			'Set Write permission to Listing owner.',
		],
	}));
	if (ownershipCheck(board) !== 'At commit') return stale.slice(0, 1).map(page => ({ ...page, title: 'Not quite: a check that went out of date', action: backToBoard }));
}

export const marketScripts: Readonly<Record<string, GuidedScript>> = {
	'firewall-rules': {
		guideInspector: true, explainSuccess: true,
		opening,
		lesson: [...opening, rehearsal, ...leaked, ...sideEntrance],
		complete: 'The catalog is open and payouts stay private. Continue through the result to Bo’s support ticket.',
		coach: coachEntrance,
		debrief: ({ board }) => backDoor(board)
			? 'Guests could still reach Node.js directly, but the app served only public pages. The catalog loaded on both connections and neither exposed seller earnings.'
			: appListensPublicOnly(board)
				? 'Guests now go through NGINX. Node.js also limits its public pages, so restoring a direct connection would still leave the payouts page private.'
				: 'Every guest request now passes through NGINX. It forwards the catalog request and refuses the payouts request, even if a guest knows the exact address.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Which cable from Public fiber reaches Node.js without passing through NGINX?',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Measure opening day',
				detail: 'Select Measure. A guest asks for the catalog and the sellers’ payout report through each connection.',
				done: measured('Staff requests leaked'),
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'filter',
				title: 'Allow only public routes',
				detail: 'Open NGINX and set Allowed HTTP routes to Public routes only.',
				done: ({ board }) => filtered(board),
				cue: { kind: 'inspect', station: gateway, point: 'policy:' + filterKey },
				intro: leaked,
			},
			{
				id: 'filtered-run',
				title: 'Measure again',
				detail: 'Select Measure. Check whether any staff request still gets through.',
				done: context => (context.metrics['Staff requests leaked'] ?? 2) < 2,
				cue: { kind: 'measure' },
			},
			{
				id: 'side-entrance',
				title: 'Close the side entrance',
				detail: 'Open Public fiber and disconnect Public fiber → Node.js, so every visitor comes through NGINX.',
				done: ({ board }) => !backDoor(board) || appListensPublicOnly(board),
				cue: { kind: 'inspect', station: fiber, point: 'disconnect:app' },
				intro: sideEntrance,
			},
			{
				id: 'measure',
				title: 'Measure opening day',
				detail: 'Select Measure. The catalog must load on every way in, and no guest may reach /staff/payouts.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'market-day-policy': {
		guideInspector: true,
		opening: appOpening,
		lesson: [...appOpening, appRehearsal, ...anyone, ...stale],
		complete: 'Only the current owner can edit the listing, even during a handover. Return to Scenarios.',
		coach: coachTransfer,
		debrief: () => 'PostgreSQL checked who owned the listing as it saved each edit. Bo already owned it, so Ada’s update changed nothing. Guests saw “Moon mug” until Bo renamed it “Blue moon mug”.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Replay the handover',
				detail: 'Select Measure. Check what guests see after Ada’s edit and again after Bo’s.',
				done: measured('Former owner edits saved'),
				cue: { kind: 'measure' },
				intro: [appRehearsal],
			},
			{
				id: 'owner',
				title: 'Only the owner edits',
				detail: 'Open Node.js and set Write permission to Listing owner. Leave Read permission at Anyone so guests can browse.',
				done: ({ board }) => writeRule(board) === 'Listing owner',
				cue: { kind: 'inspect', station: app, point: 'policy:write' },
				intro: anyone,
			},
			{
				id: 'owner-run',
				title: 'Replay again',
				detail: 'Select Measure. Does the new rule reject Ada’s late edit?',
				done: ({ measured }) => !!measured && writeRule(measured) === 'Listing owner',
				cue: { kind: 'measure' },
			},
			{
				id: 'commit',
				title: 'Check in the write',
				detail: 'Open PostgreSQL and set Check listing owner to In the database write.',
				done: ({ board }) => ownershipCheck(board) === 'At commit',
				cue: { kind: 'inspect', station: db, point: 'policy:ownershipCheck' },
				intro: stale,
			},
			{
				id: 'measure',
				title: 'Replay the handover',
				detail: 'Select Measure. Check that only Bo’s edit is saved and guests see the right title each time.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
