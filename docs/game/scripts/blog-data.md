# Moonrise Publishing · Part 1 — The publishing platform

*New Grad*

Moonrise News is moving online. Import the archive, then balance faster reads against extra edits when a newsletter brings 180 readers at once.

Rae needs the archive tonight. Maintaining the author index slows import, but without it tomorrow’s searches examine more rows.

## Goal 1 · Rae opens the archive

You’re the backend engineer at Moonrise News, a local newspaper. Rae, your editor, wants readers to be able to find years of reporting that only exists in print.

Your team has put 12 stories online. Tonight Rae will upload 34 more in one batch. A newsletter will invite readers to explore the archive.

“Could readers slow down my upload?” Rae asks. “And would they have to wait for me?”

Both jobs take turns using the same database. To see where delays could creep in, you ask Rae which pages people visit.

“They often tap a writer’s name to see what else they’ve written.”

A reader finishes a story about the night sky and taps Ada’s name in the **byline**, the line that tells you who wrote the story.

Ada’s **author page** shows up to five of her newest stories. To build that page, the database has to find the stories Ada wrote and work out which came out most recently.

While it does that, Rae’s next save waits. How many stories does the database have to check just to show five?

Our database, PostgreSQL, saves each story as one row in a table called posts. One way to find Ada’s stories is to check every row, keep hers and sort them by date. Checking every row is called a **scan**.

Four stories from the archive

| Post | Writer | Date |
| --- | --- | --- |
| 4 | Ada | May 4 |
| 5 | Bo | May 5 |
| 6 | Cy | May 6 |
| 7 | Ada | May 7 |

Rae can just save each new story. But every time someone opens Ada’s page, we check Bo’s and Cy’s stories too, just to find posts 7 and 4.

PostgreSQL can build a separate **author index** beside the posts table. Like the index in a book, it points to where each story lives.

Author index

| Writer | Newest first |
| --- | --- |
| Ada | 7, 4 |
| Bo | 5 |
| Cy | 6 |

Posts table

| Post | Writer | Date |
| --- | --- | --- |
| 4 | Ada | May 4 |
| 5 | Bo | May 5 |
| 6 | Cy | May 6 |
| 7 | Ada | May 7 |

Follow Ada’s entry to posts 7 and 4. When Rae saves post 8 by Ada, PostgreSQL also updates the index. Ada’s list becomes 8, 7, 4.

Rae will reopen one story to verify the import while 16 readers browse.

At least 95% of saves must be confirmed within **200 ms**. The same target applies separately to correct articles and author pages.

The test starts with the index on.

| Design | Save one story | Find Ada’s posts |
| --- | --- | --- |
| No index | 6 ms | Scan all posts |
| With index | 6 + 3 ms | Read Ada’s list |

These times exclude waiting in line. How will the extra work on each save affect the last story in the batch?

The importer sends one story every millisecond. Across 34 saves, those extra 3 ms per index update add up to 102 ms of database work.

Only four readers opened an author page. Let’s make those four requests do more work and see if that buys Rae enough time.

## Goal 2 · Rae sends the newsletter

Your import worked. Over the next few weeks Rae brings the Moonrise News archive from 46 stories to 120. She’s ready to share it.

Her newsletter links to stories and author pages. This time, 180 readers arrive in under a second while Rae publishes just one story, Ada’s “Observing the moon”.

The author index is still off after the import. Now a scan has to cover a much larger archive.

Can readers still open a story quickly if the person ahead of them asks for Ada’s latest five?

| At Moonrise | New posts | Readers |
| --- | --- | --- |
| Import | 34 | 16 |
| Newsletter | 1 | 180 |

When would you rather pay for an extra index update on every save?

The deadline is still **200 ms**. At least 95% of each kind of page must be correct and on time. Rae also needs her new story confirmed on time and must be able to reopen it.

Compare “Records per author page” with “Records per article” to see the average work behind each request.

Remember Ada’s list? With the index, PostgreSQL can go straight to her five newest posts. This time only one new story needs a place in the list.

Restore the index and check both page types. Finding five posts is a different job from showing the writer’s name on one article.

The index cut the author page from 120 records to five. But most readers open a single article. That still takes two records. Let’s follow a reader opening post 7 to see why.

PostgreSQL is a **relational database**. In this design, one table holds posts and another holds the writers they refer to.

Each writer has a unique ID, the **primary key** in authors. The number in author_id points to that writer. This link is called a **foreign key**.

posts

| id | author_id |
| --- | --- |
| 4 | 1 |
| 7 | 1 |

authors

| id | name |
| --- | --- |
| 1 | Ada |

Start at post 7. Follow the 1 across to the authors table. There’s Ada. Post 4 points to that very same row.

A SQL **join** does what you just did. Node.js can ask for the post and its writer in one request. PostgreSQL matches the IDs and returns the two pieces together.

One query for post 7 and its byline

```
SELECT posts.id, authors.name
FROM posts
JOIN authors ON posts.author_id = authors.id
WHERE posts.id = 7
```

The reply is “7, Ada”. Keeping one name makes corrections easy. Edit Ada’s row once and the next request for either story gets the new name.

The index fixed the author page. But each article still needs two records. In this exercise each takes 3 ms, and another reader arrives every 4 ms. The queue grows even with a single SQL request.

Keeping Ada’s name in one place is **normalization**. Deliberately copying it to save work on reads is **denormalization**. Both layouts use PostgreSQL.

posts with a copied name

| id | author_id | author_name |
| --- | --- | --- |
| 4 | 1 | Ada |
| 7 | 1 | Ada |

Now post 7 has everything a reader needs. If Ada corrects her name, which rows will Rae need to update?

## What you learned

Removing the author **index** made Rae’s writes faster but made readers wait longer for a list of stories. During the newsletter rush, one extra index update saved many repeated scans.

For one article, a SQL **join** matched the post to Ada’s row in one request. Her name lived in one place, so one edit could fix every byline.

**Denormalization** copied Ada’s name into a PostgreSQL column. Reading the name in each post cut that to one. Now imagine Rae has to correct every copy.

## Review notes

PostgreSQL holds the newsroom data. Retain puzzle.
