# Web hosting and toolchains

The web frontend uses React, TypeScript, Vite, and React Router as a client-side SPA. Tailwind CSS 4 and editable shadcn/ui components built on Base UI supply styling integration and interaction primitives.

ASP.NET Core serves the compiled frontend assets and a same-origin application API in one deployable image. There is no React SSR, Next.js, or frontend Node.js server at runtime. Playwright's private Node executable remains separate provider automation tooling.

## Repository and build boundary

```text
/
├── server/
│   ├── src/Librago/Librago.csproj
│   ├── tests/Librago.Tests/Librago.Tests.csproj
│   ├── Librago.slnx
│   ├── Directory.Build.props
│   ├── Directory.Packages.props
│   └── NuGet.Config
├── web/
│   ├── src/
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.ts
├── docs/
├── scripts/
├── global.json
├── .node-version
├── Dockerfile
├── compose.yaml
└── README.md
```

The root `global.json` selects the .NET SDK and test runner, and the root `.node-version` specifies the Node.js version for compatible version managers. Run .NET commands from `server/` and frontend commands from `web/`; Docker, Compose, and deployment validation scripts use the repository root. .NET commands can also run from the repository root with explicit paths, such as `dotnet test --solution server/Librago.slnx`.

The repository has two physical toolchain boundaries. The .NET application and test projects are `Librago` and `Librago.Tests`, with `Librago.*` namespaces. Application responsibilities share one application project, and the root build coordinates the two toolchains without a monorepo orchestration framework.

The root product build assembles both toolchains. Frontend dependencies use locked installation with `npm ci`; Vite output is included in ASP.NET Core's `wwwroot`. A complete publish fails when required frontend assets are missing. A backend-only publish produces only the server artifact. Docker uses a frontend build stage and one final .NET runtime image.

## Hosting and routing contract

A reverse proxy terminates public HTTPS, protects the interface and API with Forward Auth, and forwards requests to Librago while preserving the public origin. Compiled assets and the API share that origin, without a production cross-origin SPA/API requirement or corresponding CORS configuration. Application-managed authentication is deferred; see the [access model](authentication.md).

React Router defines the UI routes. ASP.NET Core serves `index.html` for unmatched GET and HEAD requests outside the reserved paths when the URL does not look like a file. Routing reserves:

- `/api` and its descendants for the HTTP API;
- `/health` and its descendants for health checks;
- `/assets`, `/brand`, and file paths for static assets. Missing files return `404`.

Unknown API paths return `404` with Problem Details. On an unknown UI URL, the server returns the SPA document with `200` and React displays the not-found page.

Hashed `/assets` files use immutable caching and the SPA document is revalidatable. Private API responses follow the [security policy](security.md#browser-security-baseline). Public static documents and bundles contain no application data.

## Development and publishing

.NET and frontend builds are independently runnable. The Docker build installs and builds the frontend, restores locked .NET dependencies, and includes the assets in the application output. A standalone `dotnet publish` produces the backend artifact without requiring Node.js. Browser checks require the matching Playwright Chromium installation.

Vite runs on loopback over HTTP and proxies `/api` requests to the loopback ASP.NET Core development server. No OIDC provider, simulated identity or local TLS certificate is required. Production HTTPS and Forward Auth are supplied by the deployment proxy; Vite/HMR allowances remain confined to development.

## Design-system relationship

```text
Librago design documentation
        -> primitive and semantic tokens
        -> Tailwind theme integration
        -> editable shadcn / Base UI primitives
        -> Librago application components
```

[Principles](../design/principles.md) and [visual foundations](../design/foundations.md) define Librago's visual direction. Use the default conventions and accessible interaction primitives of shadcn/ui, Base UI and Tailwind CSS 4 wherever practical. Adapt tokens or components only for demonstrated screen or product needs; component APIs and implementations are defined in the frontend, not in separate design specifications. Feature documentation owns domain-specific behaviors and responsive compositions.

Technical token/theme mappings and component recipes translate these design roles into the frontend. The design-system references describe their visual and interaction semantics.
