# Moonrise Publishing · Part 2 — The byline correction

*New Grad*

Ada needs her full name on 73 articles. Confirm the edit within 200 ms. After that, even her oldest story must show the new name.

Rae’s fast newsletter pages used copied names. Ada now needs one correction to reach 73 stories. Compare index work and stale replies separately.

## Goal 1 · Ada checks her old stories

You run the website for Moonrise News. Ada is sending her portfolio to a journalism award committee. Her byline reads “Ada” on every story. She wants every article to show “Ada Moon” before she sends the links.

Rae, the editor, publishes one last story for Ada and opens it to check. That makes 73 articles. The archive import left the author index off. The newsletter rush is over, so just 64 readers are browsing when Rae corrects Ada’s profile.

During the rush, Node.js saved a lookup by reading a copy of Ada’s name inside each PostgreSQL row. What happens if Rae opens an old article while those copies are still changing?

While the update is in progress

```
authors[1].name = "Ada Moon"
posts[72].author_name = "Ada"
```

A reader who sees the old name after confirmation gets a **stale read**.

Confirm within **200 ms**. Every article opened after confirmation must show the new name. Keep at least 95% of each page type correct within 200 ms and verify the new article.

Background updates let Rae keep working right away. Waiting for all 73 copies protects readers, but can the last update finish in 200 ms?

How many records should one correction change? Reconsider how PostgreSQL stores the author. Check the cost to readers too.

## What you learned

Should a byline show a writer’s current name or the name printed on publication day? That choice changes what the database should remember.

A **reference** lets old stories follow future corrections. An embedded name can preserve a historical byline. Keeping 73 copies current would turn one profile correction into 74 writes.

## Review notes

Revisit the publishing design under quieter traffic. Retain puzzle.
