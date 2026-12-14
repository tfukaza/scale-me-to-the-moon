export interface TechnologyPrimer {
	name: string;
	description: string;
	decision: string;
}

const primers = {
	uploads: {
		name: 'API and queue acknowledgements',
		description: 'Node.js receives the file and publishes a job to RabbitMQ. A publisher confirm travels back from RabbitMQ to Node.js. A Celery worker takes the message and generates the preview.',
		decision: 'A consumer ack tells RabbitMQ it can remove the delivery. The HTTP acknowledgement (ack) goes from Node.js to the artist. Your decision is when to send that response. Neither queue signal tells the artist the preview is ready.',
	},
	stores: {
		name: 'PostgreSQL and MongoDB',
		description: 'PostgreSQL stores rows in tables. A post can refer to an author by key and read the current profile through a join. MongoDB stores documents. A post document can reference an author document or carry its own copy of the name.',
		decision: 'An index on author and publication order helps both stores find recent posts. Maintaining the index adds work at publication. Copying the name saves a lookup but changes what a rename has to update.',
	},
	jobs: {
		name: 'RabbitMQ and Celery',
		description: 'RabbitMQ holds messages for consumers. Celery workers take jobs and run application code. A broker acknowledgement tells the broker it may retire a delivery. An HTTP receipt tells the customer which job they can look up. Those events can happen at different times.',
		decision: 'A queued message can refer to a file after its complete body has been staged. On redelivery, a different worker can receive the same operation. The destination needs a stable operation key to recognize an effect that already committed.',
	},
	render: {
		name: 'Render farms and shared nodes',
		description: 'A render farm is a pool of machines that turn a film’s scenes into frames. Every node can take any job, but a job holds its node until it ends: a render cannot be paused halfway. Queues decide which nodes take which jobs.',
		decision: 'A reservation protects preview capacity. Lending an idle reserved slot gives a reader a turn. An earlier rush can arrive while every reserved slot is still busy, even with exactly the same number of readers.',
	},
	bids: {
		name: 'PostgreSQL conditional writes',
		description: 'As in Last seat, the database checks the current record at commit. Here the problem is how many competing bids reach that check before the bell.',
		decision: 'Ordering bids by lot changes how many handlers contend and how long unrelated lots wait. A closing-time promise also needs an authoritative decision point. Arrival at the API and application of the write can straddle the bell.',
	},
} satisfies Record<string, TechnologyPrimer>;

const chapterPrimers: Readonly<Record<string, keyof typeof primers>> = {
	'blog-data': 'stores',
	byline: 'stores',
	'upload-intake': 'uploads', 'worker-recovery': 'jobs',
	'render-farm': 'render', 'auction-night': 'bids',
};

export function labPrimer(chapter: string) {
	const key = chapterPrimers[chapter];
	return key && { key, ...primers[key] };
}
