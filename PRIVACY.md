# Seat Tracker privacy policy

Effective 11 December 2026.

Seat Tracker is a Chrome extension used by one small team that resells event tickets. Only people the
team has given an account can sign in; nobody can create an account on their own. This policy says
what the extension reads, what it keeps, where it sends it and who can see it.

## What Seat Tracker handles

| Data | Where it comes from | Why |
|---|---|---|
| Your team email and password | you type them when you sign in | to sign in to the team's database. The password goes only to the sign-in service and is never stored; the extension keeps the session it gets back on your computer |
| Your display name, your computer's name, the Seat Tracker version it runs and when it was last online | you, and the extension | so teammates see who scanned what and which computers are up to date |
| Ticket requests you add (event, sector, number of seats, price, a client label you type, notes) | you | to tell you when a request can be filled |
| Seat availability on eBileta, eFinity and Posttick | the public seat maps of the events you track | to check the requests |
| Your viagogo listings and sales (event, section, quantity, prices, status, seat numbers) | your own viagogo seller pages, while you are signed in to viagogo | to show profit and warn you about selling the same ticket twice. **The buyer's details are never read or saved.** |
| Price watch, when you turn it on for an event: your listings there, the listings ahead of them and the price you choose to set | your own viagogo My listings and the event's public page, read by the one computer you pick (Settings → Price watch) | to tell you when a cheaper listing moves ahead of yours. **Update price** changes that one listing's price on viagogo, only when you press it; nothing else on viagogo is ever changed. The comparisons can be read only by you and are deleted after about 10 rounds |
| Listings and prices on viagogo event pages, and viagogo's "just sold" notices | public viagogo pages you open, and event pages the team scans on a schedule: one team computer opens each in a background tab, reads its listings and closes it (each computer can opt out in Settings) | to compare prices for the team |
| Listings and prices on StubHub event pages (prices without fees, and which listings StubHub marks as yours) | stubhub.ie event pages you open, and those the team scans on a schedule (as for viagogo), only on computers where StubHub is turned on (Chrome asks you first) | to compare prices for the team |
| Your StubHub listings and sales (event, section, row, quantity, price, payout, status, order number, date) | your own StubHub My listings and My sales pages, while you have them open and are signed in to StubHub, only after you turn StubHub on | to show profit and warn you about selling the same ticket twice. **The buyer's details are dropped inside the page and never read or saved.** |
| Buying accounts you enter (email, first and last name, birthday, notes), purchases, tickets, payouts and deposits | you | to fill in names on eBileta's checkout page and to keep your stock and money in order |
| Messages you send to teammates, and commands you send from your phone | you | team coordination |
| Exchange rates | iliria98.com, Iliria'98's public exchange-rate page (nothing about you is sent) | to show prices in lek |

Seat Tracker does **not** read your browsing history, does not run on any site other than the ticket
sites, viagogo and (once you turn it on) StubHub listed in its permissions, does not track your location (viagogo's own location
fields in its page addresses are never kept), and has no analytics, advertising or tracking code.

## Where it is kept and who can see it

- **On your computer**, in Chrome's extension storage: your session, your settings and a copy of the
  team data, so the extension works between syncs. Signing out removes the session.
- **In the team's own Supabase database** (supabase.com). Only signed-in members of the team can read
  anything in it. Events, seat scans, the team's price list and stored viagogo and StubHub scans are shared with the
  team. Your listings, sales, buying accounts, purchases, tickets and deposits can be read **only by
  you** (and, for tickets you choose to share with a teammate, by that teammate).
- **Phone notifications** go through ntfy.sh (or an ntfy server you choose) to the topic you set. They
  never contain client names, and no prices except Price watch's alerts (once you turn it on), which give
  your own listing's price and the public prices of the listings ahead of it, only to you.

The data is used only to run Seat Tracker for the team. It is **never sold**, never shared with anyone
outside the team, never used for advertising, and never used to decide anyone's creditworthiness or for
any purpose unrelated to the extension. Seat Tracker follows the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including its Limited Use requirements.

## How long it is kept

Seat scans and other working data are cleaned up automatically once they are old. Your requests are
deleted automatically 3 days after their event is over. Your listings, sales and other records stay
until you delete them or the team removes your account; removing an account deletes the data that
belongs only to it.

## Your choices

You can delete your requests, buying accounts and other records in the extension or the team's phone
app at any time, switch phone notifications off by leaving the topic empty, and sign out to remove the
session from your computer. To have your account and data removed, ask the team member who gave you your
account.

## Changes and contact

Changes to this policy are published at this address with a new date. Questions: open an issue at
[github.com/ergi88/seat-tracker-extension](https://github.com/ergi88/seat-tracker-extension/issues).
