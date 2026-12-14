# Size the request path

*Junior*

Images are missing from the dashboard at Kestrel Peak Observatory. Trace the path from camera to server, handle a burst of images, then keep the service running on a smaller grant.

Follow an image from the camera to a worker. Which queue grows when images arrive together and which capacity fits the grant?

## Goal 1 · A gap in the night sky

You run the image service at Kestrel Peak Observatory. The night operator watches four cameras for brief flashes in the sky. A flash might show up in just one image.

Each image, or **exposure**, needs a correction for sensor noise before it appears on the dashboard. This is called **calibration**. Tonight the operator sees gaps.

Each camera sends one 8 MB image every 250 ms. All four share a fiber connection down the mountain, the **uplink**. Its **bandwidth** tells us how many megabytes it can send per second.

Node.js assigns each image to a **worker thread**, a part of the program that can work on one image at a time. Each calibration takes one second here.

Calibrate all 16 images within 2 seconds of the first group’s arrival at the uplink. The operator needs the complete set before reviewing the next batch.

An image can disappear because a full queue turned it away, or because it finished too late. Check both counts.

| Uplink bandwidth | Data sent in 250 ms | Images sent |
| --- | --- | --- |
| 32 MB/s | 8 MB | 1 of 4 |
| 128 MB/s | 32 MB | 4 of 4 |

Which uplink can clear a group before the next arrives? How many images could two threads then calibrate in a second?

Bright slots show work in progress. Dim slots are room to wait. A red dot means the image was turned away.

- The **Send buffer** includes the image on the wire. Once it fills, the next image is dropped.

- **Request capacity (running + waiting)** caps how many images Node.js accepts at once. Extra images are refused.
- Each busy **Worker thread** lights one slot.

The first four images fill the buffer. By the time the next four arrive, only one slot has opened up. Three images never leave the mountain.

- Empties the buffer faster. At 128 MB/s an exposure takes about 62 ms, so a group of four is sent before the next group arrives
- Costs more: a faster line is a bigger monthly bill

- Absorbs short bursts. Under steady overload it only delays the first drop.
- Waiting consumes part of the 2 s deadline.

With two threads and 16 images, calibration alone needs eight seconds. The queue has moved from the uplink to Node.js.

The Node.js **event loop** handles other requests while one waits for a database or network reply. Heavy computation on that loop would block incoming requests, so this service sends calibration to worker threads.

- You size the pool yourself: one thread per exposure you need running at once

- In this scenario buying threads also buys CPU capacity. In production, extra threads share the available cores
- Once all cores are busy, adding threads may increase scheduling overhead

## Goal 2 · A camera update on the mountain

Kestrel Peak’s cameras now collect a complete batch before sending it to the calibration service. The operator still needs all 16 images. The same 128 MB now arrive together instead of in four groups.

You still have a 128 MB/s uplink and 16 worker threads. Can the system accept this **burst** and calibrate every image within 2 seconds of release?

| Images arriving | Transmitting | Waiting | Dropped |
| --- | --- | --- | --- |
| 4 | 1 | 3 | 0 |
| 16 | 1 | 3 | 12 |

Would a faster cable make room for the other 12 images at the instant they arrive?

The uplink could send all 16 images in a second. The trouble came before the first image had even left the mountain.

- All 16 can enter if the buffer has room.
- Extra slots cost memory. You can keep the current bandwidth.

- The last exposure in a full buffer waits for every one ahead of it. Oversized buffers on real networks cause exactly this lag, called **bufferbloat**

## Goal 3 · Which capacity can the observatory afford to lose?

Kestrel Peak’s 16 images still arrive together. The observatory can no longer afford the 20-credit lease that let you finish in two seconds.

The operator can wait one extra second for each batch. Calibrate every image within 3 seconds and spend at most 17 credits.

| Bandwidth | Last image arrives | Time left for calibration |
| --- | --- | --- |
| 128 MB/s | 1 s | 2 s |
| 64 MB/s | 2 s | 1 s |

Assume no drops. Earlier images can run while later ones travel. Slower delivery saves credits and may reduce waiting at Node.js. Check when the last worker finishes and how much capacity goes unused.

Each item below costs one credit.

- 32 MB/s of uplink bandwidth
- 4 send buffer slots
- 4 Node.js request slots
- 2 worker threads

- Buffer and request slots buy room: exposures wait instead of being dropped
- Uplink bandwidth and threads buy speed: exposures get through sooner
- Where can an image safely wait one more second?

## What you learned

A faster link moves images sooner. A buffer gives a burst somewhere to wait. Worker threads process the images that arrive. Follow an image from end to end to see which stage needs help.

## Review notes

Follow a request and compare deadlines and lease. Retain puzzle.
