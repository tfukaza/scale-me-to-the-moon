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
		title: 'Copernicus Market',
		paragraphs: [
			'You are the new backend engineer at Copernicus Market, an online market where small merchants each run a stall: a page of listings they can edit. Anyone can browse.',
			'The market opens to the public tomorrow. Its Node.js app serves the public pages, like the catalog at /catalog. It also serves staff pages, like /staff/payouts, which lists how much money each merchant is owed. Those are only meant for the staff dashboard.',
			'PostgreSQL stores the listings. In front of Node.js sits NGINX.',
		],
		action: 'What does NGINX do?',
	},
	{
		title: 'The front door',
		paragraphs: [
			'NGINX is a web server that is often used as a gateway, also called a reverse proxy. It sits at the edge of your system and receives requests from the internet first. Then it forwards each one to the app behind it.',
			'Because every request passes through it, a gateway is a natural place for rules about what may come in. It reads each request’s path, like /catalog or /staff/payouts, and can refuse it before your app ever sees it.',
		],
		lists: [
			{
				heading: 'Why teams put a gateway in front',
				tone: 'good',
				items: [
					'One place to decide which requests are allowed in',
					'Refused requests never use your app’s time',
					'It can also spread traffic across several apps, which comes up in later levels',
				],
			},
			{
				heading: 'What it cannot do',
				tone: 'bad',
				items: [
					'It only sees requests that actually pass through it',
					'It knows the path, not your data. It cannot tell whose listing an edit is for',
				],
			},
		],
		action: 'Take a look',
	},
];

const rehearsal: StoryPage = {
	title: 'Rehearse opening day',
	paragraphs: [
		'Measure plays a curious guest. Through every way into the market from the internet, the guest asks for the catalog, then tries /staff/payouts.',
		'The catalog must load everywhere. The payouts page must never reach a guest.',
	],
	action: 'Run the rehearsal',
};

