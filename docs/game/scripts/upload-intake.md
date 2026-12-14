# Upload intake

## Design challenge

Can Ada leave before her preview finishes? Compare the time to acknowledge her upload with the first status response. Keep the record visible when a video is interrupted.

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

Festival artists need a quick acknowledgement. Help judges track previews without flooding the API, then handle large videos and dropped connections.

A fast ID is useful only if judges can look it up. Keep that promise while video uploads overlap and one artist disconnects.

## Goal 1 · Did my entry arrive?

You run submissions for the Frame Festival, an online exhibition. Ada sends a picture. The site stays silent while it makes a small preview for the judges. Ada is about to submit the same picture again.

Node.js receives the file. It can wait for the preview or send the work through RabbitMQ to a Celery worker. Ada just needs an **acknowledgement**, a reply with a job ID she can use to check progress.

Ada’s browser asks about her job as soon as the upload service returns an ID.

Example status request and reply

```
GET /jobs/1
Queued
```

**GET** asks the service to read a record. Queued means the service knows about job 1 and work is waiting. If the ID arrives before that record exists, the browser gets an unknown job error.

Give all four artists a valid job ID within 500 ms of the final byte. The first status check must work. Finish all four previews by 4.5 s.

**After completion** can confirm a finished preview, but each preview takes a second. **On first byte** replies immediately, even while the file is still arriving.

**After enqueue** waits for the file and the queue to accept the work. The artist still needs a later status check to see when the preview is ready.

What must be true before Ada receives an ID? Compare the first status check with the time it takes to finish the preview.

## Goal 2 · Four judges open their dashboards

Frame Festival has six entries on screen. While four judges watch for new previews, Mika and Sol try to upload two more entries.

Each dashboard repeatedly asks Node.js whether a job is done. That’s **polling**. Status checks and uploads share the same service, or **API**. This round needs a shared jobs table so the API can see the worker’s updates.

Each job keeps the same PostgreSQL row from upload to completion.

Example row in jobs

```
job_id = 1
file   = Ada.png
status = Running
```

Node.js records the job and reads it for the judges. Celery updates its status to Completed. Which connections does each service need?

Acknowledge all eight uploads within 500 ms of the final byte. Keep every ID valid and finish by 8 s. Every judge must see each completion within 600 ms.

A short **Polling interval** on Public fiber catches changes quickly but can crowd out uploads. A long interval frees the API but leaves judges waiting.

Backing off means waiting longer between checks while a job is queued. That saves requests but can hide a quick finish. More Node.js capacity also helps, at a higher lease.

Can you keep judges informed without delaying the last two artists? Compare status requests with the worst polling delay.

## Goal 3 · The festival opens its video category

Three Frame Festival artists send videos at once. A fourth loses the connection partway through Retake.mov. Their upload app always starts over, so any pieces left behind will go unused.

Judges still follow preview jobs. Now Node.js also has just 8 MiB of temporary memory for incoming file data. Even the smallest complete video is 12 MiB. One **MiB** is 1,048,576 bytes.

Acknowledge the three complete videos within 500 ms of the final byte. Keep their IDs valid, finish by 6 s and show completion within 600 ms. Stay within 8 MiB. Leave no partial data or accepted job for Retake.mov.

**Buffer entire request** keeps the file in memory until it arrives. **Stream to storage** writes 2 MiB pieces as they come in. It frees memory sooner but creates more storage writes.

Keeping partial data helps a client that can resume. Deleting it saves space when the next attempt starts from zero.

Where does each piece wait while the next arrives? What should happen to the first 6 MiB of Retake.mov when the connection drops?

## What you learned

Accepting a video and finishing it are separate promises. A shared job record lets an artist check progress after the upload ends. Frequent polling spends capacity that other artists need to submit work.

## Review notes

Apply durable progress to status reads and manage polling cost. Retain puzzle.
