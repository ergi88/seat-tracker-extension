/* written by ./release.sh: never by hand (docs/plans/whats-new-and-notes.md §3.3) */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};
  SK.changelog = { product: 'extension', entries: [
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
