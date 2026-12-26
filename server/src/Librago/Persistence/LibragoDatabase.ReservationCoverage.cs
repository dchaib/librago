using System.Globalization;
using Librago.Reservations;
using Librago.Synchronization;
using Microsoft.Data.Sqlite;

namespace Librago.Persistence;

public sealed record ReservationAccountCoverage(string NetworkKey, string AccountId, DateTimeOffset LastSuccessAt);
public sealed record ReservationReadSnapshot(
    IReadOnlyList<Reservation> Reservations,
    IReadOnlyList<NetworkSynchronizationState> NetworkStates,
    IReadOnlyList<ReservationAccountCoverage> Coverage);

public sealed partial class LibragoDatabase
{
    private static async Task ApplyVersionSevenAsync(SqliteConnection connection, CancellationToken cancellationToken)
    {
        await using var transaction = (SqliteTransaction)await connection.BeginTransactionAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            CREATE TABLE reservation_account_coverage (
                network_key TEXT NOT NULL,
                account_id TEXT NOT NULL COLLATE NOCASE,
                last_success_at TEXT NOT NULL,
                PRIMARY KEY (network_key, account_id)
            );
            WITH complete_snapshots AS (
                SELECT s.network_key, j.value AS account_id, s.last_complete_success_at
                FROM reservation_network_sync s, json_each(s.last_complete_success_account_ids) j
                WHERE s.last_complete_success_at IS NOT NULL AND j.type = 'text'
            )
            INSERT INTO reservation_account_coverage
            SELECT s.network_key, s.account_id, s.last_complete_success_at
            FROM complete_snapshots s
            WHERE NOT EXISTS (
                SELECT 1 FROM reservations r
                WHERE r.account_id = s.account_id COLLATE NOCASE AND r.network_key <> s.network_key
            ) AND NOT EXISTS (
                SELECT 1 FROM complete_snapshots later
                WHERE later.account_id = s.account_id COLLATE NOCASE AND later.network_key <> s.network_key
                    AND later.last_complete_success_at > s.last_complete_success_at
            );
            PRAGMA user_version = 7;
            """;
        await command.ExecuteNonQueryAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task<ReservationReadSnapshot> ReadReservationSnapshotAsync(CancellationToken cancellationToken)
    {
        await using var connection = await OpenConnectionAsync(cancellationToken);
        await using var transaction = connection.BeginTransaction(deferred: true);
        var reservations = await ReadReservationsAsync(connection, transaction, cancellationToken);
        var states = await ReadReservationNetworkStatesAsync(connection, transaction, cancellationToken);
        var coverage = new List<ReservationAccountCoverage>();
        await using (var command = connection.CreateCommand())
        {
            command.Transaction = transaction;
            command.CommandText = "SELECT network_key, account_id, last_success_at FROM reservation_account_coverage;";
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
                coverage.Add(new(reader.GetString(0), reader.GetString(1),
                    DateTimeOffset.Parse(reader.GetString(2), CultureInfo.InvariantCulture)));
        }
        await transaction.CommitAsync(cancellationToken);
        return new(reservations, states, coverage);
    }

    public async Task InvalidateChangedReservationAccountSetsAsync(
        IReadOnlyList<ConfiguredNetwork> configuredNetworks, CancellationToken cancellationToken)
    {
        await using var connection = await OpenConnectionAsync(cancellationToken);
        await using var transaction = (SqliteTransaction)await connection.BeginTransactionAsync(cancellationToken);
        var states = await ReadReservationNetworkStatesAsync(connection, transaction, cancellationToken);
        foreach (var state in states.Where(state => state.LastCompleteSuccessAccountIds is not null))
        {
            var configured = configuredNetworks.FirstOrDefault(network => network.NetworkKey == state.NetworkKey);
            if (configured is not null && state.CoversAccounts(configured.AccountIds))
                continue;

            // Preserve the timestamp and account snapshots. Restoring the previous
            // configuration still requires a new complete network synchronization.
            await using var command = connection.CreateCommand();
            command.Transaction = transaction;
            command.CommandText = """
                UPDATE reservation_network_sync
                SET last_complete_success_account_ids = NULL
                WHERE network_key = $network;
                """;
            command.Parameters.AddWithValue("$network", state.NetworkKey);
            await command.ExecuteNonQueryAsync(cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
    }
}
