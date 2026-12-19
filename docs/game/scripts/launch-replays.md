# Launch replays

**New Grad Campaign** · How can a launch crew watch a preview while the full recording is still in the queue?

[Play the first shift](http://localhost:5173/campaign?chapter=launch-replays&goal=1) · [Watch a late preview and a stranded master](../recordings/launch-film.mp4)

**Follow the turquoise reel.** Select Preview #2, then run the line. A check appears when the crew receives a queue receipt. The taller orange stack can still keep the preview waiting. Use **Follow workers** to see which slot is busy. Once the film finishes, look for the mint seal. In the archive shifts, check where the master landed.

## Dress rehearsal

You run the replay service at the launch dock. Four crews upload films together. Each film produces two tickets in order, first a one-second preview and then a four-second HD encode. RabbitMQ accepts each job and sends a receipt back through Node.js. The crew still has to wait for an FFmpeg slot to finish its file.

Watch film 2. If every ticket carries the same stamp, the first HD file gets the slot ahead of the second preview. Give every ticket priority and the same two files still compete in arrival order. A Filter can separate the two kinds of ticket. Each Call can choose its own stamp, and Reply returns the receipt.

When the slot opens it takes a priority job first if one is waiting. Once it starts an encode it stays busy to the end. What will you change on the roof if you can afford only one slot? Return eight receipts, finish all four previews by 5 seconds and all four HD files by 22 seconds. Each slot costs $8 per hour.

## Opening night

Eight films arrive together. The budget doubles to $16 per hour. Get all sixteen receipts back, all previews ready by 6.5 seconds and all HD files ready by 40 seconds. Compare a second slot on the same encoder with a second machine. Which file takes the next free slot before the rest of the previews reach RabbitMQ?

## The uplink goes dark

The archive needs only HD this time. Films 1 and 3 arrive at opening. A public fiber cut at 2 seconds blocks film 2 when it tries to upload a second later. The private archive still works. Follow the two receipts and store both finished files in S3 by 6 seconds for $16 per hour. If each encoder finishes one, which machine holds the file that never reaches the archive?

## The launch archive

Public uploads return. Now the archive wants both versions of all eight films. Return sixteen receipts and store every preview by 4.5 seconds and every HD file by 16.5 seconds, for $24 per hour. Trace the last preview to its worker and then to S3. Priority changes who gets the next slot. Additional slots let more files run together. Each machine still needs its own way to deliver the work it takes.

## Author notes

The player decides how to classify work, where to rent slots and which encoders need private output. All four goals keep the same three-row roof and service equipment. The profile changes arrivals, the public incident and the required outcomes. The producer connects the existing grid host to the broker and records the receipt only after a successful admission returns through Reply. The shared clock, CPU reservations, queue discipline and worker slots determine all timings. A worker grades the original ticket even if a Call stamped it differently.

The [video service interview exercise](https://www.hellointerview.com/learn/system-design/problem-breakdowns/youtube) motivates producing different renditions. RabbitMQ documents [priority queues](https://www.rabbitmq.com/docs/priority) and [publisher confirms](https://www.rabbitmq.com/docs/confirms). This installation uses a configured two-class queue with one job assigned per available slot. Real delivery order also depends on queue type, prefetch and concurrent consumers. The deadlines, prices and fixed service times are teaching assumptions.

## Playtest evidence

The opening design delivered all eight receipts and only one timely preview. Preview 2 waited 5,031.75 ms before starting its second of work. No individual socket change from this starter cleared the goal. Separating the two types and using different stamps delivered the last preview at 4,035.75 ms and the last HD file at 20,051.75 ms. Disconnecting Reply left all eight encodes running and returned no receipts.

With the same split, one slot delivered six timely previews on opening night. Two met every deadline. The next run needed the private cable. Three slots on A with a single output cleared the final archive. Splitting two on A and one on B also worked with both outputs. Wiring only A in that split stored ten of sixteen files. Renting four slots met the deadlines and exceeded the budget by $8 per hour.

Measured through the Campaign with seeds 17 and 7112. Reversing the Filter comparison and exchanging its two exits preserved the result. Changing only the target left the event journal intact. In fresh browser sessions at 1280×760 and 390×844, all four goals cleared using the roof controls, the service floor, one encoder and a private output. The final setup survived a reload.
