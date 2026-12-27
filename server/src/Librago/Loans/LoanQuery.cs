using Librago.Configuration;
using Librago.Connectors;
using Librago.Persistence;
using Microsoft.Extensions.Options;

namespace Librago.Loans;

public sealed record LoanDto(string Id, string Title, string? Author, string NetworkId, string BorrowerId, DateOnly DueDate);
public sealed record LoansResponse(
    IReadOnlyList<LoanDto> Loans, IReadOnlyList<ReadNetworkOption> Networks, IReadOnlyList<ReadOption> Borrowers,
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
        var knownAccounts = snapshot.Coverage.ToLookup(c => c.NetworkKey, c => c.AccountId, StringComparer.Ordinal);
        var loans = snapshot.Loans.Where(l => accounts.Any(a =>
            StringComparer.OrdinalIgnoreCase.Equals(a.AccountId, l.AccountId) &&
            StringComparer.Ordinal.Equals(a.Network.Key, l.NetworkKey)) &&
            knownAccounts[l.NetworkKey].Contains(l.AccountId, StringComparer.OrdinalIgnoreCase)).ToArray();
        var networks = accounts.DistinctBy(a => a.Network.Key)
            .Select((account, index) => new ReadNetworkOption(account.Network.Key, account.Network.DisplayName, index))
            .OrderBy(n => n.Name, StringComparer.Ordinal).ToArray();
        var borrowers = ReadIdentity.Borrowers(loans.Select(l => l.Item.Borrower));
        var statuses = networks.Select(network =>
        {
            var ids = accounts.Where(a => a.Network.Key == network.Id).Select(a => a.AccountId).ToArray();
            var known = ids.Count(id => knownAccounts[network.Id].Contains(id, StringComparer.OrdinalIgnoreCase));
            var state = snapshot.NetworkStates.FirstOrDefault(s => s.NetworkKey == network.Id);
            return CollectionSynchronization.Create(network.Id, state, state?.CoversAccounts(ids) ?? false,
                known, ids.Length, timeProvider.GetUtcNow());
        }).ToArray();
        return new(loans.OrderBy(l => l.Item.DueOn)
            .ThenBy(l => l.Item.Title, StringComparer.OrdinalIgnoreCase)
            .ThenBy(l => l.Item.Borrower, StringComparer.OrdinalIgnoreCase)
            .ThenBy(l => l.AccountId, StringComparer.Ordinal)
            .ThenBy(l => l.NetworkKey, StringComparer.Ordinal)
            .ThenBy(l => l.Item.ExternalId, StringComparer.Ordinal)
            .Select(l => new LoanDto(
            ReadIdentity.Stable(l.NetworkKey, l.AccountId.ToUpperInvariant(), l.Item.ExternalId),
            l.Item.Title, l.Item.Author, l.NetworkKey, ReadIdentity.Borrower(l.Item.Borrower), l.Item.DueOn))
            .ToArray(),
            networks, borrowers, statuses, accounts.Length > 0, options.Value.TimeZone);
    }
}
