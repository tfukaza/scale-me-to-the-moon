import { campaign } from './campaign-brief';
import { recipeControl } from './workshop-design';

export const uploadCampaigns = {
	'buffer-admission': campaign({
		title: 'Did my entry arrive?',
		scene: 'You run submissions for the Frame Festival, an online exhibition. Ada sends a picture. The site stays silent while it makes a small preview for the judges. Ada is about to submit the same picture again.',
		path: 'Node.js receives the file. It can wait for the preview or send the work through RabbitMQ to a Celery worker. Ada just needs an [[acknowledgement]], a reply with a job ID she can use to check progress.',
		dataExample: {
			title: 'What does the ID promise?',
			paragraphs: ['Ada’s browser asks about her job as soon as the upload service returns an ID.'],
			code: {
				caption: 'Example status request and reply',
				text: 'GET /jobs/1\nQueued',
				takeaway: '[[GET]] asks the service to read a record. Queued means the service knows about job 1 and work is waiting. If the ID arrives before that record exists, the browser gets an unknown job error.',
			},
			action: 'Next',
		},
		promise: 'Give all four artists a valid job ID within 500 ms of the final byte. The first status check must work. Finish all four previews by 4.5 s.',
		compare: [
			'[[After completion]] can confirm a finished preview, but each preview takes a second. [[On first byte]] replies immediately, even while the file is still arriving.',
			'[[After enqueue]] waits for the file and the queue to accept the work. The artist still needs a later status check to see when the preview is ready.',
		],
		trial: {
			tool: 'app', field: recipeControl('buffer-admission', 'mode'), value: 'Before handoff',
			instruction: 'In Node.js, try [[On first byte]] under [[Ack timing]]. Can Ada use the ID as soon as she receives it?',
		},
		question: 'What must be true before Ada receives an ID? Compare the first status check with the time it takes to finish the preview.',
		finding: (c) => c.metrics['Unknown job IDs']
			? 'An artist asked about an ID the service could not yet find. When does the service record the job?'
			: 'Compare the 500 ms deadline with the time spent waiting for a preview. Which part of that wait does the artist need?',
		success: 'The artists could check their entries while the workers were still making previews. Acknowledging acceptance let the two tasks proceed independently.',
	}),
	'upload-status': campaign({
		title: 'Four judges open their dashboards',
		scene: 'Frame Festival has six entries on screen. Each of four judges wants to see every new preview as soon as it’s ready. While they wait, Mika and Sol try to upload two more entries.',
		path: 'Each dashboard repeatedly asks Node.js whether a job is done. That’s [[polling]]. Status checks and uploads share the same service, or [[API]]. This round needs a shared jobs table so the API can see the worker’s updates.',
		dataExample: {
			title: 'Where does a judge look?',
			paragraphs: ['The festival uses PostgreSQL for shared records. The job ID identifies one row through every stage of the work.'],
			code: {
				caption: 'Example row in jobs',
				text: 'job_id = 1\nfile   = Ada.png\nstatus = Running',
				takeaway: 'Node.js records the job and reads it for the judges. Celery updates its status to Completed. Which connections does each service need?',
			},
			action: 'Next',
		},
		promise: 'Acknowledge all eight uploads within 500 ms of the final byte. Keep every ID valid and finish by 8 s. Every judge must see each completion within 600 ms.',
		compare: [
			'A short [[Polling interval]] on Public fiber catches changes quickly but can crowd out uploads. A long interval frees the API but leaves judges waiting.',
			'Backing off means waiting longer between checks while a job is queued. That saves requests but can hide a quick finish. More Node.js capacity also helps, at a higher lease.',
		],
		question: 'Can you keep judges informed without delaying the last two artists? Compare status requests with the worst polling delay.',
		finding: (c) => c.metrics['Rejected uploads']
			? 'Mika and Sol share the API with four judges per job. How many status requests arrive while they upload?'
			: 'Can Celery update the same record that Node.js reads? Check the time between a completion and the last judge seeing it.',
		success: 'Workers updated the shared records and the judges saw those changes promptly. Enough API capacity remained to admit the two later uploads.',
	}),
	'async-receipt': campaign({
		title: 'The festival opens its video category',
		scene: 'Three Frame Festival artists send videos at once. A fourth loses the connection partway through Retake.mov. Their upload app always starts over, so any pieces left behind will go unused.',
		path: 'Judges still follow preview jobs. Now Node.js also has just 8 MiB of temporary memory for incoming file data. Even the smallest complete video is 12 MiB. A [[MiB]] is a unit of data size.',
		promise: 'Acknowledge the three complete videos within 500 ms of the final byte. Keep their IDs valid, finish by 6 s and show completion within 600 ms. Stay within 8 MiB. Leave no partial data or accepted job for Retake.mov.',
		compare: [
			'[[Buffer entire request]] keeps the file in memory until it arrives. [[Stream to storage]] writes 2 MiB pieces as they come in. It frees memory sooner but creates more storage writes.',
			'Keeping partial data helps a client that can resume. Deleting it saves space when the next attempt starts from zero.',
		],
		question: 'Where does each piece wait while the next arrives? What should happen to the first 6 MiB of Retake.mov when the connection drops?',
		finding: (c) => c.metrics['Orphaned upload data (MiB)']
			? 'Retake.mov stopped after 6 MiB. Which pieces will a fresh upload reuse?'
			: 'Check peak memory as the videos overlap, then compare the accepted jobs with the files that arrived in full.',
		success: 'Writing pieces to storage limited memory use during the overlap. The three finished files got previews and the abandoned transfer left no data behind.',
	}),
};
