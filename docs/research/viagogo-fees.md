# Viagogo buyer fees: research and data collection

Goal: from a Viagogo **lastSale** price (sales view, European events), work out the
**listing price the seller set**, so team sales can be compared with our users'
current listing prices.

Data files (fill in as you go):

- [viagogo-fees-checks.csv](viagogo-fees-checks.csv): one row per checkout check
- [viagogo-fees-sales.csv](viagogo-fees-sales.csv): one row per known sale (lastSale validation)

## What we know so far (2026-12-11, 11 logged-in checks)

**Fee formula (Europe, UK, Turkey): fits all 10 non-US checks to within 1 cent**

```
fee          = $2.74 + 41% x shown ticket price
buyer total  = shown ticket price x 1.41 + $2.74
```

US (one check, Las Vegas): fee = $2.74 + 12% x shown price. Needs more checks.

**Shown ticket price = listing price x r**, and `r` changes from event to event:

| r     | Events                                  |
|-------|-----------------------------------------|
| 0.578 | Dusseldorf ($170)                       |
| 0.595 | Dusseldorf ($250)                       |
| 0.711 | Istanbul, Belgrade, 2 unknown (default) |
| 0.738 | London, Hannover                        |
| 0.900 | Las Vegas                               |

- Quantity in the listing does **not** affect `r`.
- Country does **not** fully explain `r` (Dusseldorf and Hannover differ).
- At r = 0.711 the buyer pays about **listing + $2.74**.
- Guests pay more than logged-in buyers (same $430 listing: +$3.87).

**Reverse formula (to be validated)**

```
if lastSale = buyer total:   listing = (lastSale - 2.74) / 1.41 / r
if lastSale = ticket price:  listing = lastSale / r
```

**Real sales (2026-12-17, Max Amini, see the sales CSV)**

- Seller fee is a flat **10%**: payout = 0.9 x listing on all 3 sales.
- The sales view's "sold for" = **listing x k**, with no fixed part. In the
  Jan 4 event both sales give k = 1.3502 to the cent ($45 -> $60.76,
  $50 -> $67.51). The Dec 15 event has k = 1.2936.
- So the sales view uses a different basis from checkout (no +$2.74). A guess
  to test: sold for = shown price x 1.41.
- Practical reverse within one event: **k = our sold for / our listing**, then
  **other seller's listing = their sold for / k**.
- Face value (Dec 15: $25, Jan 4: EUR 30) might explain the different k, but
  that needs two face values within one event to test.

## Steps to collect the data

Use a logged-in buyer account with no sales or listings. Always select the whole
listing quantity. Record every check as one row in `viagogo-fees-checks.csv`.

1. **Event page vs checkout (most important).** For 3-4 listings already
   checked, record the price the **event page** shows for that listing before
   checkout (`event_page_price`). Is it the ticket price, the total, or
   something else? The extension reads the event page, so everything depends
   on this.
2. **Per event or per listing?** In one Dusseldorf event, check 2-3 more
   listings, including other sellers' if possible. Same ratio = `r` is per
   event. Different ratios = `r` is per listing, and the reverse calculation
   will not be exact.
3. **Does `r` change over time?** Re-check the same 3 listings (one Dusseldorf,
   one Hannover or London, one Belgrade or Istanbul) once a day for 3-4 days,
   at a similar time.
4. **Is the payout always 90%?** Fill in `payout` from the seller dashboard for
   the Dusseldorf ($170, $250) and Hannover ($399) listings.
5. **Fee formula at the extremes.** One listing under $25 and one over $800 in a
   normal (0.711) event.
6. **Is $2.74 tied to a currency?** Repeat one check with the buyer currency set
   to EUR, then GBP. A round number (for example EUR 2.50) means the fixed
   part is set in that currency.
7. **US rule.** 2-3 checks in US events to confirm $2.74 + 12%.
8. **What does lastSale show? (key validation)** In `viagogo-fees-sales.csv`:
   - Old $45 sale: note the event, then measure `r` for it today from one of
     your current listings. r = 0.914 would explain the $60.76.
   - Next team sale: measure `r` for that event right before or after it
     sells, then record the exact lastSale value, timestamp, quantity,
     currency, and whether it is per ticket or per order. Fill
     `predicted_total = listing x r x 1.41 + 2.74` and compare.
9. **Hand over the data.** About 15-25 check rows across 6+ events is enough to
   fit the final rule and decide how the implementation should calculate it.

## How `r` could be measured automatically later

For any event where one of our users has a listing: `r = shown price on the
event page / our listing price`. If step 2 shows `r` is per event, every lastSale
in that event can then be converted to a seller listing price, or our listings
can be converted to buyer prices and compared with lastSale directly.
