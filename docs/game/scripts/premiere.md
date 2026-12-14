# Premiere Night

*New Grad*

A film festival opens in six seconds and needs eight playable previews, with HD copies to follow. Later the public network goes down mid-publish.

A second slot and a second encoder can both help. Which outputs still reach storage during a public outage?

## Goal 1 · Six seconds to curtain

You run the video service at Tidepool Film Festival. Visitors choose a screening by watching previews in the lobby. Eight directors have just submitted their films, and the doors are about to open.

The lobby needs short previews now. The screening rooms need high-definition (HD) copies later. Each version is a **rendition**. RabbitMQ holds a job for each one until a worker is free.

A worker runs **FFmpeg** to convert video into a playable file. This is called **encoding**. Each worker **slot** handles one job at a time. Here are the first three of 16 jobs in arrival order.

| Time | Job |
| --- | --- |
| 0–1 s | Film 1 preview |
| 1–5 s | Film 1 HD |
| 5–6 s | Film 2 preview |

How many previews can this slot finish before the doors open?

Have all eight previews ready when the doors open at 6 s. Finish all eight HD copies by 40 s. Spend at most $24/hr.

More slots cost $8/hr each and run jobs in parallel. Giving previews priority changes which job starts next for free, but makes HD wait.

Which mix of slots and scheduling gets previews out first while still completing HD?

## Goal 2 · The uplink goes dark

The lobby is open at Tidepool Film Festival. Three directors send late films for the evening screenings. You keep your encoding setup. Each HD copy occupies a slot for four seconds. Making an HD copy is only half the job. How will the projectionist get it?

Two films arrive together at 0 s. At 2 s the public connection fails until 10 s. The third director tries to upload at 3 s. The festival’s internal network keeps running throughout.

A file on the encoder’s disk is easy for that machine to open. The projectionist needs a copy the screening rooms can fetch even when the encoder is busy or offline.

The festival uses **Amazon S3** for shared files. Here the festival can reach S3 over a private connection.

In **object storage**, a container called a **bucket** holds files. Each file has a unique name within that bucket, its **key**. The projectionist uses that key to fetch the film.

Example HD rendition

```
key: films/1/hd.mp4
value: encoded video bytes
```

A database table could help staff search by director or title. Here they already know the key and need the video itself. Will the first film reach the bucket when encoding finishes at 4 s?

Publish both accepted HD films to private storage by 6 s for at most $24/hr. Use **Delivery trace** to tell a failed upload from an accepted job with nowhere to send its output.

Extra workers help a backlog. A private output path lets a finished file reach storage while public ingress is down. Neither can recover an upload that never arrived.

Where should FFmpeg deliver the finished film so publication can continue without the public link?

## What you learned

Extra encoding slots cost money. Giving previews an earlier turn let visitors choose films sooner while the longer HD jobs waited.

Finishing a film and delivering it are separate steps. A private route to **Amazon S3** let both HD copies reach the screening room’s library. The third upload never reached the queue, so its director still needs to retry.

## Review notes

Apply queue scheduling to jobs of unequal length. Retain puzzle.
