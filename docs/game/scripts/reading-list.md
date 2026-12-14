# Moonrise Feed · Part 1 — The reading list

*New Grad · Tutorial · Teaching script*

**Learning goal** — Given the number of followers, writers and visits, explain who does the work of building a feed, when readers might see old news and what would make you change your design.

## How do we get Ada’s next story to her readers?

You’re the backend engineer at Moonrise News, a local newspaper. Yesterday Jo came home from work hoping to read Ada’s eclipse report. By then the front page was full of election coverage. Jo follows Ada’s column every week, and she missed the biggest story of the year.

Rae, your editor, wants to give each subscriber a personal front page called a **feed**. Jo picks eight writers to follow. When she opens her feed, she should see their ten most recent stories, newest first.

Today Ada is publishing photos of the eclipse. Sixteen people follow her, including Jo. How do we get the photos onto all sixteen reading lists? Do we even need to do anything for Jo until she opens the site?

## One story, three ways to deliver it

Whichever design we choose, we save Ada’s article once in PostgreSQL. The question is **when to decide what belongs on Jo’s page**.

- **Fan-out on write** — When Ada publishes, update every follower’s list.
- **Fan-out on read** — When Jo visits, gather stories from every writer she follows.
- **Hybrid** — Prepare some writers’ stories ahead of time and fetch others when Jo visits.

Today we’ll try the first two. In Junior’s *Moonrise Feed · Part 2 — The celebrity problem*, you’ll decide when it pays to mix them.

### What if we do the work when Ada publishes?

The team has already wired up **Prepare on publish**. Ada’s photo story gets number 9. The site looks up Ada’s followers and adds a job to the RabbitMQ queue for each of them. A Celery worker takes one job at a time and adds the story number to that reader’s list in PostgreSQL.

| Reader | Story added to their list |
| --- | --- |
| Jo | 9 |
| Bo | 9 |
| Each of Ada’s 14 other followers | 9 |

One publication branches out into sixteen updates. That branching is what **fan-out** means. Here it starts with a write, the moment Ada saves her story.

When Jo visits, one lookup gets her list of story numbers. But if she arrives while her job is still waiting, she’ll see yesterday’s list. And if Bo never visits, we still spent time updating his list.

### What if we wait for Jo?

With **Build on read**, Ada publishes story 9 and we’re done until someone visits. Now it’s Jo’s request that branches out. Node.js looks up recent stories from Ada and each of Jo’s seven other writers, merges the results and keeps the newest ten.

The numbers describe different groups. Ada has sixteen readers. Jo follows eight writers.

Jo gets story 9 straight from Ada’s published stories. We skip every update for absent readers like Bo. The cost is eight lookups for Jo. If Bo follows the same writers and opens the site a moment later, we do those eight lookups all over again.

## Goal 1 · Build my reading list

Rae wants a small preview before announcing the feature. Three writers publish one story each. They each have sixteen followers, but only Jo opens the feed after each publication.

At least 95% of visits must show the right stories in the right order within 200 ms. Rae has budgeted **10 extra list writes** for the entire preview. Saving the three original articles is necessary either way and doesn’t count against that budget.

Start with **Prepare on publish** and select **Measure**. Will the worker do less work because only Jo shows up?

Sixteen updates for each of three stories means **48 list writes**. The worker can’t tell in advance who will visit. It prepares 45 entries for people who never open the site during the preview.

Can we afford to make Jo wait instead? In this test each lookup takes 10 ms. Eight lookups take 80 ms before travel time. Open **Node.js**, change **Reading list** to **Build on read**, then measure the same preview. Check **List writes** and **Longest visit** together.

Jo still gets the latest stories within 200 ms. We’ve brought extra writes down to zero. That worked because Jo had the database to herself.

## Goal 2 · Prepare tomorrow’s reading

Rae puts a link to the new feed in the breakfast newsletter. Now eight readers open it together, 600 ms after each of the same three stories goes live. They all follow the same eight writers.

Rae still wants at least 95% of visits current and within 200 ms. She’s lifted the write budget, provided every list update finishes within **500 ms of publication**. That leaves 100 ms to spare before breakfast readers arrive.

Keep **Build on read** for the first measurement. In this replay the database handles one lookup at a time. If Jo is last in line, how much work is ahead of her?

Seven other readers need 56 lookups before Jo gets her eight. That’s 64 lookups in one burst, or 640 ms of database work. Jo’s own request hasn’t changed. Most of her wait now comes from everyone else’s requests.

What about those sixteen updates we decided were too expensive yesterday? Our worker needs 20 ms per entry. That’s 320 ms of work per story, and it can start as soon as the story goes live.

Switch **Reading list** back to **Prepare on publish** and measure again. Check **Longest update** against Rae’s 500 ms deadline and **Longest visit** against the readers’ 200 ms deadline.

This time the lists are ready before breakfast. Each visitor needs one lookup, so the whole group needs only eight. We paid for the same 48 writes as the original preview design, but now they save readers from waiting in line.

## What you learned

### Fast and fresh are different promises

Jo’s prepared list is a **materialized view**, a saved answer to a question we expect people to ask again. The worker maintains this separate list table inside the same PostgreSQL database as the stories. They can still disagree for a little while.

Imagine Jo opens her list just after Ada publishes. The database can return it immediately and still leave out story 9. Once the worker catches up, the story appears. That’s **eventual consistency**. It’s why we measured both how fast the page opened and whether the right stories were there.

### When one story becomes a million writes

Suppose Rae hires a columnist with a million followers. A single article now creates a million list updates. This multiplication of work is called **write amplification**.

The columnist can finish publishing while deliveries continue in the background. But if Ada publishes next, her sixteen jobs could sit behind a million others. Even Jo, who doesn’t follow the celebrity, could miss Ada’s photos again.

More workers can drain the queue faster. They still have a million entries to write. A hybrid feed gives us another option. We could keep preparing Ada’s stories and fetch the celebrity’s recent posts only when a fan visits. That saves background writes at the cost of more work for each fan who opens the page.

In Junior’s *Moonrise Feed · Part 2 — The celebrity problem*, you’ll see what happens when those fans all arrive at once.

---

## Author notes

- Keep the same example through both designs. Show the worker and direct read routes with the existing board sprites. Use the same story ID in the example rows. The lists contain IDs. The simulation measures list assembly, excluding article downloads.
- Use the measured board for debriefs. The arithmetic above explains the starter comparison. Lookup and worker times exclude network travel. The breakfast benchmark is 658 ms for the last visit on demand, versus 98 ms prepared with 330 ms for the last update. Skip instructions to change an already correct setting. On direct entry, remind players which policy is active.
- Keep CQRS as optional review. Separating the models used for writes and reads is a broader design choice than saving a list. The million followers are a thought experiment. Junior simulates 256 followers for Kit and 16 per local writer.
- Check against [workloads and targets](../../../app/src/lib/campaign/feeds-plan.ts), [timing](../../../app/src/lib/factory/feed-service.ts) and [list assembly](../../../app/src/lib/game/resources/feed-projection.ts). See [feed design tradeoffs](https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-news-feed) and [materialized views](https://learn.microsoft.com/en-us/azure/architecture/patterns/materialized-view).
