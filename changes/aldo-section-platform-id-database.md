---
type: fix
where: database
by: Aldo
---
Section names no longer keep each marketplace's own section id, which nothing used. Nothing changes on screen. Once schema.sql has run, an extension or app older than this one can't map a section name until it updates.
