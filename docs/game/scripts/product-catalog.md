# Orbit Books · Part 1 — The expanding catalog

*New Grad*

Orbit Books starts selling laptops and shirts. Fit new specifications into the catalog and keep supplier details accurate.

Jo wants a laptop beside her books. Which attributes belong to a single product and which belong to a shared supplier?

## Goal 1 · Back to school at Orbit Books

You’re the backend engineer at Orbit Books, an online bookstore. Every fall, students like Jo come to the site with a reading list and a tight budget.

Jo opens Lunar Atlas. She checks the author and page count against her course list to make sure she’s buying the right edition.

Until now, every item in your catalog was a book. When you designed the database, it made sense to give every product a column for the author and another for the page count.

This fall, your manager wants students to be able to buy a laptop along with their textbooks. She sends you the first listing to try on the site.

The supplier sent the specs Jo needs to compare laptops. You import the listing into a test copy of the shop.

The first laptop listing

```
Lunar Laptop  ·  $699
Memory         16 GB
Screen         14 inches
```

The preview shows the name and price, but both specs are missing. Your table’s **schema**, the set of columns and rules you defined for each row, has nowhere to put them.

You’re about to add columns for memory and screen size when your manager sends another file. The campus store wants to sell shirts, too. Now you need sizes and fabrics.

Can you give each product its own details and still show Jo the author and page count when she comes back for Lunar Atlas?

Return at least 95% correct within 200 ms.

Measure the installed design first. Check Storage work per request in the results.

| Request | Detail |
| --- | --- |
| Shirt | Size and fabric |
| Laptop | Memory and screen |

What work does the current design do to answer this request?

With **Category tables**, the name and price stay in one products table. Each category gets a second table for its own details.

What fits in a row?

```
products(id, name, price)
books(id, author, pages)
shirts(id, size, material)
laptops(id, ram_gb, screen_inches)
```

For the Lunar Laptop, the site matches product 42 to row 42 in laptops. Each category can require its own fields, but the site now reads two records to build one page.

Nullable columns let a field stay empty. One row can hold all six attributes, though each product uses just two. Our page builder sends every slot. A flexible record can instead carry just the fields that apply. We’ll try those next.

## Goal 2 · The first sale

The laptop listings are ready. Your manager emails a back-to-school discount to every Orbit Books customer. Jo opens two laptop listings side by side just as hundreds of other students arrive.

A new page request arrives every 34 ms. Can the catalog keep up without dropping any of the specs Jo needs?

In this exercise each record costs 24 ms to fetch and each attribute slot costs 4 ms to send. Even empty slots cost time in this particular response format. Watch how a queue builds when requests arrive faster than pages leave.

A **document** keeps related fields together, including smaller records inside it. MongoDB stores documents in a collection. Each product can carry just the fields it needs.

Pack one product together

```
{ id: 42, name: "Lunar Laptop",
  attributes: { ram_gb: 16, screen_inches: 14 } }
```

One fetch returns the page. The importer still needs to validate field names and types. A typo like rma_gb could otherwise hide the memory size.

Suppose each supplier sends Orbit Books a complete listing. The catalog team wants to save, edit and return that same nested record. In **MongoDB**, the document is the unit the team works with. A single update can change the screen and memory together.

That’s convenient while the details belong to one laptop. If a supplier changes its name, who finds and updates every document that mentions it?

Finance often asks for totals by supplier. In **PostgreSQL**, keep the price and supplier ID in ordinary columns for joins and put the varying specs in a **JSONB** column, a field that holds structured data.

You can keep existing reports and database rules. The trade-off is that a new field inside JSONB needs its own checks if you want the database to reject a misspelled spec.

MongoDB belongs to one family of **NoSQL** databases, the document stores. For this tutorial, both stores already have the same listings. Switching layouts skips the work of moving and checking real data.

Try the supplier’s document in MongoDB or keep the reports in PostgreSQL with JSONB. Both fetch one record and send two specs. How does that compare with the 34 ms between shoppers?

| Request | Detail |
| --- | --- |
| Category tables | Two records |
| Wide row | Six attribute slots |

What work does the current design do to answer this request?

## Goal 3 · One supplier, a hundred pages

After the sale, Jo sends Orbit Books a screenshot. Two laptops from the same supplier list different company names. Will the same company honor both warranties?

Your manager explains that North Mill just changed its name to North Works. Each of its 100 product listings holds a copy of the name, and only some have been updated.

The supplier wants every page corrected before the shop confirms the change. Traffic is quieter now. Each update takes 3 ms. How many updates will fit in 200 ms?

| Request | Detail |
| --- | --- |
| One supplier | North Mill |
| 100 products | Show North Works |

What work does the current design do to answer this request?

Copy gives each reader the name immediately. Reference keeps a supplier ID instead.

Who owns the name?

```
products[42].supplier_id = 7
suppliers[7].name = "North Works"
```

A reference costs another lookup per page. A PostgreSQL foreign key can require supplier 7 to exist. With MongoDB references the application must keep that link valid.

## What you learned

Memory belongs to one laptop model. A supplier name can belong to a hundred listings. Keeping specs with the product saved a read during the sale. Keeping the supplier separate made one edit enough to correct every page.

NoSQL covers several database families. A document database like MongoDB lets books and laptops carry different fields. PostgreSQL can do that too with JSONB. Start by asking what shoppers read together and what the shop needs to change together.

## Review notes

Compare PostgreSQL tables, JSONB and MongoDB documents. Retain puzzle.
