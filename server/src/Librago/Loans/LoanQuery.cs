using Librago.Configuration;
using Librago.Connectors;
using Librago.Persistence;
using Microsoft.Extensions.Options;

namespace Librago.Loans;

public sealed record LoanDto(string Id, string Title, string? Author, string NetworkId, string BorrowerId, DateOnly DueDate);
public sealed record LoansResponse(
    IReadOnlyList<LoanDto> Loans, IReadOnlyList<ReadOption> Networks, IReadOnlyList<ReadOption> Borrowers,
    IReadOnlyList<CollectionSynchronization> Synchronizations, bool HasConfiguredAccounts, string TimeZone);

public sealed class LoanQuery(
    LibragoDatabase database, IOptions<LibragoOptions> options,
    LibraryConnectorResolver resolver, TimeProvider timeProvider)
{
    public async Task<LoansResponse> ExecuteAsync(CancellationToken cancellationToken)
    {
        var accounts = options.Value.Accounts.Select(a => new
        {
            a.AccountId,
            Network = resolver.Resolve(a.Network).Network
        }).ToArray();
        var snapshot = await database.ReadLoanSnapshotAsync(cancellationToken);
        var loans = snapshot.Loans.Where(l => accounts.Any(a =>
            StringComparer.OrdinalIgnoreCase.Equals(a.AccountId, l.AccountId) &&
            StringComparer.Ordinal.Equals(a.Network.Key, l.NetworkKey))).ToArray();
        var networks = accounts.Select(a => new ReadOption(a.Network.Key, a.Network.DisplayName))
            .DistinctBy(n => n.Id).OrderBy(n => n.Name, StringComparer.Ordinal).ToArray();
        var borrowers = ReadIdentity.Borrowers(loans.Select(l => l.Item.Borrower));
        var statuses = networks.Select(network =>
        {
            var ids = accounts.Where(a => a.Network.Key == network.Id).Select(a => a.AccountId).ToArray();
            var known = ids.Count(id => snapshot.Coverage.Any(c => c.NetworkKey == network.Id &&
                StringComparer.OrdinalIgnoreCase.Equals(c.AccountId, id)));
            var state = snapshot.NetworkStates.FirstOrDefault(s => s.NetworkKey == network.Id);
            return CollectionSynchronization.Create(network.Id, state, state?.CoversAccounts(ids) ?? false,
                known, ids.Length, timeProvider.GetUtcNow());
        }).ToArray();
        return new(loans.Select(l => new LoanDto(
            ReadIdentity.Stable(l.NetworkKey, l.AccountId.ToUpperInvariant(), l.Item.ExternalId),
            l.Item.Title, l.Item.Author, l.NetworkKey, ReadIdentity.Borrower(l.Item.Borrower), l.Item.DueOn))
            .OrderBy(l => l.DueDate).ThenBy(l => l.Id, StringComparer.Ordinal).ToArray(),
            networks, borrowers, statuses, accounts.Length > 0, options.Value.TimeZone);
    }
}
