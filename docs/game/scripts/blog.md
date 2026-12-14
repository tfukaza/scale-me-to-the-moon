# The viral blog

*New Grad*

A blog post goes viral just as the editor needs to publish a correction. Keep up with the readers while limiting outdated replies, then choose what stays in a small cache.

The train platform changed during an eclipse rush. Spare the database repeated reads, then decide which copy to evict.

## Goal 1 · The wrong platform

You run the website for Moonrise News, a local paper. Its editor, Rae, posted directions to tonight’s eclipse viewing party. Thousands of readers are opening the same article just as Rae learns the train will leave from a different platform.

Rae’s correction is waiting in PostgreSQL behind thousands of identical lookups. Could Node.js reuse one answer for several readers?

Even with an index, ten thousand readers can send ten thousand requests to PostgreSQL. Rae edits the original there. **Redis** lets Node.js keep a copy in memory so most readers can skip that queue.

If the copy is missing, Node.js reads PostgreSQL and fills Redis. That’s **cache-aside**. If every reader asked for a different story, the app would often pay for both lookups. Here thousands want the same one.

Suppose Rae’s guide is article 42. Node.js can use its article number to build a **key**, the name it looks up in Redis. The **value** is a copy of the article.

Example cache entry · shortened

```
key   = "article:42"
value = "Meet at platform 3"
```

Rae corrects the platform to 5 in PostgreSQL. Readers still ask for **article:42**. What will they see if the old copy is still there?

Serve 95% of reads within 200 ms for $36/hr or less. Rae must see both edits as soon as she saves them. At most 200 public replies may show old information.

A larger database speeds every lookup but adds $12/hr. Redis costs $5/hr and saves work only when readers ask for the same page.

A short **time to live** (TTL) limits how long a copy lasts but sends readers back to the database more often. Under **On edit**, the app can leave the copy until it expires, delete it so the next reader fetches a fresh one, or update it as part of the edit.

How will you take repeat reads off the database while keeping the correction visible? Check both the public and editor results.

## Goal 2 · Two spaces on the shelf

Rae has corrected the directions. Readers at Moonrise News are switching between her featured guide and an older story about the last eclipse. Now a photographer posts a new photo album. Can the small cache keep up with all three pages?

Redis is connected and holds two pages. All copies stay fresh in this test. Removing a copy to make room for another is called **eviction**.

Both replays start empty and ask for one page per second. Look at what happens when the album arrives fourth.

| Read | Featured last | Archive last |
| --- | --- | --- |
| 1 | featured | featured |
| 2 | archive | archive |
| 3 | featured | featured |
| 4 | new | new |
| 5 | featured | archive |

Only the final reader changes. Which copy would you want to keep for each replay?

Get at least two **cache hits** when the featured page comes last. Spend at most $10/hr on Redis. Compare the archive-last reading too.

**First in, first out** (FIFO) removes the page stored earliest. **Least recently used** (LRU) removes the page nobody has read for the longest time. These are simplified policies for this replay.

You can also buy more room under **Cache entries**. Compare the lease with the cost of sending a reader back to the database.

Compare the two hit counts. Will you change what gets evicted or pay for more room?

## What you learned

Sharing one copy of the guide spared PostgreSQL repeated lookups. A longer lifetime also gave old directions more time to circulate unless the app refreshed or removed the copy on edit.

With room for two pages, **eviction** decides who waits next. Keeping the recently read guide helps a returning guide reader. An archive reader might have preferred the opposite choice.

## Review notes

Apply freshness to Redis. The second goal reuses the cache. Share cache operations.
