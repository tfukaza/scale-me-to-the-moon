# Festival poster

*New Grad*

Speed up Tidepool Festival’s ticket scans, correct a stage change and keep fans’ favorite posters available in the gallery.

A printed URL cannot change. Contrast purging that URL with publishing a new one that leaves the original artwork available.

## Goal 1 · A ticket to Tidepool

You run the website for Tidepool, a music festival with several stages. Mei is on the train with her friends, trying to find out which stage her favorite band will play on.

She scans the QR code printed on her ticket. Her phone opens a link to a poster with the full lineup.

Mei’s phone asked the festival’s Node.js server for the image. The request traveled all the way to the festival town, and the poster traveled all the way back.

That server holds the original poster and map. We call it the **origin**. The organizer only has to change one file to update the lineup for everyone.

Now Mei’s friend scans his ticket. He’s sitting right beside her, asking for exactly the same poster. His request makes the whole trip again.

Thousands of fans are about to do the same thing. Each trip makes a fan wait and gives the festival server another request. Can we reduce both?

Answer all 13 scans. At least five replies must arrive within 100 ms.

Fans scan from two locations, near the festival and far away. Each location can ask the origin for files at most three times. Each such request is an **origin fetch**.

| Scan | File | Origin fetches so far |
| --- | --- | --- |
| Mei | Poster | 1 |
| Her friend | Poster | 2 |

How many more files can the station request before it reaches its limit?

Compare the waits for fans near the festival and fans on Mei’s train. Both groups ask for the same file. What might explain a difference?

None of the scans met the 100 ms target. Fans near the festival waited about 175 ms. For fans on Mei’s train, it took about 245 ms.

The server has time to spare. Most of the wait comes from sending each request to the festival and bringing the image back.

Imagine a server near the train station that can save copies for later requests. That’s **caching**.

When Mei scans, the server has no poster yet. That’s a **cache miss**. It fetches the poster from the festival and saves a copy.

Her friend scans a second later and gets the saved copy. That’s a **cache hit**. Switch between the scans to see which trip he skips.

What about fans in other towns? They need nearby servers too.

A **content delivery network** (CDN) is a network of servers that deliver files to people nearby. **Cloudflare** runs the CDN you can add here.

We call those nearby locations the **edge** of the network. With **edge caching**, each location starts empty, so the first scan in another town can still miss.

A faster Node.js server could read the file sooner, but every scan would still travel to the festival. You could run a server in each town yourself, but then you’d have to update every one.

With Cloudflare, **Pass through, no caching** always asks Node.js for the latest file. **Cache copies** saves the trip on repeat scans, but fans might see yesterday’s lineup.

The poster and map stay the same throughout opening day. Try saving copies and check the speed of repeat scans.

## Goal 2 · A last-minute correction

Rain has flooded a stage at Tidepool Festival. Mei’s band is moving across the park. The organizer needs every fan to see the new stage when they scan their paper ticket.

The QR codes are already printed. They all open the same web address, or **URL**. You can change the poster, but you can’t change the ink.

Cloudflare still saves copies near fans. At 4 s, the organizer asks Node.js to **overwrite** the poster. That replaces the file at the original address.

What happens to the copies that Cloudflare saved before the rain?

The organizer allows one second for the correction to reach everyone. After that **grace period**, every poster scan from 5 s onward must show the new stage.

Answer all 13 scans, at least five within 100 ms. Keep each location to three origin fetches or fewer.

| Scan time | Poster shown | Allowed? |
| --- | --- | --- |
| 3.9 s | Old stage | Yes |
| 4.3 s | Old stage | Yes |
| 5 s | Old stage | No |

Try the existing setup first. Look for a fast reply that sends someone to the wrong stage.

Cloudflare answered from a saved copy without checking the origin. After the correction that copy was **stale**.

Telling a cache to stop using a copy is called **cache invalidation**. A **purge** does this by removing the copy.

Switch between the two scans. After the purge, the first fan at each location waits for a fresh copy. Later fans can use it nearby.

**Publish versioned files** keeps both posters under different addresses. That preserves the original, but the printed ticket still points to it.

**Overwrite and purge** keeps the address and asks Cloudflare to discard its old copies. In this replay the message reaches the festival immediately and the far location one second later.

That fits the grace period. Try it on Node.js, where the organizer publishes the poster.

## Goal 3 · The collector’s edition

Replacing the old poster worked when everyone needed the same stage directions. But a different artist illustrates each year’s poster, and fans collect the artwork. Mei saved a link to last year’s artwork and sent it to a friend.

This year the festival is launching a gallery. Fans now open the poster in the **festival app** instead of scanning a printed ticket.

At 4 s the organizer publishes this year’s poster. Assume the festival team gives the app the latest link immediately. They handle that update for you.

The homepage follows that link. Mei’s **bookmark** keeps the exact address she saved last year. She expects to see the original artwork there, even after the new poster goes live.

Return the requested edition every time, even during publication.

Keep at least five replies within 100 ms and at most three origin fetches per location. Cloudflare still saves copies for you.

| Time | Link opened | Expected art |
| --- | --- | --- |
| 4.3 s | Shared link | Last year |
| 5.3 s | Homepage | This year |
| 6 s | Mei’s bookmark | Last year |

Mei’s friend opens the shared link somewhere that has never cached the old poster. Try the previous publishing strategy. Can Node.js still send the original?

With **Overwrite and purge**, the homepage gets the new artwork. But the organizer replaced the only file at the address Mei saved. Even an instant purge can’t bring it back.

Plain **Overwrite** might leave an old copy nearby for a while. That won’t help Mei’s friend at a location that never had it.

With **Publish versioned files**, Node.js keeps Poster-v1 and adds Poster-v2. The app puts the new address on its homepage. Mei’s link still asks for Poster-v1.

A file whose contents never change at its address is an **immutable asset**. Here Cloudflare uses the address as a **cache key**, the name it looks up to find a saved copy.

Imagine both files are already cached at the station.

Example cache entries at the station

```
/poster-v1.png  → last year’s art
/poster-v2.png  → this year’s art
```

Both can be cache hits. Cloudflare only needs the requested address to decide which file to send.

Compare the links at the far location. Each edition takes a long trip the first time. Both files take up storage, and the team has to keep old files for as long as it promises the links will work.

## What you learned

A nearby copy saves a round trip. When the stage changes, the printed ticket still points to the same address. A **purge** clears the old copy so the next visit can fetch the correction.

The gallery needs both editions. Publishing each under a **versioned URL** lets the app share the latest link while old bookmarks still work.

## Review notes

Node.js holds the original files. Cloudflare caching carries forward after opening day. Retain puzzle.
