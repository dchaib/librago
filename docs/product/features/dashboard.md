# Home dashboard

## Goal

Provide a family-wide overview of current library activity, organized by library network.

The home page should answer two questions:

- what is currently borrowed or reserved in each network;
- what requires attention soon.

The dashboard is a summary and navigation surface. Detailed item information remains on the loans and reservations pages.

## Scope

The home page:

- shows one summary for each configured library network;
- shows current loan and reservation counts for each network;
- shows the next loan return date in each network;
- highlights reservations that are available for pickup;
- shows the next pickup deadline for available reservations in each network;
- surfaces urgent situations across all networks;
- links actionable counts to the corresponding filtered lists;
- makes unreliable or incomplete data visible when necessary.

The dashboard does not list individual loans or reservations.

Borrower information is not shown on the dashboard. The dashboard represents the household as a whole; borrower-level detail belongs to the full lists.

## Network summaries

Show every configured library network in the order of its first appearance in the account configuration.

Each network contains a loan summary and a reservation summary.

### Loans

For each network, show:

- the total number of current loans;
- the earliest return deadline on or after today, when present.

The total includes all current loans, including overdue loans.

Include deadlines at any distance in the future. Show overdue loans in the global attention area. When every loan in a network is overdue, indicate that there is no upcoming return date.

Example:

> 8 prêts  
> Prochain retour — 14 janv. 2027

### Reservations

For each network, show:

- the total number of current reservations;
- the number of reservations currently available for pickup;
- the earliest pickup deadline on or after today among available reservations with a supplied deadline.

The total includes all current reservations regardless of status.

The count identifies how many reservations are reported available. The next date identifies the earliest upcoming pickup deadline among them.

Example:

> 5 réservations  
> 2 disponibles  
> Prochaine date limite de retrait — 16 janv. 2027

A reservation counts as **available** whenever its last known status is `Available`, including when:

- no pickup deadline is supplied;
- the supplied pickup deadline has already passed.

When no reservation is available, show the availability state:

> 2 réservations  
> Aucune disponible

When reservations are available and all pickup deadlines are missing or have passed, indicate that there is no upcoming pickup deadline. Report passed pickup deadlines in the global attention area.

> 5 réservations  
> 2 disponibles  
> Aucune date limite de retrait à venir

## Global urgent attention

The dashboard must show a global attention area above the data-confidence warning and the network summaries whenever known data contains at least one critical or urgent situation defined below.

This section is absent when no known item qualifies. Its absence must not imply that nothing requires attention when data is unreliable or incomplete; retain the separate data-confidence warning.

It aggregates all configured networks.

### Critical attention

An overdue loan requires critical attention.

Overdue loans are shown separately from upcoming deadlines because the due date has already passed and an overdue loan may have consequences on the library account.

Example:

> 2 prêts en retard

### Urgent attention

The following situations require urgent attention:

- loans with `Very Close` severity;
- available reservations with `Very Close` pickup severity;
- available reservations whose pickup deadline has passed.

A passed reservation pickup deadline remains urgent rather than critical. The deadline has already passed, but this does not have the same consequences as an overdue loan.

A reservation reported as available after its pickup deadline remains part of the available count. The dashboard must not assume that it can still be collected, only report the last known status and the passed deadline.

Show very-close and expired pickup deadlines in one global count, with wording that covers both conditions.

Use the deadline severity rules of the loan and reservation lists. A `Close` deadline can appear as a network's next date. The global attention area includes only the critical and urgent cases listed above.

This creates three levels of attention on the dashboard:

- `Close`: prepare for an upcoming library visit;
- `Very Close`, or a passed pickup deadline: act very soon;
- overdue loan: critical attention because the due date has already passed.

Critical and urgent situations should remain distinguishable even if they are presented within the same global attention area.

## Navigation

Every positive dashboard count and each network total backed by known data should navigate to the corresponding filtered full list. A zero network total is still a link. Upcoming dates and empty availability or date states are plain text.

Examples:

| Dashboard element | Destination |
| --- | --- |
| Total loans for a network | Loans filtered by that network |
| Total reservations for a network | Reservations filtered by that network |
| Available reservations | Reservations filtered by that network and `Available` |
| Global overdue loans | Loans across all networks filtered by `Overdue` |
| Global very-close loans | Loans across all networks filtered by `Very Close` |
| Global urgent reservations | Reservations across all networks filtered by `Available` and the union of `Very Close` and `Expired` |

Opening a filtered list from the dashboard should make the represented set understandable and inspectable.

The dashboard itself remains a household-wide view and is not affected by filters previously used on the loans or reservations pages.

## Data confidence

Synchronization status should not add visual noise during normal operation.

When all displayed data is reliable, the dashboard does not show synchronization health, freshness timestamps, or confirmation messages.

