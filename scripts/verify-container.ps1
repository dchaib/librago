param(
    [Parameter(Mandatory = $true)]
    [string]$Image
)

$ErrorActionPreference = "Stop"
$taskRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("librago-container-" + [Guid]::NewGuid().ToString("N"))
$containerName = "librago-check-" + [Guid]::NewGuid().ToString("N")
$volumeName = "librago-check-" + [Guid]::NewGuid().ToString("N")
$configPath = Join-Path $taskRoot "appsettings.Local.json"
$port = 18080

function Invoke-Container {
    param([string[]]$Arguments)

    & docker @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Docker command failed: docker $($Arguments -join ' ')"
    }
}

function Wait-ForHealth {
    for ($attempt = 1; $attempt -le 30; $attempt++) {
        try {
            $response = Invoke-WebRequest "http://127.0.0.1:$port/health" -UseBasicParsing
            if ($response.StatusCode -eq 200) {
                return
            }
        }
        catch {
        }

        Start-Sleep -Seconds 1
    }

    Invoke-Container @("logs", $containerName)
    throw "The container did not become healthy."
}

try {
    New-Item -ItemType Directory -Path $taskRoot | Out-Null
    @'
{
  "Librago": {
    "DatabasePath": "/data/librago.db",
    "Accounts": []
  }
}
'@ | Set-Content -Path $configPath -NoNewline

    Invoke-Container @("volume", "create", $volumeName)
    Invoke-Container @(
        "run", "--detach", "--init", "--name", $containerName,
        "--publish", "127.0.0.1:$port`:8080",
        "--read-only", "--tmpfs", "/tmp", "--shm-size", "1gb",
        "--security-opt", "no-new-privileges:true",
        "--security-opt", "seccomp=./seccomp_profile.json",
        "--volume", "$volumeName`:/data",
        "--mount", "type=bind,src=$configPath,dst=/config/appsettings.Local.json,readonly",
        $Image)
    Wait-ForHealth
    Invoke-Container @("exec", $containerName, "/bin/sh", "-c", 'test "$(id -u)" -ne 0')
    Invoke-Container @("cp", "$containerName`:/data/librago.db", (Join-Path $taskRoot "before-restart.db"))

    Invoke-Container @("restart", $containerName)
    Wait-ForHealth
    Invoke-Container @("cp", "$containerName`:/data/librago.db", (Join-Path $taskRoot "after-restart.db"))

    if ((Get-Item (Join-Path $taskRoot "before-restart.db")).Length -eq 0 -or
        (Get-Item (Join-Path $taskRoot "after-restart.db")).Length -eq 0) {
        throw "SQLite persistence was not verified."
    }

    $browserProbe = @'
const assert = require('node:assert/strict');
const { chromium } = require('/app/.playwright/package');
const origin = 'http://127.0.0.1:8080';

async function checkWebRoutes(page) {
  for (const [route, heading] of [
    ['/', '#dashboard-heading'],
    ['/loans', '#loans-heading'],
    ['/reservations', '#reservations-heading']
  ]) {
    const response = await page.goto(origin + route);
    assert.equal(response.status(), 200, route);
    assert.equal(response.headers()['cache-control'], 'no-cache', route);
    await page.locator(heading).waitFor({ timeout: 5000 });
  }

  const head = await fetch(origin + '/loans', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.match(head.headers.get('content-type'), /^text\/html/);

  const bundle = await page.locator('script[src^="/assets/"]').getAttribute('src');
  const asset = await fetch(origin + bundle);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control'), /\bimmutable\b/);

  for (const route of ['/api/loans', '/api/reservations']) {
    const api = await fetch(origin + route);
    assert.equal(api.status, 200, route);
    assert.match(api.headers.get('content-type'), /^application\/json/, route);
    assert.equal(api.headers.get('cache-control'), 'no-store', route);
  }

  for (const route of ['/api', '/api/unknown']) {
    const missingApi = await fetch(origin + route);
    assert.equal(missingApi.status, 404, route);
    assert.match(missingApi.headers.get('content-type'), /^application\/problem\+json/, route);
    assert.equal(missingApi.headers.get('cache-control'), 'no-store', route);
  }

  for (const route of ['/assets/missing.js', '/assets/missing', '/brand/missing', '/health/unknown', '/css/site.css']) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 404, route);
    assert.doesNotMatch(await response.text(), /<div id="root">/, route);
  }

  const missingPage = await page.goto(origin + '/unknown/nested');
  assert.equal(missingPage.status(), 200);
  await page.getByRole('heading', { level: 1, name: 'Page introuvable' }).waitFor({ timeout: 5000 });
  await page.locator('main').getByRole('link', { name: /Retour/ }).click();
  await page.locator('#dashboard-heading').waitFor({ timeout: 5000 });

  const post = await fetch(origin + '/loans', { method: 'POST' });
  assert.ok(post.status >= 400, 'POST /loans must be rejected');
  assert.doesNotMatch(await post.text(), /<div id="root">/);
}

(async () => {
  for (const headless of [true, false]) {
    const browser = await chromium.launch({ headless, channel: 'chromium', chromiumSandbox: true });
    try {
      if (headless) await checkWebRoutes(await browser.newPage());
    } finally {
      await browser.close();
    }
  }
})().catch(error => { console.error(error.message); process.exit(1); });
'@
    $browserProbe | & docker exec --interactive --env DISPLAY=:99 $containerName /app/.playwright/node/linux-x64/node -
    if ($LASTEXITCODE -ne 0) {
        throw "The Chromium or web routing check failed."
    }
}
finally {
    & docker rm --force $containerName 2>$null | Out-Null
    & docker volume rm $volumeName 2>$null | Out-Null

    if ((Test-Path -LiteralPath $taskRoot) -and
        $taskRoot.StartsWith([System.IO.Path]::GetTempPath(), [StringComparison]::OrdinalIgnoreCase) -and
        (Split-Path -Leaf $taskRoot).StartsWith("librago-container-", [StringComparison]::Ordinal)) {
        Remove-Item -LiteralPath $taskRoot -Recurse -Force
    }
}
