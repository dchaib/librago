using Librago.Configuration;
using Librago.Connectors;
using Librago.Persistence;
using Microsoft.Extensions.Options;

namespace Librago.Reservations;

public sealed record ReservationDto(
    string Id, string Title, string? Author, string NetworkId, string BorrowerId,
    string? PickupLibraryId, string? PickupLibrary, string Status, string? StatusLabel,
    DateOnly ReservedOn, bool ReservedOnEstimated, DateOnly? AvailableOn, bool AvailableOnEstimated,
    DateOnly? PickupDeadline, int? QueuePosition, DateOnly? SuspensionStartsOn, DateOnly? SuspensionEndsOn);

public sealed record ReservationsResponse(
    IReadOnlyList<ReservationDto> Reservations, IReadOnlyList<ReadNetworkOption> Networks,
    IReadOnlyList<ReadOption> Borrowers, IReadOnlyList<ReadOption> PickupLibraries,
    IReadOnlyList<CollectionSynchronization> Synchronizations, bool HasConfiguredAccounts, string TimeZone);

public sealed class ReservationQuery(
    LibragoDatabase database, IOptions<LibragoOptions> options,
    LibraryConnectorResolver resolver, TimeProvider timeProvider)
{
    public async Task<ReservationsResponse> ExecuteAsync(CancellationToken cancellationToken)
    {
        var accountGroups = options.Value.Accounts
            .GroupBy(account => resolver.Resolve(account.Network).Network, account => account.AccountId).ToArray();
        var snapshot = await database.ReadReservationSnapshotAsync(cancellationToken);
        var accountsByNetwork = accountGroups.ToDictionary(group => group.Key.Key,
            group => group.ToHashSet(StringComparer.OrdinalIgnoreCase), StringComparer.Ordinal);
        var knownAccounts = snapshot.Coverage.ToLookup(c => c.NetworkKey, c => c.AccountId, StringComparer.Ordinal);
        var reservations = snapshot.Reservations.Where(reservation =>
            accountsByNetwork.TryGetValue(reservation.NetworkKey, out var ids) &&
            ids.Contains(reservation.AccountId) &&
            knownAccounts[reservation.NetworkKey].Contains(reservation.AccountId, StringComparer.OrdinalIgnoreCase)).ToArray();
        var networks = accountGroups.Select((group, index) => new ReadNetworkOption(group.Key.Key, group.Key.DisplayName, index))
            .OrderBy(network => network.Name, StringComparer.Ordinal).ToArray();
        var borrowers = ReadIdentity.Borrowers(reservations.Select(reservation => reservation.Item.Borrower));
        var pickupLibraries = GetPickupLibraries(reservations, networks);
        var now = timeProvider.GetUtcNow();
        var synchronizations = networks.Select(network =>
        {
            var ids = accountsByNetwork[network.Id];
            var known = knownAccounts[network.Id].Count(ids.Contains);
            var state = snapshot.NetworkStates.FirstOrDefault(state => state.NetworkKey == network.Id);
            return CollectionSynchronization.Create(network.Id, state, state?.CoversAccounts(ids) ?? false,
                known, ids.Count, now);
        }).ToArray();
        return new(SortReservations(reservations).Select(ToDto).ToArray(),
            networks, borrowers, pickupLibraries, synchronizations, networks.Length > 0, options.Value.TimeZone);
    }

    private static IOrderedEnumerable<Reservation> SortReservations(IEnumerable<Reservation> reservations) =>
        reservations.OrderBy(reservation => reservation.Item.Status)
            .ThenBy(reservation => reservation.Item.PickupDeadline ?? DateOnly.MaxValue)
            .ThenBy(reservation => reservation.ReservedOn)
            .ThenBy(reservation => reservation.Item.Title, StringComparer.OrdinalIgnoreCase)
            .ThenBy(reservation => reservation.Item.Borrower, StringComparer.OrdinalIgnoreCase)
            .ThenBy(reservation => reservation.AccountId, StringComparer.Ordinal)
            .ThenBy(reservation => reservation.Item.ExternalId, StringComparer.Ordinal);

    private static ReadOption[] GetPickupLibraries(Reservation[] reservations, ReadNetworkOption[] networks)
    {
        var libraries = reservations.Where(reservation => reservation.Item.PickupLibrary is not null)
            .OrderBy(reservation => reservation.Item.PickupLibrary, StringComparer.Ordinal)
            .DistinctBy(PickupLibraryId).ToArray();
        var networkNames = networks.ToDictionary(network => network.Id, network => network.Name);
        return libraries.Select(library =>
        {
            var name = library.Item.PickupLibrary!;
            var ambiguous = libraries.Any(other => other.NetworkKey != library.NetworkKey &&
                string.Equals(other.Item.PickupLibrary, name, StringComparison.OrdinalIgnoreCase));
            return new ReadOption(PickupLibraryId(library), ambiguous ? $"{name} — {networkNames[library.NetworkKey]}" : name);
        }).ToArray();
    }

    private static string PickupLibraryId(Reservation reservation) => ReadIdentity.Stable(
        reservation.NetworkKey,
        reservation.Item.PickupLibraryId is null ? "name" : "id",
        reservation.Item.PickupLibraryId ?? reservation.Item.PickupLibrary!.ToUpperInvariant());

    private static ReservationDto ToDto(Reservation reservation)
    {
        var item = reservation.Item;
        return new(
            ReadIdentity.Stable(reservation.NetworkKey, reservation.AccountId.ToUpperInvariant(), item.ExternalId),
            item.Title, item.Author, reservation.NetworkKey, ReadIdentity.Borrower(item.Borrower),
            item.PickupLibrary is null ? null : PickupLibraryId(reservation), item.PickupLibrary,
            JsonStatus(item.Status), item.StatusLabel,
            reservation.ReservedOn, item.ReservedOn is null,
            reservation.AvailableOn, item.AvailableOn is null && reservation.AvailableOn is not null,
            item.PickupDeadline, item.QueuePosition, item.SuspensionStartsOn, item.SuspensionEndsOn);
    }

    private static string JsonStatus(ReservationStatus status) => status switch
    {
        ReservationStatus.Available => "available",
        ReservationStatus.SoonAvailable => "soon-available",
        ReservationStatus.Unavailable => "unavailable",
        ReservationStatus.Suspended => "suspended",
        _ => "unknown"
    };
}