const leaked: StoryPage[] = [
	{
		title: 'Payouts on the open internet',
		paragraphs: [
			'The catalog loaded, but so did /staff/payouts. Any guest who guessed the address could see every merchant’s earnings.',
			'NGINX is set to forward everything, so it passed the staff request straight to Node.js, and Node.js answered it.',
		],
		action: 'How do I stop it?',
	},
	{
		title: 'Your options',
		paragraphs: ['The public needs a few paths. Everything else should stay out.'],
		lists: [
			{
				heading: 'Allow only public routes at NGINX',
				tone: 'good',
				items: [
					'An allowlist: NGINX forwards /catalog and /listings and refuses every other path',
					'New staff pages stay private by default, because they are not on the list',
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
			'Look at Public fiber: it has two cables. One goes to NGINX. The other goes straight to Node.js, left over from before NGINX was installed. Requests on that cable never pass NGINX, so its rule never sees them.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Close it, or lock it',
		paragraphs: ['A rule at the front door only protects the people who use the front door.'],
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
					'This is defense in depth: if someone adds another entrance later, the staff pages are still safe',
					'The catch: the rule now lives in two places that have to agree',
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
		title: 'Sabotage',
		paragraphs: [
			'Opening day went well. Merchants edit their stalls by sending PATCH /listings requests to the market. Then a security alert comes in.',
			'This morning Ada sold her Moon mug listing to Bo. From that moment it belongs to Bo, and Ada has no right to change it. But Ada regretted the sale. She sent a request to withdraw the listing a split second before the sale was saved, so it reached the database just after.',
			'The market accepted it, and Bo’s brand-new listing disappeared. That was an attack: a request changed a listing its sender had no right to touch, and nothing in the market stopped it.',
		],
		action: 'How do I stop it?',
	},
	{
		title: 'Who are you, and what may you do?',
		paragraphs: [
			'Two different questions guard every request.',
			'Authentication asks who you are. Signing in proves you are Ada. Authorization asks what you may do. Ada may edit her own listings, and nobody else’s, so after the sale she may not edit the mug.',
			'Ada’s attack passed authentication, because she really is Ada. It should have failed authorization. NGINX cannot help here: it sees PATCH /listings/mug, but it does not know who owns the mug. Only the app and the database know that.',
		],
		action: 'Take a look',
	},
];

const appRehearsal: StoryPage = {
	title: 'Replay the attack',
	paragraphs: [
		'Measure replays the morning. Ada sends her withdraw request while she still owns the mug. The sale to Bo is saved. Then Ada’s request reaches the database, Bo edits his new listing, and guests browse in between.',
		'Ada’s sabotage must be refused, Bo’s edit must be saved, and guests must always see the right version.',
	],
	action: 'Run the replay',
};

const anyone: StoryPage[] = [
	{
		title: 'Anyone can edit anything',
		paragraphs: [
			'The attack worked, and the guests saw a withdrawn listing.',
			'Ada did not even need her clever timing. The app’s write permission is Anyone: Node.js never asks who is editing, so any request from anyone on the internet could change any listing. A hacker without an account could have done the same.',
		],
		action: 'Who should be allowed?',
	},
	{
		title: 'Your options',
		paragraphs: ['Write permission decides who may change a listing.'],
		lists: [
			{
				heading: 'Listing owner',
				tone: 'good',
				items: [
					'Node.js compares the signed-in merchant with the listing’s owner, stored in PostgreSQL',
					'Ada can edit Ada’s listings, and only those',
				],
			},
			{
				heading: 'Not a fit',
				items: [
					'Signed-in users or Merchants only check authentication. Bo could edit Ada’s stall just by having an account',
					'Nobody blocks Ada, but also Bo',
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
			'Strangers are locked out now, but Ada’s attack still worked.',
			'Node.js checked ownership when Ada’s request arrived, and at that moment she did own the mug, so the check passed. Then the sale to Bo was saved. When Ada’s request finally reached PostgreSQL, nobody checked again.',
			'This is a race: the answer to “who owns it?” changed between the check and the write. Attackers exploit gaps like this on purpose, by timing their requests.',
			'Races like this are some of the most delicate security bugs in backend work. They hide in code that looks correct, and they only show up when two things happen at almost the same moment. You do not need to master them yet. This is here as a reminder that security is part of designing a backend, not something added at the end. Later levels come back to it in depth.',
		],
		action: 'How do I close the gap?',
	},
	{
		title: 'Check where the edit is saved',
		paragraphs: ['The only moment the answer cannot change is the moment the database saves the edit.'],
		lists: [
			{
				heading: 'Check ownership in the write',
				tone: 'good',
				items: [
					'PostgreSQL saves the edit only if Ada is still the owner, as part of the same statement: UPDATE listings … WHERE id = mug AND owner = Ada',
					'If the mug has changed hands, no row matches, nothing is saved, and Ada gets a “forbidden” reply',
					'The check and the change happen together, so nothing can slip in between',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'The sender only learns their edit was refused once it reaches the database',
					'Keep the early check too: it turns away most bad requests cheaply',
				],
			},
		],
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
			'Ada’s attack worked. Write permission is ' + writeRule(board) + ', which only checks that the editor is signed in, not that they own this listing.',
			'Set Write permission to Listing owner.',
		],
	}));
	if (ownershipCheck(board) !== 'At commit') return stale.slice(0, 1).map(page => ({ ...page, title: 'Not quite: a check that went out of date', action: backToBoard }));
}

export const marketScripts: Readonly<Record<string, GuidedScript>> = {
	'firewall-rules': {
		opening,
		lesson: [...opening, rehearsal, ...leaked, ...sideEntrance],
		complete: 'The market is open and the staff pages stay private. Select Next goal in the result for the merchants’ first support ticket.',
		coach: coachEntrance,
		debrief: ({ board }) => backDoor(board)
			? 'The side entrance is still there, but Node.js only serves public pages on it, so it is safe. Most teams would still remove it: every extra way in is one more thing to keep right.'
			: appListensPublicOnly(board)
				? 'Every visitor now comes through NGINX, and Node.js only serves public pages too. Two locks for the price of one setting.'
				: 'Every visitor now comes through NGINX, so one allowlist protects the whole market.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Follow the cables out of Public fiber. Notice it has two.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Rehearse opening day',
				detail: 'Select Measure. A guest tries the catalog and the staff payouts page through every way in.',
				done: measured('Staff requests leaked'),
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'filter',
				title: 'Allow only public routes',
				detail: 'Open NGINX and set Inbound policy to Public routes only.',
				done: ({ board }) => filtered(board),
				cue: { kind: 'inspect', station: gateway, point: 'policy:' + filterKey },
				intro: leaked,
			},
			{
				id: 'filtered-run',
				title: 'Rehearse again',
				detail: 'Select Measure. Check whether any staff request still gets through.',
				done: context => (context.metrics['Staff requests leaked'] ?? 2) < 2,
				cue: { kind: 'measure' },
			},
			{
				id: 'side-entrance',
				title: 'Close the side entrance',
				detail: 'Open Public fiber and disconnect Public fiber → Node.js, so every visitor comes through NGINX.',
				done: ({ board }) => !backDoor(board) || appListensPublicOnly(board),
				cue: { kind: 'inspect', station: fiber, point: 'connections' },
				intro: sideEntrance,
			},
			{
				id: 'measure',
				title: 'Rehearse opening day',
				detail: 'Select Measure. The catalog must load on every way in, and no guest may reach /staff/payouts.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'market-day-policy': {
		opening: appOpening,
		lesson: [...appOpening, appRehearsal, ...anyone, ...stale],
		complete: 'Only the current owner can edit a listing, even mid-sale. Security comes back in later levels. Head back to Scenarios for your next job.',
		coach: coachTransfer,
		debrief: () => 'Ada’s attack passed the early check and was refused when PostgreSQL saved it, because by then the mug was Bo’s. Checking in the same step as the write leaves no gap for a well-timed request. Timing attacks are an advanced topic, and later levels explore them further. For now, remember that who may change data is a design decision, just like how fast it loads.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Replay the attack',
				detail: 'Select Measure to replay Ada’s attack against the market as it is.',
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
				detail: 'Select Measure. See whether Ada’s attack is refused now.',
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
				title: 'Replay the attack',
				detail: 'Select Measure. Ada’s attack refused, Bo’s edit saved, guests always see the current listing.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
