/* ------------------------------------------------------------------
 * Seat Tracker - help text behind every "?" button
 *
 * One source for the popup's help drawer, the sidebar and help/help.html,
 * so the settings screen can stay short and the explanations live here.
 * Exposed as SK.help.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const sections = {
    account: {
      title: 'Account and team',
      intro: 'Seat Tracker is shared by your team through one Supabase project. Events, sector lists and scans are shared; requests, numbers, notifications and topics belong to each person.',
      items: [
        { name: 'Signing in', text: 'Each person signs in on every PC they use, with the email and password the owner created. A PC that is not signed in shows nothing and scans nothing.' },
        { name: 'Your name', text: 'Shown to your team on scans and devices, e.g. "scanned 2 min ago by Ergi laptop".' },
        { name: 'This PC', text: 'Give each PC a name so you can tell from the popup which one is scanning.' },
        { name: 'Devices', text: 'Every PC signed in to the team, with a green dot while it is online (seen in the last 2 minutes). Any online PC scans for everyone and sends each person their own alerts.' },
        { name: 'Who scans', text: 'One PC at a time scans an event, chosen automatically. If it sleeps or fails, another online PC takes over within about one auto-check interval. With every PC off, nothing is scanned.' },
        { name: 'What others see', text: 'Everyone can see the team\'s events and scans. The popup only shows your own requests, and your alerts only go to you.' },
        { name: 'Sign-in expired', text: 'If a sign-in stops working you get a notification and a red banner; open the popup and sign in again. Nothing is lost.' }
      ]
    },

    requests: {
      title: 'Requests',
      intro: 'A request is one client\'s need in one sector of one event. Every request gets a permanent number (#1, #2 …) that is never reused, even after it is deleted.',
      items: [
        { name: 'Tickets', text: 'How many seats the client needs. Use − / + on the card or type a number.' },
        { name: 'Prices', text: 'Posttick only: click one or more price chips, or leave All prices. Seats at the picked prices may sit together in a block; a seat at any other price breaks it just like a taken seat. So "5 at 65€ + 55€" means five side-by-side seats that are each 65€ or 55€. By phone: price=65/55.' },
        { name: 'Side by side', text: 'On: the group must sit together in one block. Off: any free seats in the sector will do.' },
        { name: 'Block warn', def: '2', text: 'Running low when only one block still fits the group and it has at most tickets + this many seats. 10 tickets, warn 6 → low when the last fitting block has 16 seats or fewer.' },
        { name: 'Options warn', def: '3', text: 'Running low when this many or fewer groups still fit. 0 switches this rule off.' },
        { name: 'Client', text: 'A name or note. It is shown in the popup and sidebar and never sent in notifications.' },
        { name: 'Listing ID', text: 'Your viagogo listing for this request — the ID, or paste the whole my.viagogo.com link and only the ID is kept. The card then shows "Listing ↗", which opens your viagogo listings filtered to it in a new tab, and every alert about this one request carries a listing button on the phone and the desktop.' },
        { name: 'The card line', text: '"485 free · 36 options · +13,812 L (x1.6)": free seats (counting only the picked prices), how many separate groups of your tickets fit, and the profit with its win rate once the listing has been read on viagogo. "Listing ↗" sits in the row above, next to the status. Open the card for the rest.' },
        { name: 'Search', text: 'The search box finds requests by sector (code or name) or listing ID — in the popup across every event (archived too), in a sidebar within its event. In a sidebar it also lists the event\'s own sectors that match, tracked or not, with their free seats: click one to open it (the seat page on eBileta, the sector card on eFinity and Posttick). Esc clears it.' },
        { name: 'Done', text: 'Finished: no longer scanned or alerted. Reopen it any time.' },
        { name: 'Options', text: 'How many separate groups fit: for every block of free side-by-side seats, block ÷ tickets rounded down, added up. One 50-seat block for 10 tickets = 5 options; blocks of 20 and 12 = 3.' },
        { name: 'Blocks', text: 'A run of free seats next to each other in one row, found from seat positions (never seat numbers). A taken seat or an aisle — a gap wider than 1.75× the row\'s usual seat spacing — ends the block.' },
        { name: 'Status', text: '🟢 OK fillable · 🟠 LOW fillable but running low (see the two warns) · 🔴 SPLIT enough seats but no block fits · 🔴 SHORT fewer free seats than tickets · ⚪ NOT SCANNED no data yet (or a standing area) · 🟣 BOUGHT you have these tickets: it stands over the others, with no scans and no alerts (the Bought switch on the request, or on its listing).' },
        { name: 'Colour stripe', text: 'The stripe on the left of a card is the status colour. The pill next to the sector says which status it is, because SPLIT and SHORT are both red.' },
        { name: 'Toolbar badge', text: 'The number on the extension icon counts only open requests that need attention: orange = running low, red = at least one no longer fillable (SPLIT or SHORT). No number means nothing needs attention. Hover the icon for the counts.' }
      ]
    },

    events: {
      title: 'Events',
      intro: 'Events are grouped in the popup, each with its own number [1], [2] … used by phone commands. A ticket-site event (eBileta, eFinity, Posttick) is scanned and takes requests; one made with New event has no ticket site: it is never scanned and takes no requests, but lots, listings, sales and the price list work on it like on any event.',
      items: [
        { name: 'Adding an event', text: 'Nothing is added on its own. On an event page the sidebar offers "Track this event"; in the popup you can paste an event link under Add → Request and press Track, or pick an eBileta event from the "not tracked yet" group (you are asked first).' },
        { name: 'New event', text: 'Add → New event, for an event sold anywhere else: type, the type\'s fields (teams and competition; artist and tour; lineup), the title (built from them until you type one), the venue (search, or + New venue), the date and time (empty: TBA) in the venue\'s local time, status, viagogo and StubHub links, the original ticket link, the face-value currency and notes. Type, title, date and venue are required. A viagogo event already on another event, or a second event at the same venue, day and time, is refused; a missing link or an event that is over is only warned about.' },
        { name: 'viagogo links pair exactly', text: 'A listing, sale, last sale or stored scan whose viagogo event is in an event\'s viagogo links belongs to that event, with no guessing; title-and-date guessing is only for events with no viagogo link. When Save would give an event a viagogo link it did not have, it first says what already carries it (your lots, listings and sales, the team\'s, last sales, stored scans): Link and save moves them all, Back saves nothing. Taking a link away moves nothing back. A listing group whose viagogo event no event has offers Make this an event; on a viagogo page no event has, the drawer offers Create event from this page or Add to the event it guesses.' },
        { name: 'Add ticket-site link', text: '⋯ on an event with no ticket site → Add ticket-site link: paste its eBileta, Posttick or eFinity page, Load. The PC loads the event there, then says what Merge does: everything on it (everyone\'s lots, listings, sales, the price list, last sales, scans) moves onto the site event, which keeps the #number people know unless it has requests, lots, listings or sales of its own; then it can have requests and seat scans. Back merges nothing and takes away a site event loaded only for the question. A tracked site event at the same venue on the same day as a hand-made one, or sharing its viagogo event, asks under Same event? on top of Events: Merge… or Keep apart (for the whole team). In the app: Same as a tracked event… on its page.' },
        { name: 'Edit event', text: 'On an event with no ticket site: ⋯ → Edit event. On a ticket-site event: ⋯ → Edit event info, which changes everything but the site\'s title (viagogo matching and the phone commands read it). Anyone on the team can edit.' },
        { name: 'Venues', text: 'The team\'s venues: name, city, country, time zone (Europe/Tirane by default), type, capacity, other spellings and notes; sections and the drawn map are edited in the app. The time zone turns the local day and time into a real moment. The same name in the same city is refused. A ticket-site event gets its venue, day and time by itself, from the site.' },
        { name: 'Deleting an event', text: 'Only when nobody on the team has an open request, a lot, a listing or a sale on it: ⋯ → Delete event, or Delete in "events without requests" under the list. Its done requests are deleted with it. Otherwise it says what is there and whose, and offers Archive. Tracking a ticket-site event again later brings back the same number. By phone: del event=4.' },
        { name: 'Scan', text: 'Scan always reads the site again for the sectors that have open requests — even if another PC just did — and counts as the event\'s auto-check, so the next one comes a full interval later on every PC. Scan all reads every sector (eBileta skips sectors its own list shows as sold out).' },
        { name: 'Auto-check per event', def: 'the Settings default', text: 'Give a priority event a short interval and a quiet one a long one: ⋯ on the event → Auto-check (Default, Off or every 1–60 min), or click "auto every … min" under its title. Blue means the event has its own interval. By phone: set event=1 poll=2, poll=0 for off, poll=default to follow Settings.' },
        { name: 'Archive', text: 'Hides an event from the popup for you only, without touching its requests or lots. Adding a request to it brings it back.' },
        { name: 'Health', text: 'If scans of an event keep failing (site down, logged out) a red line appears under its header until a scan works again.' }
      ]
    },

    features: {
      title: 'Features per event',
      intro: 'Each person picks, on each event, what they want from it: ⋯ on the event → Features… (the popup), Features in the viagogo drawer\'s bar, or Features on the event\'s page in the app. A tick turns a feature on with no request, listing or open page needed. The work a tick causes (sweeping seats) is done by one PC for the whole team, and everyone sees its data; the alerts go only to the people who ticked. Requests work as before: a request still gets its sector scanned and its alerts.',
      items: [
        { name: 'Watch seats', text: 'A PC sweeps every on-sale sector of the event at its sweep pace — the event\'s own Sector sweep, else the team default (30 min) — on every site, eFinity and Posttick included. The map, the Sectors tab, the badges and the drawer\'s free-seat column fill in, and Sectors on sale and Scan failing have something to judge. The line under it says how many requests an hour the team\'s sweeps cost, per site. Sector sweep Off on the event wins: Sweep: Default turns it back on.' },
        { name: 'Sectors on sale', text: 'Pushes you when a sector that had no free seat has some. Since 7.15.0 it comes only from the events where you ticked it (it went to the whole team before; at the switch it was ticked for everyone on the events that existed then).' },
        { name: 'Scan failing', text: 'Pushes you when this event\'s scans keep failing, and when they work again. Whoever has an open request on the event still gets it without ticking.' },
        { name: 'In my summary', text: 'One line for the event in your daily summary: sectors on sale, free seats and when it was last scanned. Needs Summary set to Daily (Notifications).' },
        { name: 'Scan reminder', text: 'Each linked viagogo event with no stored scan in the last 3 hours goes on "Not scanned lately" (top of Events here, and on the app\'s Now), with one push when it turns stale. Open it on viagogo and the drawer scans it, as it always does. No new viagogo traffic: viagogo scans still happen only on an open page.' },
        { name: 'Last sale', text: 'A push for each last sale read for the event ("just sold · E106 · 3 tickets · $82.24"). Left out of the last-sales scan by the team: Put it back.' },
        { name: 'Estimated sales', def: '4 tickets', text: 'A push when a newly stored scan shows at least this many tickets gone since the stored scan before (listings gone plus tickets fewer on the ones that stayed), with what they were worth at the old prices.' },
        { name: 'Cheapest moved', def: '10 %', text: 'A push when a newly stored scan shows a section\'s cheapest listing moved at least this much, down or up. Only against the same viewer\'s scan before (signed out against signed out, or signed in by the same person), because viagogo shows every signed-in seller their own prices. Sections that came or went don\'t count.' },
        { name: 'A box\'s note', text: 'Greyed: the event lacks what the box needs (a ticket site, a viagogo link) — it can\'t be ticked until it has it. Not running: the event is over or cancelled (postponed keeps running), or the team switched the work off. Paused: you archived the event. Waiting: nothing scans the event yet — tick Watch seats, or add a request. Ticks are kept through all of it and run again when they can.' },
        { name: 'Who sees your ticks', text: 'The team does: each box says who else has it on, and the event shows "Features: Watch seats — you, Ana · Last sale — Aldo". An event with any tick of yours is one of your events: on top of Events here, on the app\'s Now and in the phone\'s events list.' }
      ]
    },

    appearance: {
      title: 'Appearance',
      items: [
        { name: 'Theme', def: 'System', text: 'Light or dark background for the popup, the on-site sidebar and the badges. System follows your computer\'s setting.' },
        { name: 'Sidebar', def: 'Push page', text: 'Push page: the site gets narrower while the sidebar is open, so it never covers the seat map. Overlay: the sidebar slides over the right side of the page, like a drawer. Some sites have fixed headers that do not move with Push page — switch to Overlay if a site looks wrong.' }
      ]
    },

    panels: {
      title: 'On-site panels',
      intro: 'What the extension adds to the ticket sites. Everything is on by default.',
      items: [
        { name: 'Show on sites', text: 'Master switch. Off removes every sidebar and badge from every site; the popup, scanning and alerts keep working.' },
        { name: 'eBileta · sector list page', text: 'The sidebar on an event\'s sector list: that event\'s requests, the add form and the scan buttons.' },
        { name: 'eBileta · seat page', text: 'The sidebar on a sector\'s seat map: free / gone / longest block, the "blocks of at least N" finder (click a block to outline it on the map) and the requests tracked in that sector.' },
        { name: 'eBileta · badges', text: 'The − qty + pill on every sector, and a badge on the stadium map over every sector you track, reading "sector | tickets wanted" (for example "L2 | 2"). Clicking the number (or a map badge) opens that sector\'s seat page; − and + change the tickets. The "Wanted / free" switch in the map\'s corner puts both numbers on every badge: tickets wanted / seats free from the last scan ("L2 | 2/43"; "?" when not read). It is remembered on this PC. Hovering any sector of the map shows its seats free (of how many, longest block, when read) and each of your requests there with its options.' },
        { name: 'eBileta · removed sectors', text: 'eBileta takes a sector off its event page a few days after it sells out. A tracked event keeps it: it is listed under the sector list as removed, with its last known price and the − qty + pill, so a request (tickets you bought there) can still be added. It is never scanned again unless the page lists it again. eBileta also takes its shape off the stadium map: the outline is kept with the sector and drawn back, dashed, with its badge where it always was. Clicking it opens nothing, since there is no seat page left. A sector lost before this came in returns when you open its seat page.' },
        { name: 'eBileta · price groups', text: 'Above the free-seats strip, one chip per price (the sector\'s top rate from its last scan), dearest first, removed sectors included. Click one to keep only those sectors in the strip, the drawer and the map — the rest of the map fades; click it again for every sector.' },
        { name: 'eBileta Kosovo', text: 'eu.ebileta.al runs the same software as eBileta, so it gets the same sector list sidebar, seat page and badges, switched separately. Its prices are in euro.' },
        { name: 'eFinity · seat map page', text: 'The sidebar on the event map, with a sector card when you pick a sector.' },
        { name: 'eBileta · checkout', text: 'On the confirmation page (trans/transazione.do) a drawer at the bottom lists every ticket with its last name, name, birth date and email. Pick one of your buying accounts or type in the "All tickets" row, then Apply to all; or change one ticket in its own row. "+ New account" saves another email you buy with (email, names, birth date — taken from the "All tickets" row if typed there) and picks it. It only fills eBileta\'s boxes: nothing is sent until you pay. Add purchase records the order in the buy tracker: the account (the one eBileta names as the client is picked), one purchase per sector at the price paid with the fee, the order code and the request it fills.' },
        { name: 'eFinity · badges', text: 'A badge over every sector that has an open request: tickets requested and the status colour. Click one to open its sector card.' },
        { name: 'Posttick · seat map page', text: 'The sidebar on the event page. Clicking a block zooms the real map to those seats and outlines them.' },
        { name: 'Posttick · badge strip', text: 'One badge per sector under the map. Click one to zoom the map to that sector and open its card.' },
        { name: 'viagogo · listing confirmed page', text: 'Right after you list tickets on viagogo, the sidebar reads the listing — tickets, section, listing ID — and fills Add a request with it. The event is matched by date and name; the event and sector you add it to are remembered for that event\'s next listing, for the whole team. Nothing is added until you press Add request, and a listing that is already a request says so instead.' },
        { name: 'viagogo · my listings page', text: 'On my.viagogo.com/listings each listing card gets one Seat Tracker line — its request, status, profit in lek and win rate, and what your teammates ask for the same sector (red when one of them is under you) — and the sidebar lists them with totals. Cards without a request can be added from there; a card that is a request carries "Delete request", which asks first and removes only Seat Tracker\'s request, never the listing on viagogo.' },
        { name: 'viagogo · event page drawer', text: 'On every www.viagogo.com event page, a drawer at the bottom reads the whole listing list and ranks every section by viagogo\'s display price, with your listings, the gap to the cheapest and graphs. A search box narrows the table to the sections you are looking for. Local to the tab; a refresh clears it. See the drawer\'s own ? for details.' },
        { name: 'Scan and store viagogo event pages by themselves (once an hour for the team)', text: 'This PC only, on by default. Opening a viagogo event page with no viagogo filter on, the event drawer scans it by itself when no scan of the event was stored in the last hour by anyone, and stores the scan for the team unless it adds almost nothing. Stored scans are the team\'s; after 7 days a day\'s scans become one daily record. Needs Seat Tracker sign-in. Off: the drawer only scans when Scan is pressed, and stores only when Save scan is.' },
        { name: 'Events you have not tracked', text: 'Looking at an event page never adds it. The sidebar shows a "Track this event" card; badges and requests appear once you press it.' },
        { name: 'Collapse', text: 'Click anywhere on a sidebar\'s header (or ›) to collapse it to a tab on the right edge of the page. It remembers whether it was open, per site.' }
      ]
    },

    money: {
      title: 'Money',
      intro: 'Profit per request, from your viagogo listing and the price on the ticket site. Everything is shown in lek.',
      items: [
        { name: 'viagogo prices', text: 'Open my.viagogo.com/listings. Every listing card is read — price per ticket, what you get, tickets left, section, listing performance — and matched to the request with that Listing ID. Scroll viagogo\'s list to load more; each listing is read as it appears. A card without a request gets "Add as request". Nothing on viagogo is clicked.' },
        { name: 'Buy price', text: 'Read from the ticket site: eBileta\'s section price ("Rates from … to …", the higher one, read by every scan), Posttick\'s picked prices (or the section\'s), eFinity\'s sector price. When a site shows none, type it on the request. A typed price always wins.' },
        { name: 'Lek', text: 'Every amount converts to lek at the rate of the day it was read. Rates come every 12 hours from Iliria\'98 (iliria98.com, its buy rate, with the time it last updated them) for the whole team; a day keeps its latest; type a rate in Settings → Money to fix it.' },
        { name: 'Profit', text: 'What viagogo pays for the tickets still listed, minus what they cost: (You\'ll get ÷ tickets − buy price) × tickets, in lek.' },
        { name: 'Win rate', text: 'What you get ÷ what the tickets cost, after the profit, like (x1.6). Under x1 is a loss; close to x1 it keeps two decimals, so a small loss shows as (x0.98), never (x1.0).' },
        { name: 'Break-even', text: 'The viagogo price at which you neither win nor lose. A listing priced below it is marked "below break-even" on its card.' },
        { name: 'Price calculator', text: 'At the bottom of the sidebar on every site: type what the tickets cost and what you would ask, each in its own currency, and it works out the payout, the profit per ticket and in all, the win rate and the break-even ask. viagogo\'s share starts from what your own listings pay out and can be typed over. As soon as a buy price is in, it also offers the asks that would bring back ×1.5, ×2, ×2.5 and ×3 of what the tickets cost — press one to use it. Nothing is saved to a request — it is for thinking before you list.' },
        { name: 'Calculator on a listing', text: 'On each card of your viagogo listings page: type another sell price and see what it would pay out and earn, next to what the listing earns now, with the break-even and the asks for ×1.5, ×2, ×2.5 and ×3. It changes nothing on viagogo.' },
        { name: 'Team prices', text: 'Teammates see your sell price per section — on their requests, in Add a request, on each card of your viagogo listings page (on viagogo\'s own card as well as in the sidebar, red when someone is under you), in the popup\'s Team section and in the event drawer. Only you see your payout and profit.' },
        { name: 'Sold for someone else', text: 'Tickets you sell for a teammate, or for someone outside the team, are marked in the app: on the lot, one ticket, the listing or the sale. A listing or sale holding them carries an orange "for Ana" pill here, and only your share counts in your totals: the popup\'s groups, the listings page and My Sales show the rest as "+ 2 tickets for others". A teammate\'s part counts in their statistics, an outsider\'s in nobody\'s. Once the money reaches your bank, the sale reads To pass on until you record handing it over in the app; then it is Done. Marks, handovers and what you owe are set and seen in the app only.' },
        { name: 'Handed to a teammate', text: 'In the app, a lot (or some of its tickets) can be handed to a teammate for good: Transfer to a teammate on the lot. They accept it with one of their own buying accounts, and from then on it is their lot, with its PDFs and its cost, in their totals; it leaves yours, on every PC. Only tickets not sold, reserved, listed or shared go (take them off listings first, or sell them for the teammate instead).' },
        { name: 'Telling the team', text: 'Nothing about prices is ever sent on its own. "Tell the team" (in the drawer, on a listings card, or in the popup\'s Team section) sends what you type to the teammates you tick, on their phone and their PCs. Their own switches, mute and quiet hours still decide how it arrives.' }
      ]
    },

    market: {
      title: 'viagogo event drawer',
      intro: 'On any viagogo event page, a drawer at the bottom reads the listings and ranks every section by viagogo\'s display price. A scan lives in this tab and a refresh clears it — unless it is saved (by itself, or with Save scan), which keeps it on this PC to compare with later.',
      items: [
        { name: 'Before scanning', text: 'Remove viagogo\'s filters (quantity, price, features) and leave no section picked on the map, so the list shows every listing. Scan stays off while a section is picked.' },
        { name: 'Scan', text: 'Presses "Show more" until it is gone, then reads every listing in the list and sorts each into its own section. Stop ends it; what was loaded so far is still read. It gives up after 20 minutes.' },
        { name: 'By itself', text: 'With "Scan and store viagogo event pages by themselves (once an hour for the team)" on (popup → Settings → On-site panels, this PC, on by default) and signed in to Seat Tracker, opening an event scans it by itself, at most once an hour per event for the whole team, whoever and whatever PC: not when a scan of the event was stored in the last 60 minutes, nor while another PC is scanning it or found nothing new there in the last hour (the note under the bar says which). It starts once no viagogo filter is on, the list is on the page and the tab is in view, once per page load and event, and waits while viagogo\'s bot check has paused this PC. A complete scan is then checked against the latest stored scan of its kind (signed in or out, currency): it is stored for the team unless almost nothing changed (2 listings or fewer, tickets for sale and every section\'s cheapest within 2% and 3%, no section come or gone); one a day is always stored. A Scan pressed by hand while no scan was stored in the last hour counts as that hourly scan. A stopped scan, one cut off at 20 minutes, or one made with filters on is never stored.' },
        { name: 'Display prices', text: 'viagogo shows each seller a different "relative" price, so everything here is the price the page shows. Ranking and graphs use every listing in the section, whatever the quantity.' },
        { name: 'Your listings', text: 'Marked "Your listing" by viagogo; each counts in its own section. Profit next to them comes from your listings page (the real price), when that listing has been read there.' },
        { name: 'Real prices', text: 'The last column is what you and your teammates actually set, read from your own viagogo listings pages — not viagogo\'s display price. "Yours shown" is the display price of your listing in the same section, so the two rarely match.' },
        { name: 'Only us', text: 'A section marked "only us" has nothing in it but your team\'s listings — room to raise. Teammates\' rows are found by their row label or how many tickets are left, never by price (viagogo shows every viewer different prices); one that cannot be pinned to a row is still counted, and a price older than a week never counts at all.' },
        { name: 'Rank and gap', text: 'Rank: your cheapest listing among all listings of the section (ties share a rank). Gap: how far its display price is from the nearest seller who is not you. Green and negative means you are the cheapest and that is the room you have to raise; amber is just above them, red is more than 10% above. A dash means nobody else is listed there.' },
        { name: 'By price', text: 'Every listing of every section in one list, cheapest first. Tickets keeps the listings that sell that many. Sector price keeps the sections whose ticket-site sector costs that much: the tracked event\'s price list (typed in the app), else the site\'s price, else what you paid; on an untracked event, the linked face values. "No price" is the sections none of these covers.' },
        { name: 'Graphs', text: 'The overview puts every scanned section on one price axis: grey dots are other listings, blue ones yours. Click a section for its own graph and every listing in it.' },
        { name: 'Search', text: 'The box above the table narrows it to the sections whose name matches what you type ("E1" leaves E101 and E106), or to the one section a listing ID is in. The overview graph follows the search; the tiles above it always count everything scanned. Esc clears it, and so does a refresh.' },
        { name: 'Closed until you open it', text: 'The drawer starts as a bar at the bottom of every event page and only opens when you press its arrow. Its height and sorting are remembered between pages; being open is not.' },
        { name: 'Kept until refresh', text: 'What was read stays in this tab; after 30 minutes the sections turn grey. Scan again replaces everything. Clear forgets the event; refreshing the page clears it — saved scans stay.' },
        { name: 'Daily records', text: 'Once a day (a UTC day) is more than 7 days old, its stored scans become one daily record per event, and the scans go: per kind of viewer, the day\'s first and last listings, tickets and prices, the cheapest and dearest price seen, listings and tickets added, and estimated sales — listings gone and tickets fewer between stored scans, with what they were listed at, so a price per sold ticket. "Estimated": viagogo does not say why a listing went, so one taken down counts too, and a small one that came and went between two stored scans is never seen. A day nobody opened the event has no record. The app shows them per event; charts come later.' },
        { name: 'Save scan and Changes', text: 'Stored scans are the team\'s: every PC and the app see them, with who stored each. Save scan stores the scan on screen by hand (signed in to Seat Tracker, complete, with no viagogo filter on). It is checked against the latest stored scan first: when almost nothing changed it warns you and asks twice. With a scan stored, it asks whether this one replaces the latest stored scan or is added as a new one. A refresh does not clear them. × deletes the newest stored scan only, for the whole team (an undo); there is no Reset. The Changes tab lists the team\'s stored scans of the last 7 days with a box: tick two or more (by default the newest two). Two are compared listing by listing: new listings, removed ones (sold or taken off), prices that went down or up, and listings whose ticket count changed, per section and in total. Three or more become a timeline, oldest on the left: each section\'s cheapest price and listings in every scan, and, opened, each listing\'s price in every scan. This PC keeps the listings of the newest 2 stored scans; an older one\'s come from Supabase when it is ticked. Signed in, listings are paired by their ID. Signed out they have none, so a listing is paired with one that looks the same (section, row, features), marked "matched by look". A signed-in scan and a signed-out one cannot be compared on price: viagogo shows every viewer its own prices.' },
        { name: 'Stands', text: 'On a tracked eBileta event (or when the sections are named like Air Albania\'s), chips filter the sections by stand: N, E, S, V and W by the code\'s letter, and Corners — N106, N206, N207, E101, E201, E202, E210, E109, E211, S201, S101, S202 — which are in no other stand. Several can be on at once; All clears them. The same chips filter By section, By price and Changes.' },
        { name: 'Prices for "No price"', text: 'On a tracked event, the "No price" chip of By price lists the sections without a sector price, with a box for one. Set price puts it on the event\'s price list — the team\'s, the one the app\'s Price list shows. A section the event has no sector for (eBileta took it off its page before Seat Tracker kept removed sectors) gets Save section instead: it goes back on the event as a removed sector, with its price if one is typed. Its id comes from another tracked event in the stadium when one knows it; otherwise it gets a stand-in id, has no seat page, and gives way to the real sector (its price and requests moving with it) if eBileta ever lists it again.' },
        { name: 'Tracked events', text: 'When the event is one of your Seat Tracker events, the table also shows eBileta\'s free seats in that section.' },
        { name: 'Score', text: 'The top of the Listings tab scores the event from 0 to 100: "Score 82 · best E106 91 · N105 88 · S101 84 · 9 of 12 sections priced", and under it the margin line. Each section with a face value has its own score; the event\'s is their average, weighted by tickets listed. Tap a score for how it is made: the multiplier and its base score, then each adjustment. No listings on the event: Under review. A section with fewer than 3 listings is marked "low data". A section with no face value shows — and is left out.' },
        { name: 'Multipliers', text: 'Once a section has a face value, every listing in it shows its multiplier, in the score\'s colour: what the seller gets over the face value (x2.1). What the seller gets is the price on the page plus the margin (what it is listed at), less viagogo\'s cut: price × (1 + margin) × (1 − cut). After the multiplier comes what the listing is listed at ("$80 x1.8 ($100)"); its tooltip says how the multiplier is made. A section\'s multiplier is at the cheapest 25% of its tickets. A section with several face prices shows it as a range, against the dearest and the cheapest (x0.46–1.9); the colour and the score follow the price in use. x1 is 40, x1.5 is 65, x2 is 80, x3 is 90, x4 is 100; above x4 it shows 100+. Then profit, demand (tickets sold in the last 7 days, from the stored scans) and competition (tickets listed, and how far the cheap ones undercut the median) add or take off a few points each.' },
        { name: 'Face values', text: 'Only face values count, never what anyone paid. A section is scored with the price kept on this PC with Use here; else the team\'s price for it (Save for team on an event with a ticket site); else the dearest it is known to have: the team\'s price list of the event that links this viagogo event, then the ticket site\'s own price, then a face-value code linked on this PC (Face value tab). Every known price shows as a label, in the section\'s detail and the prices panel.' },
        { name: 'Margin', text: 'viagogo shows every viewer a lower price than the one listed. viagogo shows each viewer prices relative to them, so the margin is measured only from your own listings in the scan, the rows viagogo marks "Your listing" ("from 3 of your listings": yours at $90 shown at $72 is 25%, as 72 × 1.25 = 90); a teammate\'s never counts. With none, the last measured one from a stored scan ("from the 4 Dec scan"); else the team default ("default", 25%). The margin is in a box on the line: one typed there is kept on this PC for every event and beats the measured one, still shown beside it; Auto lets it go. viagogo\'s cut is 10% unless the team changed it.' },
        { name: 'Score filter and Best score', text: 'Score keeps the sections at Any / 50+ / 80+ / 90+; in By price it goes by each listing\'s own score. Best score sorts by it. Both are remembered like the other filters.' },
        { name: 'Prices', text: 'Add prices while sections have no face value, else Prices (in the score line, or the "No price" group of By price), opens a row for every section with listings: its box holds the price the score uses, its known prices are labels (click one to use it: a section with three prices can be scored at the middle one), and it says where the price comes from. A paste box ("A 30, B 45, VIP 120" fills them; names it does not know are listed) and the currency. Use here keeps on this PC, for this viagogo event until the day after it, the prices that differ from the team\'s and the automatic ones, and scores with them at once. Save for team sends the prices you changed and the ones kept on this PC: on an event with a ticket site, as the team\'s price per viagogo section (every PC and the app score with it; the site\'s prices and the price list stay as they are; a box put back to the automatic price, or emptied, drops it); on a hand-made event, or with none, onto the team\'s price list (with no event linking this viagogo event it makes one from the page, asking only for what it cannot find, like the venue; sections the venue does not list are added to it). It asks first when the drawer only guesses the event. Use here prices for what was saved are dropped.' },
        { name: 'Stage', text: 'Signed in, on a viagogo event one of your events links: Tracked (it has a ticket site), Listed (a team listing is live on it), Holding (you have tickets on it; yours only), else Under review. Passed, set by hand on an event with no ticket site, is for the whole team and holds until a team listing appears or goes or the event gets tracked; your own Holding still shows over it, for you.' }
      ]
    },

    vgscore: {
      title: 'viagogo score',
      intro: 'Shared with the team: how the drawer and the app score viagogo listings against face value. See the viagogo event drawer for what the score means.',
      items: [
        { name: 'Default margin %', def: '25', text: 'Used when the scan shows none of your own listings to measure it from, nor any stored scan before it. With the event known, a link to where its tickets are bought (Buy on eBileta, or a hand-made event\'s ticket link).' },
        { name: 'viagogo cut %', def: '10', text: 'What viagogo keeps of the listed price.' },
        { name: 'Profit / Demand / Competition weight', def: '8 / 8 / 6', text: 'The most points each can add to or take off a score (0 to 20; 0 turns one off).' }
      ]
    },

    scanning: {
      title: 'Scanning',
      items: [
        { name: 'Auto-check', def: '5 min', text: 'Shared with the team. The default for every event: every N minutes the sectors with open requests — everyone\'s — are re-scanned by whichever PC is online. 0 turns it off. An event can have its own interval (⋯ on the event in the popup). Only runs while a PC is on, with Chrome open and awake.' },
        { name: 'Scanning once for everyone', text: 'A sector is scanned once and the result serves every request in it, whoever\'s PC took it. Pressing Scan (or sending a scan command) always reads the site again and counts as that event\'s auto-check on every PC. Adding or editing a request reuses a scan that is still fresh instead of reading the site.' },
        { name: 'Side by side', def: 'on', text: 'The default for new requests.' },
        { name: 'Block warn / Options warn', def: '2 / 3', text: 'The defaults for new requests. See Requests for what they mean.' },
        { name: 'New-event check', def: '30 min', text: 'eBileta publishes a list of all its events. Every N minutes it is read and any event not seen before sends a "New event" notification. The very first check only records what is already there. 0 turns it off.' },
        { name: 'Politeness', text: 'Requests to the sites go out one at a time, at least 0.8 s apart, whatever asked for them.' },
        { name: 'Connection problems', text: 'When syncing with the Seat Tracker server (Supabase) keeps failing, an orange box says which case it is: this PC is offline, or it is online but something (a VPN, firewall, network filter, blocker extension, or a Supabase outage) stops it reaching the server. It shows since when and the browser\'s own reason, retries every 30 seconds, and disappears by itself after the next good sync. Retry now tries at once. One failed sync right after waking from sleep is not shown.' }
      ]
    },

    notifications: {
      title: 'Notifications',
      intro: 'NOTIFICATIONS.md in Seat Tracker\'s project on GitHub (github.com/ergi88/seat-tracker-extension) describes every case with examples.',
      items: [
        { name: 'The grid', text: 'Each kind of notification has its own Desktop and Phone switch. Phone needs a ntfy topic (Phone section).' },
        { name: 'Tickets available now', text: 'A request that was not fillable (SPLIT, SHORT) became OK or LOW. Top priority on the phone.' },
        { name: 'Running low', text: 'A request went from OK to LOW, or is LOW and its options dropped further.' },
        { name: 'Back to OK', text: 'A request that was LOW is OK again, e.g. "🟢 #2 C TRIBINE ×12 OK — 4 options".' },
        { name: 'Does a warning repeat?', text: 'No. Each alert is sent when the status changes. A request that stays LOW only alerts again if its options drop further; one that stays unfillable does not alert again. Use Summary for a regular reminder of everything.' },
        { name: 'No longer fillable', text: 'A request that was OK or LOW became SPLIT or SHORT.' },
        { name: 'Scan failing / working again', text: 'Sent once when an event\'s scans start failing, and once when they work again — never on every failed scan. It goes to whoever has an open request on the event, and to whoever ticked Scan failing in its Features.' },
        { name: 'Sectors on sale', text: 'A sector that had no free seat has some. Only from the events where you ticked Sectors on sale in their Features.' },
        { name: 'Last sale on viagogo', text: 'A ticket sold on viagogo, on an event where you ticked Last sale.' },
        { name: 'Estimated sales', text: 'Tickets gone between two stored viagogo scans, on an event where you ticked Estimated sales, from the number you set there.' },
        { name: 'Cheapest moved', text: 'A section\'s cheapest viagogo price moved, on an event where you ticked Cheapest moved, from the % you set there.' },
        { name: 'Not scanned lately', text: 'A viagogo event you ticked Scan reminder on has no stored scan for 3 hours. Once per stale stretch.' },
        { name: 'New event on a site', text: 'The new-event check found an event that was not listed before.' },
        { name: 'No tickets yet', text: 'A ticket you bought still has no PDF (or a mobile transfer is not marked Received) 7 days before its event, and again 2 days before. It says Listed or Sold when some of them already are. Sent once at each step.' },
        { name: 'Reservation not confirmed', text: 'A reservation you marked on a listing is still not confirmed 48 hours later: check viagogo, then Confirm or Cancel it. Sent once.' },
        { name: 'Double sale risk', text: 'The highest alert: a ticket you sold (or maybe sold: a sale that has not said which tickets it took) is still on another active listing, e.g. sold on viagogo and still on StubHub. Every minute until it is off, through mute and quiet hours, on your phone and on every PC of yours (pop-up, alarm sound, red badge and banner). It cannot be switched off. Take the listing down on its market, then Done (here or in the app), or Taken off on the phone push.' },
        { name: 'Shared tickets sold', text: 'Tickets you bought with teammates (shared in the app: one pays, the tickets are split): a sale of them by anyone, anywhere (viagogo, StubHub, elsewhere, a confirmed reservation, or maybe sold) goes to every partner at once, the seller too. Once per sale, top priority, through mute and quiet hours, on the phone and on every PC (a pop-up that stays, alarm sound). It cannot be switched off. It says which listings still hold them: take yours down, and call the others.' },
        { name: 'Shared tickets: the double sale risk', text: 'A shared ticket that sold must come off every partner\'s listings. Each partner gets their own alarm; a partner\'s listing reads "Call Alex: it must come off Alex\'s viagogo listing", with no viagogo link. Any partner\'s PC that is on pushes it to all of them, so nobody waits for their own PC. Done (here or in the app) and Taken off are anyone\'s, for anyone\'s listing. A listing of yours holding shared tickets has a green Shared pill.' },
        { name: 'Your tickets\' alerts', text: 'These come only from a PC where you are signed in (your tickets are yours alone), except shared tickets, which any partner\'s PC sends to all of them. No tickets yet and Reservation not confirmed: every 10 minutes, held by quiet hours and mute until they end. Double sale risk: every 30 seconds, never held. Shared tickets sold: at once, never held.' },
        { name: 'Summary', text: 'Every open request, one line each, grouped by event. Off, after each event\'s auto-check (that event\'s requests), or once a day at the time you pick (all events). The daily one also gets a line for each event where you ticked In my summary.' },
        { name: 'Quiet hours', text: 'Between these times nothing is pushed to the phone. Desktop notifications still show. "Let Tickets available now through" keeps that one alert coming.' },
        { name: 'Mute (snooze)', text: 'The bell in the popup header, or the "mute 60" command, silences every alert — desktop and phone — for that long. Phone commands still answer. "unmute" ends it early.' },
        { name: 'Cooldown', def: '10 min', text: 'The same alert for the same request is not sent again within this many minutes. Stops a seat bouncing in and out of someone\'s cart from spamming you. 0 turns it off.' },
        { name: 'Confirm "No longer fillable"', def: 'on', text: 'Only send it when two scans in a row agree. Seats held in a cart for a minute then do not alert — the cost is that a real sell-out is reported one scan later.' },
        { name: 'Buttons', def: 'on', text: 'Phone: Open map, Scan again, and Mark done when the alert is about one request. Desktop: Open map, Scan again. When the alert is about one request with a Listing ID, "Viagogo listing" (phone) and "Open listing" (desktop) take Open map\'s place — tapping the notification itself still opens the map. On a repeating warning, Stop takes the place of Mark done (phone) and of Scan again (desktop). Scan again, Mark done and Stop send a command to your shortcuts topic, so they need one.' },
        { name: 'Repeat warnings until Stop', def: '15 min', text: 'Running low, No longer fillable and Scan failing come back every N minutes for as long as the trouble lasts and nobody presses Stop. Stop ends the reminders for you only and changes nothing about the request; they end by themselves when it recovers, and start again if the warning gets worse. Reminders ignore mute and quiet hours — the first alert does not. 0 turns repeating off.' },
        { name: 'Your own edits', text: 'Adding a request, or changing what it needs (tickets, price, warns, sector, side by side), only records a new starting point, so your own edit never alerts. Example: raising a request from 4 to 8 tickets can turn its card LOW with no notification — that is expected. From then on, changes on the site alert as usual.' }
      ]
    },

    phone: {
      title: 'Phone',
      intro: 'Phone alerts and commands use ntfy — free, no account. Install the ntfy app and subscribe to your ntfy topic.',
      items: [
        { name: 'ntfy topic', text: 'Where YOUR alerts and command answers arrive; each person has their own. Anyone who knows the name can read it, so make it long and hard to guess. Test sends a message right away.' },
        { name: 'shortcuts topic', text: 'Where your phone sends commands (the iPhone Shortcut posts here). Whichever PC is online reads it every 30 seconds, runs the command as you, and answers on your ntfy topic. Anyone who knows it can change your requests — keep it secret and different from your ntfy topic. Empty turns commands off.' },
        { name: 'The get link', text: 'Open it on your phone to get every open request back as a push. Add it to your home screen.' },
        { name: 'Try a command', text: 'Runs a command here, shows the answer and also sends it to your phone. COMMANDS.md in Seat Tracker\'s project on GitHub lists every command.' },
        { name: 'Links', text: 'In a command link spaces become +, names with spaces use _, and never use & or #.' },
        { name: 'ntfy server', def: 'https://ntfy.sh', text: 'Only change this if you run your own ntfy server.' }
      ]
    },

    backup: {
      title: 'Backup',
      items: [
        { name: 'Export', text: 'Saves events, requests, their numbers and your settings as a JSON file. Scan results are not included; they are re-read.' },
        { name: 'Import', text: 'Adds the requests from a file; nothing already here is removed and a request imported before is skipped. It also reads the exports of the three old extensions (eBileta, eFinity, Posttick). Old requests get new numbers, and from old files only the ntfy and shortcuts topics are copied, into topics that are still empty.' }
      ]
    }
  };

  const order = ['account', 'requests', 'events', 'features', 'appearance', 'panels', 'scanning', 'money', 'market', 'vgscore', 'notifications', 'phone', 'backup'];

  SK.help = { sections, order };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
