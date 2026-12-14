# Midnight Drop

*Junior*

Join Lumen Outfitters for its biggest sale. Keep 6,000 product pages fast at midnight, then handle a morning rush for just twelve deals.

Thousands of pages give way to twelve hot deals. What changed about the value of a cached copy?

## Goal 1 · Midnight at Lumen Outfitters

You run the online shop at Lumen Outfitters. Jo has her eye on a tent for a camping trip. At midnight the entire catalog goes on sale. Three waves of notifications will bring shoppers to 6,000 different product pages.

NGINX routes requests to Node.js. PgBouncer provides ten shared database connections. Both apps check Redis first. A shopper looking at hiking boots can’t reuse Jo’s tent page. How much work will reach PostgreSQL?

Serve 95% of pages within 200 ms. Both edits must be visible to their authors. Stay within $65/hr.

**Locality** describes how often requests return to the same data. With little reuse, nearly every page still needs PostgreSQL. Shift spare app capacity to storage. Raising the database alone costs $68/hr in total.

## Goal 2 · Twelve deals at Lumen

The midnight sale at Lumen Outfitters brought shoppers to 6,000 pages. This morning the shop promotes just twelve deals, including Jo’s tent. Merchants are still marking prices down as shoppers open the links.

The two smaller apps now face about 200 requests per second. Both look in the same Redis cache before asking PostgreSQL. Can Jo trust the price she sees?

Serve 95% of pages within 200 ms. Both edits must be visible to their authors. Stay within $70/hr. No shopper may receive a stale price.

Redis absorbs repeated lookups, but every reply still crosses an app. Look at the queue that grew while the database was quiet. Which machines still handle every request?

Suppose Jo opens a tent page and the app saves a copy in Redis. A merchant then halves the price in PostgreSQL.

On the Redis panel, **On edit** controls how the app handles that cached copy.

Example prices after an edit

```
PostgreSQL: item 42 = $50
Redis: "item:42" = $100
```

Both apps check the same key. What price will Jo see if she refreshes before the old copy expires?

**Leave copy (write-around)** updates only PostgreSQL. The merchant avoids extra cache work, but Jo can still see $100 until the copy expires.

**Delete copy (invalidate)** removes the old copy after the database saves $50. The next shopper waits for a fresh lookup, then everyone can share the new price. This is **cache invalidation**.

**Update copy (write-through)** saves the price in both places before confirming the edit. Jo gets $50 without a cache miss, but the merchant waits for both writes.

**Redis first (write-behind)** confirms the edit quickly and writes to PostgreSQL later. It needs a cable from Redis to PostgreSQL. Until the write arrives, the merchant can read the old price, and a cache failure can lose the edit.

## What you learned

Thousands of different product pages give a cache few chances to reuse a copy. Twelve popular deals change the economics. Compare database work during each rush and check what a shopper sees after a price edit.

## Review notes

Redis and PgBouncer are wired on arrival. Share cache operations.
