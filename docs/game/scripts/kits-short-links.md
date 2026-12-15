# Launch tickets · short links

Does a working ticket prove the model appears in its family list? Tiny Orbit has 800 codes and three new models. The printer wants to open each capsule by its exact code as soon as Node.js returns a receipt. The family list gets its own index entry. The first desk allows 60 ms per receipt and needs the complete list only at closing. Watch when the code starts working and when the list actually includes it.

Now an inspector checks both places before allowing the ticket to print. That crew can wait 100 ms. Keep the same codes and compare the two pieces available at confirmation. What would the printer see if the second lookup finished later?

After an early receipt, open **Family list**. Read the three newest codes, advance one box and open the same list again. Which moment does the printer see? Try removing the list entirely and compare the time of the first receipt.

## Study notes

RowStore maintains both lookups on one lane. The application probes the primary key and the actual list at confirmation, then checks listed keys again after update. The profile chooses the inspection time, costs and deadlines. A synchronous index and a later projection model distinct designs. An actual DynamoDB global secondary index cannot be switched to strongly consistent reads. See [DynamoDB read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html), [an interview example](https://www.datainterview.com/courses/system-design/design-url-shortener) and [the original printer](short-links.md).
