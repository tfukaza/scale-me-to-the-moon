# The night shift

*New Grad*

One front door serves several teams overnight. Send each request to the right service, let the sales report read totals without touching prices, and ride out a flood of redirects.

A search lands on headlines. Keep routing and report permissions intact when redirects flood the entrance.

## Goal 1 · Midnight at North Pier

You’re on the website team at North Pier Daily, a local paper. Jo reads the headlines on her way to the dock. Tonight she tries the new search box to check a ferry cancellation and gets the headlines again.

Jo’s browser asks for headlines at /api/feed and sends her search to /api/search. Each address is an **endpoint**. Both reach NGINX.

NGINX is the site’s **API gateway**. It reads the address and decides which app will answer. Each Node.js app’s **HTTP endpoint** setting tells you which address it handles.

The paper launched with one app for headlines. NGINX still sends every request there, including Jo’s search.

Deliver all eight requests to their intended service. Follow both /api/feed and /api/search.

**First connected service** ignores the address. **Match endpoint** looks for an app serving that exact path. What happens if none is connected?

What service is missing behind the gateway? Keep the existing feed available while you bring search online.

## Goal 2 · The overnight report

With search back online, North Pier Daily’s night team turns to ticket sales. The paper sells film passes, and a program called the report worker reads the sales total each night. In a test it also tried to set the price of a pass to $1.

The gateway sent the request to the right sales app. But should a program that totals sales be allowed to set prices? The app can check both the account and the record it wants to use. Giving each account just enough access to do its job is called **least privilege**.

The night team runs two programs, report-job and other-job. Both have the same role.

Example records in the sales app

```
total = 1540
report_reader = report-job

price = 16
owner = pricing
```

The app knows the account behind each request. Should report-job and other-job get the same answer when they ask for the total?

Get all 11 permission decisions right. Only the assigned worker may read the sales total. Only the listing owner may edit the price.

A role check admits every report worker. A resource check also verifies the assigned shop. Denying every write prevents mistakes but blocks legitimate edits too.

Compare expected and actual decisions for the report worker and a merchant. Which permissions need different rules?

## Goal 3 · The morning newsletter

As the overnight report finishes, North Pier Daily emails a short link to the ferry update Jo was searching for. Jo’s browser follows the **redirect** to the full article address.

In ten seconds, 410 redirect requests compete with 20 article reads on the same app. Jo might get the right address immediately, then wait behind hundreds of redirects for the article itself.

NGINX can cap how many redirects it admits per second. That’s **rate limiting**. A request over the limit is turned away before it can occupy the app.

Within 200 ms each, serve at least 30 redirects and 18 article reads across ten seconds. The team separately rechecks all eight feed and search routes and all eleven report permissions on this same board.

Unlimited admission favors redirects. A tight limit protects articles but strands newsletter readers. Compare both counts for each limit.

How many redirects can you admit each second while leaving room for articles?

## What you learned

Routing Jo’s search required both an address match and an app that handled it. Reaching the right app still left the app responsible for checking who could read sales or edit prices.

Limiting redirects left room for articles. Too strict a limit would keep readers from getting an address in the first place. Check both steps of Jo’s visit.

## Review notes

Apply public access rules to several clients. Retain puzzle.
