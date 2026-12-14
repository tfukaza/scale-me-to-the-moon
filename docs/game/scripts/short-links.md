# Tiny Orbit Search · Part 1 — Short links

*New Grad*

Help Studio 29 print short links to movie trailers on its tickets. Can an editor check each link before the printer starts?

Jo needs a working trailer code for the printer. Later she also needs the studio listing to show it immediately.

## Goal 1 · A trailer on every ticket

You’re a backend engineer at Tiny Orbit, a URL shortening service. A film studio pastes in a long web address for a trailer. Your app gives it a short link like **tiny.example/k7x**.

Jo works at Studio 29. She wants fans to watch a preview while they wait for a screening. The ticket office can print a QR code that opens the short link. Jo can even change the destination later without reprinting the tickets.

Her phone opens tiny.example/k7x. Node.js uses the code as a **key** to find the saved address, or **value**. It sends the browser there. That reply is a **redirect**.

A link in the database

| Code | Destination |
| --- | --- |
| k7x | /story/k7x |

The phone already supplied the exact key. The app can go straight to one record.

PostgreSQL can make the code a **primary key** and find its row through an index. That same table can answer other questions with SQL.

**Amazon DynamoDB** is a managed database. Give it a code and it can return the item stored under that key. Amazon handles how the data is spread across servers. That suits a busy service with millions of independent lookups like this one.

Jo opens My links in the studio dashboard. She wants the newest links her team published. She knows the studio name, so how can the app find its codes?

A second way to find the same links

| Studio | Newest codes |
| --- | --- |
| Studio 29 | k7x, k71, … |

A **secondary index** keeps a list by studio. Each publish now has two jobs. Save the destination and add the code to this list.

The ticket office is ready to print a whole batch. Its software asks for a link, waits for a “Saved” reply, then prints the QR code. Waiting too long for each reply holds up the line.

The code must work as soon as it leaves the printer. Jo reviews My links at the end of the day. Which update has to finish before we reply?

In PostgreSQL, saving the link and updating its index happen in one **transaction**. Both changes become visible together. The printer waits for both.

In DynamoDB, the studio list is a **global secondary index**. It updates in the background. We can confirm the link sooner and read the latest destination directly by code, even while the studio list is catching up.

For this experiment each store starts with the same 800 links and both lookups. Node.js uses one store per replay. In production switching would require moving and verifying the data.

| Request | Target |
| --- | --- |
| Publishes | 95% within 60 ms |
| Correct redirects | 95% within 200 ms |

The dashboard can wait. Measure PostgreSQL first. Which request keeps the printer waiting?

Compare the publish and redirect times in Last replies. A fast redirect helps fans. How soon can the printer start if the studio list updates in the background?

## Goal 2 · A costly reprint

Studio 29 accidentally submitted the wrong trailer address. Every QR code worked, but fans saw a different movie. Jo spotted the mistake during her evening review, after the tickets had gone out.

From now on, the printer waits for approval. As soon as Publish says “Saved”, Jo opens the newest entry in My links to check the trailer. Today her test scan works, but the new entry is missing.

The scan reads the saved code directly. My links reads the studio index. With **eventual consistency**, that index can briefly return an older list after a successful save.

One publish, two possible timelines

| When | DynamoDB | PostgreSQL |
| --- | --- | --- |
| First | Save code | Save both |
| Next | Confirm | Confirm |
| Later | List catches up | List ready already |

Jo needs the list the instant she gets the reply. A correct list a second later could hide the problem.

Jo will wait a little longer for the reply if it means she can review the link immediately. Creator pages in the results are the studio dashboard.

| Check | Target |
| --- | --- |
| Publishes | 95% within 200 ms |
| Correct redirects | 95% within 200 ms |
| Creator pages | 95% within 200 ms |
| Visible at confirmation | Every new link |

Measure the current setup. How many links can Jo check immediately?

In First publish, compare the studio index at acknowledgement with the redirect for that same code. Which design waits for both lookups before telling Jo to check?

## What you learned

The same code lookup worked in both stores. The deciding question was what “Saved” promised. The printer could use a link immediately. Jo also needed to find it by studio.

Our DynamoDB design let the studio list lag. Our PostgreSQL transaction kept it current. The measured times belong to this workload. What if Jo needs to find trailers without knowing either a code or a studio?

## Review notes

Choose PostgreSQL or DynamoDB on Node.js. Both lookups and all 800 links are supplied. Retain puzzle.
