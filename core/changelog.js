/* written by ./release.sh: never by hand (docs/plans/whats-new-and-notes.md §3.3) */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};
  SK.changelog = { product: 'extension', entries: [
    {
      "version": "7.18.0",
      "date": "2026-12-26",
      "items": [
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "The database keeps the app's Get last sale now asks for a day, read by the team and changed only through their functions; one no PC takes within 3 minutes fails as \"No PC answered\". Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "The app's event page has Get last sale now in its Sold tab, like the drawer's button: the PC doing the team's last-sales scan (or any PC taking part, if none is) asks viagogo for that event's latest sale and the app shows the answer, usually within a minute. The drawer and the popup then say the event was last asked \"from the app\"."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "The database keeps each person's Sync listings jobs for 7 days, read by their owner alone and changed only through request_listing_sync and set_listing_sync, which refuse a press when no PC is set, the PC has not been seen for 2 minutes, one is under way, or the last run ended less than 2 minutes ago. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "The app's Inventory tab has Sync listings: your Listings sync PC (Settings → Sync listings, else your Price watch PC) reads all your viagogo listings right away, so a listing added or changed on the phone shows without going to a PC. You get a push when it starts and when it ends, through mute and quiet hours, and the result in Inbox. A press fails at once when that PC is offline, and the push says so when it isn't signed in to viagogo."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "The price calculator shows what StubHub pays you beside what viagogo pays you: the payout, the lek, the profit, the win rate and the break-even for each, and its asks for x1.5 to x3 on each market. Each market's share is learned from your own listings on it, and StubHub's is 88 % until one is read. viagogo's share no longer counts StubHub listings, and with no listing read it is 90 %."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "Every event can keep a picture: a web address the team sets in the app, checked to be a web address, and carried over when a hand-made event is merged into a ticket-site event. A PC's Edit event leaves it as it is. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "The viagogo last-sales scan can now ask about an event as often as every 5 minutes, down from 15. In the popup's viagogo last sales section, the team's interval is now a list (Off, 5 min, 10 min, 15 min, 30 min, 1 h, 2 h, 4 h), and an event's own interval there and in the drawer's Last sales tab also offers 5 and 10 min. Asking more often raises the chance of viagogo's bot check, which stops every viagogo scan on that PC for 6 hours, so keep 5 minutes for the events that need it."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "The database keeps each lot's fees (never below 0) beside its face value, shows them on shared and held lots and on transfer offers, and splits them with the tickets when part of a lot is transferred. Lots from before have no fees. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "The eBileta checkout drawer reads the face value and the booking fee apart, and shows three boxes for each sector, yours to type over: Face value, Paid (fees in) and Spent (L) (what the bank took; empty, Paid at today's rate). Under them it says the fees and what a ticket cost, and the lot is saved with them; a request with no price takes what a ticket cost, fees in."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "Each lot can keep the payout its owner expects from it, which only they can see. A teammate who takes over a lot starts without one. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "A new lot takes the payout you expect from it, and once it is sold or its event is over its sheet says how it went: against your target, whether it was listed dearer than its section, and whether selling at once would have paid more. Money → Review shows what pays across your finished lots (selling early or holding, venues, cheap or dear tickets, holding the price high) with plain advice once 5 lots have finished."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "The database keeps a minimum profit per request or listing, which only its owner can see or change. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "Every request and listing has a minimum profit per ticket, in lek, set in the app or the extension and seen by you alone; left empty it is x1.3 of what a ticket cost. On viagogo's sell-flow price step and in the Adjust price dialog, a line under the price box warns when your price is under the lowest that keeps it (\"3% under $92.80\"), and a listing priced under it shows Below minimum on its card. It is counted over the whole listing and locks once all of it is sold or the event is over."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "Requests now delete themselves 3 days after their event is over, whether open or done, so old requests stop piling up. The lots that filled them stay. The database does this by itself every hour, even with every PC off."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "The database keeps each person's Price watch comparisons and price updates, readable only by their owner. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "Price watch, switched on per viagogo event in the popup's ⋯ menu, the drawer's Auto scans or the event's page in the app: your price watch PC (Settings → Price watch) checks your listings there every 15 minutes and sends \"Competitor ahead\" when a cheaper listing moves ahead of one of yours, with the price that wins your place back and its profit. Its Update price button, on the desktop, the phone or the app's Inbox, has that PC set the new price on viagogo and confirm it with \"Price updated\", or say why with \"Price update failed\"."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "Return on capital, a new Return tab under Money in the app: each sale shows how hard its money worked, its profit for the lek put in per day the money was locked, counting from the day the tickets were bought to the day they sold and the day the payout reached the bank, weighed with a slider. Rank your sales or group them by lot, event, section, venue, buying site, buying account or month, see which made the smartest use of money (Most efficient) and which made the most (Most profit), and tick two or more to compare them side by side."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "PCs now share whether they can run listing scans, and removing a PC clears the events it was picked for. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "Each event can have a picked scan PC, chosen in the popup's ⋯ menu, the drawer's Auto scans or the event's page in the app: that PC runs the event's scheduled listing scans in a minimized window and closes it after, and the team's PCs take over when it has been offline for 15 minutes or can't scan. The PC's owner gets \"Scan PC offline\" and \"Scheduled scan failed\" alerts, and the popup, the event page and the app's PC list show which PC scans each event."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "The app's Sold tab can show an event's last sales as charts: the price per ticket over time, the tickets sold per day by sector, and the sectors ranked by price per ticket. The extension's shared last-sales code now counts them, so the phone and the PC agree on every median."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "The Last sales tab in the viagogo event drawer has a Sector row: pick one or more sectors to see only their sales, with the tickets sold in each on its chip."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "The team's venue The O2 (London) gets its drawn map, London time, its 71 sections with their stands (the standing floor, 101–118, 401–422 and the hospitality boxes) and StubHub's and viagogo's section names, and Chase Atlantic's StubHub and viagogo layouts are tied to it. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "A new database gets Tonhalle Düsseldorf among its drawn venues, with its 36 sections on Berlin time. A team whose venues are already filled in picks the drawing in the app, under Settings → Venues → Drawn map."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "Max Amini at Tonhalle Düsseldorf (posttick, 5 January 2027) is tracked and scanned like the other posttick shows, all 36 sections. A posttick event now takes its venue from the hall its page names, so the two Düsseldorf shows (Mitsubishi Electric Halle on 4 January, Tonhalle on 5 January) no longer land on one \"Düsseldorf, Germany\". The app draws the round hall, every block with its short name (\"2F rechts\", \"Rang D\"); the team's Tonhalle venue picks it once schema.sql has run, or pick it yourself under Settings → Venues → Drawn map."
        },
        {
          "type": "feature",
          "where": "extension",
          "by": "Aldo",
          "text": "A new phone command, \"track <event link>\", has a team PC open and track the event, and replies with what it read: the hall, its sectors and the seat-map keys. This lets a new venue be added from a phone, even for sites that block anything but a real browser."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "Venue maps now live in the database, so a new venue's map reaches the app as soon as its SQL file from supabase/maps/ runs in Supabase, with no app deploy or Store upload. Only team admins can add or change a map. A broken map is refused before it is saved."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Ergi",
          "text": "Every multiplier shows what the listing is listed at, like \"$80 x1.8 ($100)\", and pointing at it shows how the multiplier is worked out. The event page drawer has a margin box, kept on this PC, and a link to the event's buy page when the event is known. The default margin is now 25%."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Ergi",
          "text": "The listing score takes the viagogo margin from your own listings only. A section with several prices shows its multipliers as a range and scores at the price you pick. The prices panel lists every section with listings, with each section's prices as labels, and Save for team keeps one price per viagogo section for the whole team."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Ergi",
          "text": "New tables for the changelog and the app's notes. Run supabase/schema.sql in Supabase before this version goes out."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Ergi",
          "text": "What's new: every version of the extension and the app lists what changed and where, in the popup's Updates section, on the help page and in the app's Settings. The app has a Notes button for bugs, issues, ideas and personal notes; shared notes can be assigned to someone and marked fixed in a version."
        },
        {
          "type": "fix",
          "where": "extension",
          "by": "Aldo",
          "text": "Older ticket-site events that never got a date, because nobody opened them after dates were added, now get one each day from their own title. Once those events are over, their requests are cleaned up like every other event's."
        },
        {
          "type": "fix",
          "where": "both",
          "by": "Aldo",
          "text": "Every box for a price, a rate or a percentage now takes a comma as well as a dot, so 12,5 is 12.5. Before, a comma typed in one (or the number pad's decimal key on many keyboards outside the US) left the box empty and the price was lost."
        },
        {
          "type": "fix",
          "where": "both",
          "by": "Aldo",
          "text": "Posttick seats in a category the show sells no ticket for, such as \"NO FOR SALE\", are no longer counted as free, even when posttick's map leaves them open. At Tonhalle Düsseldorf that was 15 seats in 2. Parkett B links, which posttick's cart turns away."
        },
        {
          "type": "fix",
          "where": "database",
          "by": "Aldo",
          "text": "Section names no longer keep each marketplace's own section id, which nothing used. Nothing changes on screen. Once schema.sql has run, an extension or app older than this one can't map a section name until it updates."
        },
        {
          "type": "fix",
          "where": "both",
          "by": "Aldo",
          "text": "Mapping a section name, in the drawer or in the app, no longer sends the marketplace's section id with it, and stored scans no longer pass it along either. Nothing changes on screen."
        }
      ]
    },
    {
      "version": "7.17.0",
      "date": "2026-12-11",
      "items": [
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "Listing scans: choose what a viagogo or StubHub scan reads (everything, sections or tribunes with listings, or sections you pick), and how often each event is scanned by itself."
        },
        {
          "type": "feature",
          "where": "both",
          "by": "Aldo",
          "text": "Section names show short (104 for Section 104, GA for general admission), with the full name when you point at it."
        },
        {
          "type": "feature",
          "where": "extension",
          "by": "Aldo",
          "text": "Wembley is supported, its blocks and stands filled in from StubHub."
        },
        {
          "type": "feature",
          "where": "database",
          "by": "Aldo",
          "text": "Each venue keeps the platforms' section IDs and stands. Run supabase/schema.sql in Supabase."
        },
        {
          "type": "fix",
          "where": "both",
          "by": "Aldo",
          "text": "Times show in 24-hour format everywhere."
        }
      ]
    }
  ] };
})(typeof globalThis !== 'undefined' ? globalThis : this);
