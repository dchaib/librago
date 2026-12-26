# Product roadmap

This roadmap is intentionally lightweight.

Only features close to implementation should be specified in detail.

Versions 0.1 and 0.2 are released; version 0.3 and later increments remain planned.

## 0.1 — Consolidated loans

- automatically retrieve current loans from configured accounts;
- preserve and display last known state when synchronization fails;
- show all loans in one family-wide list;
- sort by due date;
- filter by borrower and library network;
- show deadline urgency;
- indicate stale or partially refreshed data;
- show last complete successful refresh time;
- provide a responsive interface.

Detailed behavior is described in [`features/loans.md`](features/loans.md).

## 0.2 — Reservations

Read-only consolidated list of current reservations, with status, pickup information, dates, queue position, and filters by network, pickup library, borrower, and status. Cancellation is deferred.

Detailed behavior is described in [`features/reservations.md`](features/reservations.md).

## 0.3 — Dashboard and web interface redesign

A cohesive interface built around Librago's design system, with a home dashboard, shared navigation, and redesigned loans and reservations lists. This version establishes the visual foundations, reusable components, and UI stack for an accessible experience on mobile and desktop, in light and dark modes.

The home dashboard is described in [`features/dashboard.md`](features/dashboard.md).

The [React/API architecture](../architecture/overview.md) belongs to this migration. Version 0.3 focuses on the dashboard, interface redesign and frontend/API integration. OIDC implementation is deferred to the later cross-cutting work below; the deployed application continues to use its existing Forward Auth protection.

The home dashboard and the loans and reservations lists now run in React against the application API in development. Switching the deployed interface to React is a separate step.

- frontend/API foundations and same-origin hosting;
- technical implementation of the design system;
- deployment checks relevant to the migrated interface; OIDC-specific validation is deferred with its implementation.

## 0.4 — Library opening hours

Regular schedules plus temporary or exceptional changes.

## 0.5 — Renewals

Manual renewal with clear success or failure feedback.

## 0.6 — Prepare a library visit

Items to return, reservations to collect, and relevant opening hours.

## 0.7 — Federated search

Search across multiple networks and present results according to availability and user convenience preferences.

## 0.8 — Reservations from Librago

Reserve through the appropriate account and preferred pickup location.

## 0.9 — Series and next-volume assistance

Identify likely next volumes and suggest reserving them.

## Later / cross-cutting concerns

Intentionally deferred but tracked:

- notifications for approaching due dates, available reservations, and pickup deadlines;
- manual synchronization controls;
- synchronization history;
- reservation cancellation;
- configuration management;
- OIDC authentication and application sessions, following [ADR-0005](../adr/0005-oidc-web-security.md), scheduled independently of version 0.3;
- multi-user roles and permissions if a concrete need arises;
- multi-language support;
- privacy and secret management for deployment;
- contribution and connector extension model.

Manual synchronization requires a shared bounded concurrency/execution policy across the worker and other adapters first. Future non-browser authentication (potentially user-scoped PATs), CLI, and MCP remain deferred without endpoint or token design commitments.
