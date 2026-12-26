using System.Net;
using System.Net.Http.Json;
using Librago.Configuration;
using Librago.Connectors;
using Librago.Loans;
using Librago.Reservations;
using Librago.Persistence;
using Librago.Synchronization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.AspNetCore.DataProtection;
namespace Librago.Tests;

public sealed class ReservationIntegrationTests : IAsyncLifetime
{
    private LibragoDatabase Database => Factory.Services.GetRequiredService<LibragoDatabase>();
    private LibraryConnectorResolver Resolver => Factory.Services.GetRequiredService<LibraryConnectorResolver>();
    private static readonly DateOnly Observation = new(2026, 9, 26);
    private static DateTimeOffset ObservedAt(int days = 0) =>
        new(Observation.AddDays(days), new TimeOnly(12, 0), TimeSpan.Zero);

    private async Task SeedAsync(string accountId, string network, params ReservationSnapshot[] items) =>
        await Database.ReplaceAccountReservationsAsync(Account(accountId, network, "Lecteur Alpha"),
            Resolver.Resolve(network).Network, items, ObservedAt(), CancellationToken.None);

    private static ReservationSnapshot Item(string id, string title, ReservationStatus status = ReservationStatus.Available,
        string borrower = "Lecteur Alpha") => new(id, borrower, title, status,
            PickupLibrary: "Centre", PickupDeadline: Observation.AddDays(2), QueuePosition: 1);

