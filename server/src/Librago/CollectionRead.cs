using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Librago.Synchronization;

namespace Librago;

public sealed record ReadOption(string Id, string Name);
public sealed record ReadNetworkOption(string Id, string Name, int ConfiguredOrder);

public sealed record CollectionSynchronization(
    string NetworkId, DateTimeOffset? LastAttemptAt, DateTimeOffset? LastCompleteSuccessAt,
    string? Result, string Coverage, bool HasCurrentAccountCoverage, bool IsStale)
{
    internal static CollectionSynchronization Create(
        string networkId, NetworkSynchronizationState? state, bool hasCurrentAccountCoverage,
        int knownAccounts, int configuredAccounts, DateTimeOffset now) =>
        new(networkId, state?.LastAttemptAt.ToUniversalTime(),
            state?.LastCompleteSuccessAt?.ToUniversalTime(), state?.Result.ToString().ToLowerInvariant(),
            knownAccounts == 0 ? "unavailable" : knownAccounts == configuredAccounts ? "complete" : "partial",
            hasCurrentAccountCoverage,
            state?.LastCompleteSuccessAt is { } last && now - last > TimeSpan.FromHours(24));
}

internal static class ReadIdentity
{
    public static ReadOption[] Borrowers(IEnumerable<string> names) => names
        .Order(StringComparer.Ordinal)
        .Distinct(StringComparer.OrdinalIgnoreCase)
        .Select(name => new ReadOption(Borrower(name), name)).ToArray();

    public static string Borrower(string name) => Stable(name.ToUpperInvariant());

    public static string Stable(params string[] parts) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(parts))));
}
