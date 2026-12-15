# 14 · The public parts desk

**Can visitors collect a cone plan without taking the private tank plan?**

Jo can request a copy of the nose cone. The fuel tank design belongs to staff. A guest knows both addresses. Four requests test both objects through NGINX and through a direct test cable left on Node.js.

Fit a part filter to either entrance. Compare a tank request at NGINX with the next one that skips it. Which machine actually stopped the copy? Taking out the test cable sends visitors through the gateway. A second filter at the application can protect both paths while the cable stays in.

## The master changes hands

Ada sends a new cone at 200 ms. At 220 ms Bo takes ownership. At 240 ms the edit reaches storage. Both sellers have valid badges. Should the old request still replace the cone? Check the next visitor’s copy, then let Bo submit a new cone and check again. Keep the private plan behind its filter.

An entrance check sees Ada on the original stamp. A condition in the database write can see Bo as it commits. Refusing every edit avoids a bad replacement but leaves visitors with the old model after Bo's update.

## Study notes

The existing engine owns delivery time, row storage and access decisions. The application filters parts on each connected path, checks the account against a record and clones or updates that record. The profile supplies stamps, handover, requests and expected contents. In this model withdrawing the second entrance routes both probes through NGINX. A denied operation should return an empty tray. The next clone independently tests the stored revision.

The access experiment follows [OWASP's per-request authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). The simulated update compares one row at its write boundary. PostgreSQL describes the related recheck for concurrent updates at Read Committed in [transaction isolation](https://www.postgresql.org/docs/18/transaction-iso.html).

### Playtest

On the 390 × 844 touch layout, leaving the bypass connected and filtering at NGINX returned the unauthorized fuel tank at 163 ms. Removing the cable reached 4/4 and the guest received an empty tray at 143 ms. A second tested win leaves the cable and filters at Node.js. In the handover test, checking the initial owner let Jo receive revision 2. Checking on write kept revision 1. Both then delivered Bo’s revision 3. Looking at the final copy alone would hide the mistake.

At the handover, open **Order**, **Before write** and **Refused** on the same attempt. Ada brought a cone even though the right answer is an empty tray. The 208 ms read and 240 ms write observed different owner stamps. Step to Jo’s next order and compare the revision a guest actually saw.