    [Fact]
    public async Task ReadApiRetainsReservationDetailsAndDistinguishesLibrariesAcrossNetworks()
    {
        await SeedAsync("nantes-account", "Nantes", Item("source-identity", "À retirer"),
            Item("2", "En transit", ReservationStatus.SoonAvailable) with { StatusLabel = "En transit" });
        await SeedAsync("nozay-account", "Nozay", Item("source-identity", "En pause", ReservationStatus.Suspended) with
        {
            ReservedOn = Observation.AddDays(-1),
            SuspensionStartsOn = Observation,
            SuspensionEndsOn = Observation.AddDays(10)
        });
        await SeedAsync("removed-account", "Nantes", Item("3", "Hidden"));
        using var client = Factory.CreateClient();
        using var response = await client.GetAsync("/api/reservations", TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        var json = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.DoesNotContain("nantes-account", json);
        Assert.DoesNotContain("source-identity", json);
        var data = (await response.Content.ReadFromJsonAsync<ReservationsResponse>(TestContext.Current.CancellationToken))!;
        Assert.Equal(["available", "soon-available", "suspended"], data.Reservations.Select(item => item.Status));
        var available = data.Reservations[0];
        var suspended = data.Reservations[2];
        Assert.NotEqual(available.Id, suspended.Id);
        Assert.NotEqual(available.PickupLibraryId, suspended.PickupLibraryId);
        Assert.Equal(2, data.PickupLibraries.Count);
        Assert.All(data.PickupLibraries, option => Assert.StartsWith("Centre — ", option.Name));
        Assert.True(available.ReservedOnEstimated);
        Assert.True(available.AvailableOnEstimated);
        Assert.Equal(Observation, available.AvailableOn);
        Assert.Equal(1, available.QueuePosition);
        Assert.Equal("En transit", data.Reservations[1].StatusLabel);
        Assert.False(suspended.ReservedOnEstimated);
        Assert.Null(suspended.AvailableOn);
        Assert.Equal(Observation.AddDays(10), suspended.SuspensionEndsOn);
    }

    [Fact]
    public async Task SuccessfulEmptySnapshotSurvivesFailureAndAccountConfigChanges()
    {
        var database = Database;
        var accounts = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>().Value.Accounts;
        var network = Resolver.Resolve("Nantes").Network;
        var nantes = accounts[0];
        var cancellation = TestContext.Current.CancellationToken;
        await database.SetLoanNetworkStateAsync(network.Key, network.DisplayName, ObservedAt(),
            SynchronizationResult.Success, [nantes.AccountId], cancellation);
        var before = await ReadReservations(Factory);
        Assert.All(before.Synchronizations, state => Assert.Equal("unavailable", state.Coverage));

        await database.ReplaceAccountReservationsAsync(nantes, network, [], ObservedAt(), cancellation);
        await database.SetReservationNetworkStateAsync(network.Key, network.DisplayName, ObservedAt(),
            SynchronizationResult.Success, [nantes.AccountId], cancellation);
        await database.SetReservationNetworkStateAsync(network.Key, network.DisplayName, ObservedAt(1),
            SynchronizationResult.Failed, [nantes.AccountId], cancellation);

        await using var restarted = Factory.WithWebHostBuilder(_ => { });
        var after = await ReadReservations(restarted);
        Assert.Empty(after.Reservations);
        var nantesState = after.Synchronizations.Single(state => state.NetworkId == network.Key);
        Assert.Equal("complete", nantesState.Coverage);
        Assert.Equal("failed", nantesState.Result);
        Assert.True(nantesState.HasCurrentAccountCoverage);
        Assert.Equal(ObservedAt(), nantesState.LastCompleteSuccessAt);
        Assert.Equal("unavailable", after.Synchronizations.Single(state => state.NetworkId != network.Key).Coverage);

        await using var removed = Factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, configuration) =>
            {
                var values = TestConfiguration();
                configuration.Sources.Clear();
                configuration.AddInMemoryCollection(values.Where(pair =>
                    !pair.Key.StartsWith("Librago:Accounts:", StringComparison.Ordinal)));
            }));
        Assert.False((await ReadReservations(removed)).HasConfiguredAccounts);
        await using var restored = Factory.WithWebHostBuilder(_ => { });
        var restoredState = (await ReadReservations(restored)).Synchronizations.Single(state => state.NetworkId == network.Key);
        Assert.Equal("complete", restoredState.Coverage);
        Assert.Equal(ObservedAt(), restoredState.LastCompleteSuccessAt);
        Assert.False(restoredState.HasCurrentAccountCoverage);
    }

    [Fact]
    public async Task VersionSixMigrationBackfillsOnlyAttestedReservationCoverage()
    {
        var database = Database;
        await SeedAsync("nantes-account", "Nantes", Item("1", "Réservation conservée"));
        var network = Resolver.Resolve("Nozay").Network;
        var cancellation = TestContext.Current.CancellationToken;
        var oldNetwork = Resolver.Resolve("Nantes").Network;
        await database.SetReservationNetworkStateAsync(oldNetwork.Key, oldNetwork.DisplayName, ObservedAt(-1),
            SynchronizationResult.Success, ["nozay-account"], cancellation);
        await database.SetReservationNetworkStateAsync(network.Key, network.DisplayName, ObservedAt(),
            SynchronizationResult.Success, ["nozay-account"], cancellation);
        var options = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>();
        await using var connection = new Microsoft.Data.Sqlite.SqliteConnection(
            $"Data Source={options.Value.DatabasePath};Pooling=False");
        await connection.OpenAsync(cancellation);
        await using var command = connection.CreateCommand();
        command.CommandText = "DROP TABLE reservation_account_coverage; PRAGMA user_version = 6;";
        await command.ExecuteNonQueryAsync(cancellation);

        await database.InitializeAsync(cancellation);
        var snapshot = await database.ReadReservationSnapshotAsync(cancellation);
        Assert.Equal("Réservation conservée", Assert.Single(snapshot.Reservations).Item.Title);
        Assert.Equal("nozay-account", Assert.Single(snapshot.Coverage).AccountId);
        var states = (await ReadReservations(Factory)).Synchronizations;
        Assert.Equal("unavailable", states.Single(state => state.NetworkId != network.Key).Coverage);
        Assert.Equal("complete", states.Single(state => state.NetworkId == network.Key).Coverage);
    }

    [Fact]
    public async Task CoverageWriteFailureRollsBackReservationReplacement()
    {
        await SeedAsync("nantes-account", "Nantes", Item("1", "Réservation conservée"));
        var options = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>();
        var cancellation = TestContext.Current.CancellationToken;
        await using var connection = new Microsoft.Data.Sqlite.SqliteConnection(
            $"Data Source={options.Value.DatabasePath};Pooling=False");
        await connection.OpenAsync(cancellation);
        await using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TRIGGER reject_coverage BEFORE INSERT ON reservation_account_coverage
            BEGIN SELECT RAISE(FAIL, 'test coverage write failure'); END;
            """;
        await command.ExecuteNonQueryAsync(cancellation);

        await Assert.ThrowsAsync<Microsoft.Data.Sqlite.SqliteException>(() => Database.ReplaceAccountReservationsAsync(
            options.Value.Accounts[0], Resolver.Resolve("Nantes").Network, [], ObservedAt(1), cancellation));
        var snapshot = await Database.ReadReservationSnapshotAsync(cancellation);
        Assert.Equal("Réservation conservée", Assert.Single(snapshot.Reservations).Item.Title);
        Assert.Equal(ObservedAt(), Assert.Single(snapshot.Coverage).LastSuccessAt);
    }

    private static async Task<ReservationsResponse> ReadReservations(WebApplicationFactory<Program> factory)
    {
        using var client = factory.CreateClient();
        return (await client.GetFromJsonAsync<ReservationsResponse>("/api/reservations", TestContext.Current.CancellationToken))!;
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task InvalidLoanIdentityDoesNotPreventReservationRefresh(bool duplicate)
    {
        var connector = new FakeConnector(Resolver.Resolve("Nantes").Network);
        var options = Options.Create(new LibragoOptions { Accounts = [Account("nantes-account", "Nantes", "Lecteur")] });
        var clock = new Clock(new DateTimeOffset(2026, 9, 26, 8, 0, 0, TimeSpan.Zero));
        var service = new AccountSynchronizationService(options, new LibraryConnectorResolver([connector]), Database,
            clock, NullLogger<AccountSynchronizationService>.Instance);
        var item = new LoanSnapshot("1", "Lecteur", "Titre", null, null, null, null, null, Observation.AddDays(10));
        connector.Loans = [item];
        await service.SynchronizeAllAsync(CancellationToken.None);
        var original = Assert.Single(await Database.GetLoansAsync(CancellationToken.None));
        var success = clock.Now;
        clock.Now = clock.Now.AddDays(1);
        connector.Loans = duplicate ? [item, item] : [item with { ExternalId = " " }];
        connector.Title = "Updated";
        await service.SynchronizeAllAsync(CancellationToken.None);
        Assert.Equal(original, Assert.Single(await Database.GetLoansAsync(CancellationToken.None)));
        var state = Assert.Single(await Database.GetLoanNetworkStatesAsync(CancellationToken.None));
        Assert.Equal(SynchronizationResult.Failed, state.Result);
        Assert.Equal(success, state.LastCompleteSuccessAt);
        Assert.Equal("Updated", Assert.Single(await Database.GetReservationsAsync(CancellationToken.None)).Item.Title);
        Assert.Equal(clock.Now, Assert.Single(await Database.GetReservationNetworkStatesAsync(CancellationToken.None)).LastCompleteSuccessAt);
    }
    [Fact]
    public async Task InvalidLoanSnapshotsPreserveStateAndIdentitiesAreAccountScoped()
    {
        var account = Account("nantes-account", "Nantes", "Lecteur Alpha");
        var network = Resolver.Resolve("Nantes").Network;
        var at = new DateTimeOffset(2026, 9, 26, 8, 0, 0, TimeSpan.Zero);
        var item = new LoanSnapshot("synthetic", "Lecteur", "Titre", null, null, null, null, null, Observation.AddDays(10));
        await Database.ReplaceAccountLoansAsync(account, network, [item], at, CancellationToken.None);
        var original = Assert.Single(await Database.GetLoansAsync(CancellationToken.None));
        foreach (var invalid in new[] { new[] { item, item }, new[] { item with { ExternalId = " " } },
                     new[] { item with { Title = "" } }, new[] { item with { Borrower = " " } } })
        {
            var error = await Assert.ThrowsAsync<LibraryConnectorException>(() =>
                Database.ReplaceAccountLoansAsync(account, network, invalid, at.AddDays(1), CancellationToken.None));
            Assert.Equal(LibraryConnectorFailureKind.InvalidData, error.FailureKind);
            Assert.Equal(original, Assert.Single(await Database.GetLoansAsync(CancellationToken.None)));
        }
        await Database.ReplaceAccountLoansAsync(Account("second-account", "Nantes", "Lecteur Beta"),
            network, [item], at, CancellationToken.None);
        Assert.Equal(2, (await Database.GetLoansAsync(CancellationToken.None)).Count);
    }
    [Fact]
    public async Task AllFourFiltersCombineAndOptionsRemainIndependent()
    {
        var client = Factory.CreateClient();
        await SeedAsync("nantes-account", "Nantes", Item("1", "Nantes Alpha"));
        await SeedAsync("nozay-account", "Nozay", Item("2", "Nozay Alpha"),
            Item("3", "Nozay Beta", ReservationStatus.Suspended, "Lecteur Beta"));
        await SeedAsync("removed-account", "Nozay", Item("4", "Removed reservation"));
        var all = WebUtility.HtmlDecode(await client.GetStringAsync("/Reservations", TestContext.Current.CancellationToken));
        Assert.Contains("Nantes Alpha", all);
        Assert.Contains("Nozay Alpha", all);
        Assert.DoesNotContain("Removed reservation", all);
        Assert.Contains("Centre — Bibliothèque municipale de Nantes", all);
        Assert.Contains("Centre — Réseau des bibliothèques de Nozay", all);
        var libraryKey = (await Database.GetReservationsAsync(CancellationToken.None))
            .First(r => r.NetworkKey == "nozay").PickupFilterKey;
        var query = "/Reservations?SelectedNetwork=nozay&SelectedBorrower=Lecteur%20Alpha&SelectedStatus=Available&SelectedPickupLibrary=" + Uri.EscapeDataString(libraryKey);
        var combined = WebUtility.HtmlDecode(await client.GetStringAsync(query, TestContext.Current.CancellationToken));
        Assert.Contains("Nozay Alpha", combined);
        Assert.DoesNotContain("Nantes Alpha", combined);
        Assert.DoesNotContain("Nozay Beta", combined);
        Assert.Contains("Lecteur Beta", combined);
        Assert.Contains("Centre — Bibliothèque municipale de Nantes", combined);
        Assert.Contains("href=\"#estimated-dates\"", combined);
        Assert.Contains("id=\"estimated-dates\"", combined);
        Assert.Contains("Date estimée", combined);
        Assert.Contains("Retrait au plus tard le", combined);
        foreach (var filter in new[] { "SelectedNetwork=nantes", "SelectedBorrower=Lecteur%20Beta",
                     "SelectedStatus=Suspended", "SelectedPickupLibrary=" + Uri.EscapeDataString(libraryKey) })
        {
            var filtered = await client.GetStringAsync("/Reservations?" + filter, TestContext.Current.CancellationToken);
            Assert.Contains(filter == "SelectedNetwork=nantes" ? "Nantes Alpha" : "Nozay Beta", filtered);
            Assert.DoesNotContain(filter == "SelectedNetwork=nantes" ? "Nozay Beta" : "Nantes Alpha", filtered);
        }
        var loans = await client.GetStringAsync("/", TestContext.Current.CancellationToken);
        Assert.DoesNotContain("selected=\"selected\"", loans);
    }

    [Fact]
    public async Task EstimatesSurviveRestartAndStatusChangesAndSuppliedDatesTakePriority()
    {
        await SeedAsync("nantes-account", "Nantes", Item("1", "Titre", ReservationStatus.Unavailable));
        var first = Assert.Single(await Database.GetReservationsAsync(CancellationToken.None));
        Assert.Null(first.AvailableOn);
        var account = Account("nantes-account", "Nantes", "Lecteur Alpha");
        var network = Resolver.Resolve("Nantes").Network;
        await Database.ReplaceAccountReservationsAsync(account, network, [Item("1", "Titre")], ObservedAt(3), CancellationToken.None);
        var restarted = new LibragoDatabase(Factory.Services.GetRequiredService<IOptions<LibragoOptions>>(),
            Factory.Services.GetRequiredService<IWebHostEnvironment>());
        await restarted.InitializeAsync(CancellationToken.None);
        await restarted.ReplaceAccountReservationsAsync(account, network,
            [Item("1", "Titre", ReservationStatus.Suspended)], ObservedAt(5), CancellationToken.None);
        var later = Assert.Single(await restarted.GetReservationsAsync(CancellationToken.None));
        Assert.Equal(Observation, later.ReservedOn);
        Assert.Equal(Observation.AddDays(3), later.AvailableOn);
        await restarted.ReplaceAccountReservationsAsync(account, network,
            [Item("1", "Titre") with { ReservedOn = Observation.AddDays(-1), AvailableOn = Observation.AddDays(2) }],
            ObservedAt(6), CancellationToken.None);
        var supplied = Assert.Single(await restarted.GetReservationsAsync(CancellationToken.None));
        Assert.Equal(Observation.AddDays(-1), supplied.ReservedOn);
        Assert.Equal(Observation.AddDays(2), supplied.AvailableOn);
        await restarted.ReplaceAccountReservationsAsync(account, network, [], ObservedAt(7), CancellationToken.None);
        Assert.Empty(await restarted.GetReservationsAsync(CancellationToken.None));
    }

    [Fact]
    public async Task LoanBorrowingEstimatesSurviveRestartAndSuppliedDatesTakePriority()
    {
        var account = Account("nantes-account", "Nantes", "Lecteur Alpha");
        var network = Resolver.Resolve("Nantes").Network;
        var observedAt = new DateTimeOffset(2026, 9, 26, 22, 30, 0, TimeSpan.Zero);
        var item = new LoanSnapshot("1", "Lecteur Alpha", "Titre", null, null, null, null, null, Observation.AddDays(30));
        await Database.ReplaceAccountLoansAsync(account, network, [item], observedAt, CancellationToken.None);
        var first = Assert.Single(await Database.GetLoansAsync(CancellationToken.None));
        Assert.Null(first.Item.BorrowedOn);
        Assert.Equal(Observation.AddDays(1), first.BorrowedOn);
        var client = Factory.CreateClient();
        var html = WebUtility.HtmlDecode(await client.GetStringAsync("/", TestContext.Current.CancellationToken));
        Assert.Contains("Emprunté le", html);
        Assert.Contains("href=\"#estimated-dates\"", html);
        var restarted = new LibragoDatabase(Factory.Services.GetRequiredService<IOptions<LibragoOptions>>(),
            Factory.Services.GetRequiredService<IWebHostEnvironment>());
        await restarted.InitializeAsync(CancellationToken.None);
        await restarted.ReplaceAccountLoansAsync(account, network, [item with { DueOn = item.DueOn.AddDays(7) }],
            observedAt.AddDays(3), CancellationToken.None);
        Assert.Equal(first.BorrowedOn,
            Assert.Single(await restarted.GetLoansAsync(CancellationToken.None)).BorrowedOn);
        await restarted.ReplaceAccountLoansAsync(account, network, [item with { BorrowedOn = Observation }],
            observedAt.AddDays(4), CancellationToken.None);
        Assert.Equal(Observation, Assert.Single(await restarted.GetLoansAsync(CancellationToken.None)).BorrowedOn);
        html = await client.GetStringAsync("/", TestContext.Current.CancellationToken);
        Assert.DoesNotContain("id=\"estimated-dates\"", html);
        await restarted.ReplaceAccountLoansAsync(account, network, [], observedAt.AddDays(5), CancellationToken.None);
        await restarted.ReplaceAccountLoansAsync(account, network, [item], observedAt.AddDays(6), CancellationToken.None);
        Assert.Equal(Observation.AddDays(7),
            Assert.Single(await restarted.GetLoansAsync(CancellationToken.None)).BorrowedOn);
    }

    [Fact]
    public async Task RefreshFailuresPreserveReservationsAndLoanFreshnessIsIndependent()
    {
        var options = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>();
        var nantes = new FakeConnector(Resolver.Resolve("Nantes").Network);
        var nozay = new FakeConnector(Resolver.Resolve("Nozay").Network);
        var resolver = new LibraryConnectorResolver([nantes, nozay]);
        var clock = new Clock(new DateTimeOffset(2026, 9, 26, 22, 30, 0, TimeSpan.Zero));
        var synchronization = new AccountSynchronizationService(options, resolver, Database, clock,
            NullLogger<AccountSynchronizationService>.Instance);
        await synchronization.SynchronizeAllAsync(CancellationToken.None);
        Assert.All(await Database.GetReservationsAsync(CancellationToken.None), r => Assert.Equal(Observation.AddDays(1), r.ReservedOn));
        clock.Now = clock.Now.AddHours(1);
        nantes.FailReservations = true;
        nozay.Title = "Updated";
        await synchronization.SynchronizeAllAsync(CancellationToken.None);
        var stored = await Database.GetReservationsAsync(CancellationToken.None);
        Assert.Contains(stored, r => r.NetworkKey == "nantes" && r.Item.Title == "Initial");
        Assert.Contains(stored, r => r.NetworkKey == "nozay" && r.Item.Title == "Updated");
        var state = (await Database.GetReservationNetworkStatesAsync(CancellationToken.None)).Single(s => s.NetworkKey == "nantes");
        Assert.Equal(SynchronizationResult.Failed, state.Result);
        Assert.Equal(clock.Now.AddHours(-1), state.LastCompleteSuccessAt);
        Assert.All(await Database.GetLoanNetworkStatesAsync(CancellationToken.None), s => Assert.Equal(clock.Now, s.LastCompleteSuccessAt));
        nantes.FailReservations = false;
        nantes.FailLoans = true;
        nantes.Title = "Recovered";
        await synchronization.SynchronizeAllAsync(CancellationToken.None);
        Assert.Contains(await Database.GetReservationsAsync(CancellationToken.None), r => r.Item.Title == "Recovered");
    }

    [Fact]
    public async Task PartialNetworkAndEmptyStatesUseReservationFreshness()
    {
        var client = Factory.CreateClient();
        var options = Options.Create(new LibragoOptions
        {
            TimeZone = "Europe/Paris",
            Accounts = [
            Account("nantes-account", "Nantes", "Lecteur Alpha"), Account("second-account", "Nantes", "Lecteur Beta") ]
        });
        var connector = new FakeConnector(Resolver.Resolve("Nantes").Network);
        var clock = new Clock(DateTimeOffset.UtcNow);
        var service = new AccountSynchronizationService(options, new LibraryConnectorResolver([connector]), Database, clock,
            NullLogger<AccountSynchronizationService>.Instance);
        await service.SynchronizeAllAsync(CancellationToken.None);
        connector.FailedAccount = "second-account";
        connector.Title = "Updated";
        clock.Now = clock.Now.AddHours(1);
        await service.SynchronizeAllAsync(CancellationToken.None);
        var state = Assert.Single(await Database.GetReservationNetworkStatesAsync(CancellationToken.None));
        Assert.Equal(SynchronizationResult.Partial, state.Result);
        Assert.Equal(clock.Now.AddHours(-1), state.LastCompleteSuccessAt);
        Assert.Contains(await Database.GetReservationsAsync(CancellationToken.None), r => r.Item.Title == "Initial");
        var never = WebUtility.HtmlDecode(await client.GetStringAsync("/Reservations", TestContext.Current.CancellationToken));
        Assert.Contains("La dernière synchronisation est partielle.", never);
        Assert.Contains("Les réservations précédentes des comptes en échec sont conservées.", never);
        var filtered = WebUtility.HtmlDecode(await client.GetStringAsync("/Reservations?SelectedStatus=Suspended", TestContext.Current.CancellationToken));
        Assert.Contains("Aucune réservation ne correspond à ces filtres", filtered);
        foreach (var network in new[] { "Nantes", "Nozay" })
        {
            var accountId = network == "Nantes" ? "nantes-account" : "nozay-account";
            await SeedAsync(accountId, network);
            var descriptor = Resolver.Resolve(network).Network;
            await Database.SetReservationNetworkStateAsync(descriptor.Key, descriptor.DisplayName,
                DateTimeOffset.UtcNow, SynchronizationResult.Success, [accountId], CancellationToken.None);
        }
        var empty = WebUtility.HtmlDecode(await client.GetStringAsync("/Reservations", TestContext.Current.CancellationToken));
        Assert.Contains("Aucune réservation en cours", empty);
        Assert.DoesNotContain("ne sont pas encore disponibles", empty);
    }

    private sealed class Clock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public async Task MobilePageFitsViewportAndShowsPickupAndSuspensionDetails()
    {
        var client = Factory.CreateClient();
        await SeedAsync("nantes-account", "Nantes", Item("1", "Document disponible") with
        {
            PickupDeadline = DateOnly.FromDateTime(DateTime.Today),
            StatusLabel = "Disponible"
        },
            Item("2", "Document suspendu", ReservationStatus.Suspended) with
            {
                SuspensionStartsOn = Observation,
                SuspensionEndsOn = Observation.AddDays(10),
                PickupDeadline = null
            });
        var html = await client.GetStringAsync("/Reservations", TestContext.Current.CancellationToken);
        using var playwright = await Microsoft.Playwright.Playwright.CreateAsync();
        await using var browser = await playwright.Chromium.LaunchAsync(new() { Headless = true });
        var page = await browser.NewPageAsync(new() { ViewportSize = new() { Width = 375, Height = 812 } });
        await page.SetContentAsync(html);
        var environment = Factory.Services.GetRequiredService<IWebHostEnvironment>();
        await page.AddStyleTagAsync(new()
        {
            Content = await File.ReadAllTextAsync(
            Path.Combine(environment.ContentRootPath, "wwwroot", "css", "site.css"), TestContext.Current.CancellationToken)
        });
        Assert.True(await page.EvaluateAsync<bool>("() => document.documentElement.scrollWidth <= window.innerWidth"));
        Assert.Equal(4, await page.Locator("select").CountAsync());
        Assert.Contains("Retrait au plus tard le", await page.InnerTextAsync("body"));
        Assert.Contains("Fin de suspension le", await page.TextContentAsync("body"));
        await page.SetViewportSizeAsync(1280, 900);
        Assert.True(await page.EvaluateAsync<bool>("() => document.documentElement.scrollWidth <= window.innerWidth"));
    }

    [Fact]
    public async Task VersionOneMigrationKeepsLoansAndInvalidRefreshIsAtomic()
    {
        var database = Database;
        var account = Account("nantes-account", "Nantes", "Lecteur Alpha");
        var network = Resolver.Resolve("Nantes").Network;
        await database.ReplaceAccountLoansAsync(account, network,
            [new LoanSnapshot("1", "Lecteur Alpha", "Prêt conservé", null, null, null, null, null, Observation)],
            DateTimeOffset.UtcNow, CancellationToken.None);
        var options = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>();
        await using (var connection = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={options.Value.DatabasePath};Pooling=False"))
        {
            await connection.OpenAsync(TestContext.Current.CancellationToken);
            await using var command = connection.CreateCommand();
            command.CommandText = """
                CREATE TABLE account_sync (
                    account_id TEXT PRIMARY KEY, network_key TEXT NOT NULL,
                    last_attempt_at TEXT NOT NULL, last_success_at TEXT NULL, result TEXT NOT NULL);
                ALTER TABLE loan_network_sync RENAME TO network_sync;
                DROP TABLE reservations;
                DROP TABLE reservation_network_sync;
                DROP TABLE loan_account_coverage;
                DROP TABLE reservation_account_coverage;
                ALTER TABLE loans DROP COLUMN first_observed_on;
                ALTER TABLE loans RENAME COLUMN library TO branch;
                ALTER TABLE loans ADD COLUMN refreshed_at TEXT NOT NULL DEFAULT '2026-09-26T08:00:00Z';
                PRAGMA user_version = 1;
                """;
            await command.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        }
        await database.InitializeAsync(CancellationToken.None);
        Assert.Equal("Prêt conservé", Assert.Single(await database.GetLoansAsync(CancellationToken.None)).Item.Title);
        await SeedAsync("nantes-account", "Nantes", Item("1", "Original"));
        await Assert.ThrowsAsync<LibraryConnectorException>(() => database.ReplaceAccountReservationsAsync(
            account, network, [Item("1", "Duplicate"), Item("1", "Duplicate")], ObservedAt(1), CancellationToken.None));
        Assert.Equal("Original", Assert.Single(await database.GetReservationsAsync(CancellationToken.None)).Item.Title);
    }

    [Theory]
    [InlineData(2)]
    [InlineData(3)]
    public async Task MigrationPreservesLoansAndNetworkFreshnessAndResetsReservations(int version)
    {
        var database = Database;
        var account = Account("nantes-account", "Nantes", "Lecteur Alpha");
        var network = Resolver.Resolve("Nantes").Network;
        var attemptedAt = new DateTimeOffset(2026, 9, 26, 8, 0, 0, TimeSpan.Zero);
        await database.ReplaceAccountLoansAsync(account, network,
            [new LoanSnapshot("1", "Lecteur Alpha", "Prêt conservé", null, null, null, null, null, Observation)],
            attemptedAt, CancellationToken.None);
        await SeedAsync(account.AccountId, "Nantes", Item("1", "Réservation conservée"));
        await database.SetLoanNetworkStateAsync(network.Key, network.DisplayName, attemptedAt,
            SynchronizationResult.Success, [account.AccountId], CancellationToken.None);
        await database.SetReservationNetworkStateAsync(network.Key, network.DisplayName, attemptedAt,
            SynchronizationResult.Success, [account.AccountId], CancellationToken.None);

        var options = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>();
        await using var connection = new Microsoft.Data.Sqlite.SqliteConnection(
            $"Data Source={options.Value.DatabasePath};Pooling=False");
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TABLE loan_account_sync (
                account_id TEXT PRIMARY KEY, network_key TEXT NOT NULL,
                last_attempt_at TEXT NOT NULL, last_success_at TEXT NULL, result TEXT NOT NULL);
            INSERT INTO loan_account_sync VALUES (
                'nantes-account', 'nantes', '2026-09-26T08:00:00Z', '2026-09-26T08:00:00Z', 'Success');
            """;
        await command.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        if (version == 2)
        {
            command.CommandText = """
                ALTER TABLE loan_account_sync RENAME TO account_sync;
                ALTER TABLE loan_network_sync RENAME TO network_sync;
                """;
            await command.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        }
        command.CommandText = $"DROP TABLE loan_account_coverage; DROP TABLE reservation_account_coverage; ALTER TABLE loans DROP COLUMN first_observed_on; ALTER TABLE loans RENAME COLUMN library TO branch; ALTER TABLE loans ADD COLUMN refreshed_at TEXT NOT NULL DEFAULT '2026-09-26T08:00:00Z'; PRAGMA user_version = {version};";
        await command.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);

        await database.InitializeAsync(CancellationToken.None);
        await database.InitializeAsync(CancellationToken.None);
        Assert.Equal("Prêt conservé", Assert.Single(await database.GetLoansAsync(CancellationToken.None)).Item.Title);
        Assert.Equal(Observation, Assert.Single(await database.GetLoansAsync(CancellationToken.None)).BorrowedOn);
        Assert.Empty(await database.GetReservationsAsync(CancellationToken.None));
        var state = Assert.Single(await database.GetLoanNetworkStatesAsync(CancellationToken.None));
        Assert.Equal(network.Key, state.NetworkKey);
        Assert.Equal(attemptedAt, state.LastAttemptAt);
        Assert.Equal(attemptedAt, state.LastCompleteSuccessAt);
        Assert.Equal(SynchronizationResult.Success, state.Result);
        Assert.True(state.CoversAccounts([account.AccountId]));
        Assert.Empty(await database.GetReservationNetworkStatesAsync(CancellationToken.None));
        command.CommandText = "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('account_sync', 'loan_account_sync');";
        Assert.Equal(0L, await command.ExecuteScalarAsync(TestContext.Current.CancellationToken));
        command.CommandText = "PRAGMA user_version;";
        Assert.Equal(7L, await command.ExecuteScalarAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task VersionFourMigrationBackfillsLocalDatesAndRemovesRefreshTimestamps()
    {
        var account = Account("nantes-account", "Nantes", "Lecteur Alpha");
        var network = Resolver.Resolve("Nantes").Network;
        var item = new LoanSnapshot("1", "Lecteur Alpha", "Titre", null, null, null, "Bibliothèque exemple", null, Observation.AddDays(30));
        await Database.ReplaceAccountLoansAsync(account, network, [item, item with { ExternalId = "2" }],
            new DateTimeOffset(2026, 9, 26, 8, 0, 0, TimeSpan.Zero), CancellationToken.None);
        var options = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>();
        await using var connection = new Microsoft.Data.Sqlite.SqliteConnection(
            $"Data Source={options.Value.DatabasePath};Pooling=False");
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = """
            ALTER TABLE loans ADD COLUMN refreshed_at TEXT NOT NULL DEFAULT '2026-09-26T22:30:00Z';
            UPDATE loans SET refreshed_at = '2026-09-26T08:00:00Z' WHERE external_id = '2';
            ALTER TABLE loans DROP COLUMN first_observed_on;
            ALTER TABLE loans RENAME COLUMN library TO branch;
            PRAGMA user_version = 4;
            DROP TABLE loan_account_coverage;
            DROP TABLE reservation_account_coverage;
            """;
        await command.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        await Database.InitializeAsync(CancellationToken.None);
        await Database.InitializeAsync(CancellationToken.None);
        var loans = await Database.GetLoansAsync(CancellationToken.None);
        Assert.All(loans, loan => Assert.Equal("Bibliothèque exemple", loan.Item.Library));
        Assert.Equal(Observation.AddDays(1), loans.Single(l => l.Item.ExternalId == "1").FirstObservedOn);
        Assert.Equal(Observation, loans.Single(l => l.Item.ExternalId == "2").FirstObservedOn);
        command.CommandText = "SELECT COUNT(*) FROM pragma_table_info('loans') WHERE name = 'refreshed_at';";
        Assert.Equal(0L, await command.ExecuteScalarAsync(TestContext.Current.CancellationToken));
        command.CommandText = "SELECT \"notnull\" FROM pragma_table_info('loans') WHERE name = 'first_observed_on';";
        Assert.Equal(1L, await command.ExecuteScalarAsync(TestContext.Current.CancellationToken));
        await Database.ReplaceAccountLoansAsync(account, network, [item, item with { ExternalId = "2" }],
            new DateTimeOffset(2026, 10, 1, 8, 0, 0, TimeSpan.Zero), CancellationToken.None);
        Assert.Equal(Observation.AddDays(1), (await Database.GetLoansAsync(CancellationToken.None))
            .Single(l => l.Item.ExternalId == "1").FirstObservedOn);
    }

    [Fact]
    public async Task ReservationColumnsPreserveAllSnapshotFieldsAndOptionalNulls()
    {
        var full = new ReservationSnapshot("full", "Lecteur Alpha", "Titre complet", ReservationStatus.Suspended,
            "Suspendue", "Auteur exemple", "Livre", "example", "Bibliothèque exemple",
            Observation.AddDays(-4), Observation.AddDays(-1), Observation.AddDays(5), 0,
            Observation.AddDays(1), Observation.AddDays(2));
        var minimal = new ReservationSnapshot("minimal", "Lecteur Alpha", "Titre minimal", ReservationStatus.Unknown);
        await SeedAsync("nantes-account", "Nantes", full, minimal);
        var restarted = new LibragoDatabase(Factory.Services.GetRequiredService<IOptions<LibragoOptions>>(),
            Factory.Services.GetRequiredService<IWebHostEnvironment>());
        await restarted.InitializeAsync(CancellationToken.None);
        var reservations = await restarted.GetReservationsAsync(CancellationToken.None);
        Assert.Equal(full, reservations.Single(r => r.Item.ExternalId == "full").Item);
        Assert.Equal(minimal, reservations.Single(r => r.Item.ExternalId == "minimal").Item);
        var options = Factory.Services.GetRequiredService<IOptions<LibragoOptions>>();
        await using var connection = new Microsoft.Data.Sqlite.SqliteConnection(
            $"Data Source={options.Value.DatabasePath};Pooling=False");
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM pragma_table_info('reservations') WHERE name = 'snapshot';";
        Assert.Equal(0L, await command.ExecuteScalarAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task LoanLibraryIdentitySurvivesRestartAndCanBeAbsent()
    {
        var account = Account("nantes-account", "Nantes", "Lecteur Alpha");
        var network = Resolver.Resolve("Nantes").Network;
        var item = new LoanSnapshot("1", "Lecteur Alpha", "Titre", null, null, "example", "Bibliothèque exemple",
            null, Observation.AddDays(30));
        var observedAt = new DateTimeOffset(2026, 9, 26, 8, 0, 0, TimeSpan.Zero);
        await Database.ReplaceAccountLoansAsync(account, network,
            [item, item with { ExternalId = "2", LibraryId = null }], observedAt, CancellationToken.None);
        var restarted = new LibragoDatabase(Factory.Services.GetRequiredService<IOptions<LibragoOptions>>(),
            Factory.Services.GetRequiredService<IWebHostEnvironment>());
        await restarted.InitializeAsync(CancellationToken.None);
        var loans = await restarted.GetLoansAsync(CancellationToken.None);
        Assert.Equal(item, loans.Single(l => l.Item.ExternalId == "1").Item);
        Assert.Null(loans.Single(l => l.Item.ExternalId == "2").Item.LibraryId);
        await restarted.ReplaceAccountLoansAsync(account, network, [item with { LibraryId = "updated" }],
            observedAt.AddDays(1), CancellationToken.None);
        var refreshed = Assert.Single(await restarted.GetLoansAsync(CancellationToken.None));
        Assert.Equal("updated", refreshed.Item.LibraryId);
        Assert.Equal(Observation, refreshed.FirstObservedOn);
    }

    private sealed class FakeConnector(LibraryNetworkDescriptor network) : ILibraryConnector
    {
        public LibraryNetworkDescriptor Network => network;
        public string Title { get; set; } = "Initial";
        public bool FailReservations { get; set; }
        public bool FailLoans { get; set; }
        public IReadOnlyList<LoanSnapshot> Loans { get; set; } = [];
        public string? FailedAccount { get; set; }
        public Task<AccountSnapshot> GetAccountSnapshotAsync(LibraryAccountOptions account, CancellationToken cancellationToken)
        {
            var failReservations = FailReservations || account.AccountId == FailedAccount;
            var failLoans = FailLoans;
            return Task.FromResult(new AccountSnapshot(
                ConnectorResult<IReadOnlyList<LoanSnapshot>>.Create(failLoans ? default : Loans,
                    failLoans ? LibraryConnectorFailureKind.Upstream : null),
                ConnectorResult<IReadOnlyList<ReservationSnapshot>>.Create(failReservations ? default : [Item("1", Title)],
                    failReservations ? LibraryConnectorFailureKind.Upstream : null)));
        }
    }
    private readonly string _temporaryDirectory = Path.Combine(Path.GetTempPath(), "librago-tests", Guid.NewGuid().ToString("N"));
    private WebApplicationFactory<Program>? _factory;
    public ValueTask InitializeAsync()
    {
        Directory.CreateDirectory(_temporaryDirectory);
        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureAppConfiguration((_, configuration) =>
            {
                configuration.Sources.Clear();
                configuration.AddInMemoryCollection(TestConfiguration());
            });
            builder.ConfigureServices(services =>
            {
                services.AddDataProtection().UseEphemeralDataProtectionProvider();
                var worker = services.Single(descriptor =>
                    descriptor.ServiceType == typeof(IHostedService) &&
                    descriptor.ImplementationType == typeof(SynchronizationWorker));
                services.Remove(worker);
            });
        });

        return ValueTask.CompletedTask;
    }

    public async ValueTask DisposeAsync()
    {
        if (_factory is not null)
        {
            await _factory.DisposeAsync();
        }

        Directory.Delete(_temporaryDirectory, recursive: true);
    }

    private WebApplicationFactory<Program> Factory =>
        _factory ?? throw new InvalidOperationException("The test application is not initialized.");

    private Dictionary<string, string?> TestConfiguration() => new()
    {
        ["Librago:DatabasePath"] = Path.Combine(_temporaryDirectory, "integration.db"),
        ["Librago:SynchronizationInterval"] = "06:00:00",
        ["Librago:TimeZone"] = "Europe/Paris",
        ["Librago:Accounts:0:AccountId"] = "nantes-account",
        ["Librago:Accounts:0:Network"] = "Nantes",
        ["Librago:Accounts:0:Borrower"] = "Lecteur Alpha",
        ["Librago:Accounts:0:Username"] = "synthetic-user",
        ["Librago:Accounts:0:Password"] = "synthetic-password",
        ["Librago:Accounts:1:AccountId"] = "nozay-account",
        ["Librago:Accounts:1:Network"] = "Nozay",
        ["Librago:Accounts:1:Borrower"] = "",
        ["Librago:Accounts:1:Username"] = "synthetic-user",
        ["Librago:Accounts:1:Password"] = "synthetic-password"
    };

    private static LibraryAccountOptions Account(string id, string network, string borrower) =>
        new()
        {
            AccountId = id,
            Network = network,
            Borrower = borrower,
            Username = "synthetic-user",
            Password = "synthetic-password"
        };

}