When data is stale, incomplete, failed, or unavailable:

- show a prominent global data-confidence warning;
- identify each affected network and collection locally;
- preserve usable last-known data where available;
- do not present partial or unavailable data as a confirmed complete total.

Loan and reservation confidence are independent for each network. A successful loan refresh does not imply that reservation data is current, and vice versa.

Determine whether data is known from successful account snapshots, including empty snapshots, using the shared [known data coverage rules](loans.md#known-data-coverage). Snapshot coverage and the result of the latest synchronization attempt are distinct: a failed update can leave complete last-known coverage, while a successful update for some accounts can leave other accounts without any known data.

### Last known data

When a synchronization fails but a previous successful snapshot exists:

- derive counts from the preserved last-known records;
- clearly indicate that the affected collection was not successfully updated.

Select upcoming dates and recalculate urgency counts using today's date in the configured application time zone, even without a successful new synchronization. Qualify an upcoming date from unreliable data as the next known date.

### Stale data

When data exceeds the application's freshness threshold:

- keep displaying the known counts;
- indicate that the affected collection is stale.

### Partial data

When only part of a collection is known:

- qualify the displayed counts as partial or known counts;
- do not present them as verified totals.

For example:

> 5 réservations connues  
> 2 disponibles

### Unavailable data

When no configured account has a usable successful snapshot for a collection:

- show an unavailable value such as `—`;
- do not substitute zero.

A successful empty snapshot is usable data. If only some accounts have usable snapshots and they contain no records, show a qualified known count such as `Aucun prêt connu`, with the incomplete-coverage warning, rather than an unavailable value or a verified empty state.

A synchronization or data-confidence problem is distinct from loan or reservation urgency. These are separate concepts even if both require visual attention.

## Empty states

Every configured network remains visible even when it has no current activity.

Examples:

> Aucun prêt

> Aucune réservation

A verified empty state requires complete, reliable data for the corresponding collection. When coverage is complete but data is stale or affected by a failed update, qualify a zero count as last-known data rather than a confirmed absence of current activity.

If data is partial or unavailable, do not claim that there are no loans, no reservations, or nothing requiring attention.

If no library network is configured, show an empty application state indicating that no library account or network is available. Configuration itself is outside the scope of the dashboard.

## Terminology

User-facing wording should consistently distinguish:

- loans **to return**;
- reservations **available for pickup**;
- the **pickup deadline** of an available reservation.

Suggested French wording:

- `prochain retour` for the earliest upcoming loan deadline;
- `à rendre très prochainement` for loans with `Very Close` deadlines;
- `disponible` / `disponibles` for reservations whose last known network status is `Available`, without guaranteeing that an expired or outdated reservation is still collectible;
- `prochaine date limite de retrait` for the earliest upcoming pickup deadline among available reservations;
- `date limite de retrait très proche` for an available reservation with a `Very Close` pickup deadline;
- `date limite de retrait dépassée` when the pickup deadline of an available reservation has passed.

For the combined global pickup count, use wording that covers both very-close and expired deadlines.

Pickup deadline wording must not imply that an available reservation cannot already be collected.

Exact microcopy may vary, but it must preserve the distinction between:

- availability;
- upcoming deadline;
- very close deadline;
- overdue loan;
- passed pickup deadline.

## Acceptance criteria

The home dashboard is functionally complete when:

- every configured network is shown in a stable order;
- each network shows its total current loan count;
- each network shows the earliest loan return date on or after today when available;
- overdue loans remain part of the total loan count and global critical attention;
- each network shows its total current reservation count;
- each network shows how many reservations are currently available;
- available reservations remain counted even when their pickup deadline is missing or has passed;
- each network shows the earliest pickup deadline on or after today among available reservations with a supplied date;
- the absence of an upcoming date is explicit when the network has loans or available reservations;
- zero availability is explicit;
- overdue loans appear in the global urgent area as critical attention;
- very-close loans appear in the global urgent area as urgent attention;
- very-close or expired available reservations appear in the global urgent area as urgent attention;
- the global attention area is present whenever known data contains critical or urgent items, and combined pickup labels cover both very-close and expired deadlines;
- `Close` items do not appear in the global urgent area;
- positive counts and network totals backed by known data link to the corresponding filtered full list, including zero network totals;
- borrower information is not required on the dashboard;
- filters previously used on full lists do not alter dashboard totals;
- normal reliable data does not produce synchronization noise;
- stale, failed, partial, or unavailable data is visible globally and on the affected network collection;
- partial data is not presented as a verified total;
- unavailable data is not represented as zero;
- successful empty account snapshots remain distinguishable from missing snapshots, including after a later failed attempt;
- upcoming dates and urgency counts are recalculated from preserved records as the calendar day changes;
- the dashboard never needs to display individual loan or reservation records to fulfil its purpose.
