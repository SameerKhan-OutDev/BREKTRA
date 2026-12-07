param([string]$Archive = (Join-Path (Split-Path $PSScriptRoot -Parent) 'release\BREKTRA-Windows-x64.zip'))
$ErrorActionPreference = 'Stop'
$env:STORAGE_MODE = 'demo'
$env:BREKTRA_USE_ENV = '0'
$env:BREKTRA_HOSTED = '0'
$env:BREKTRA_AUTH = '1'
$env:BREKTRA_PORTABLE_ISOLATED = '1'
$env:BREKTRA_AGENT = $null
$env:BREKTRA_AGENT_STOP = $null
$env:BREKTRA_PUBLIC_SEARCH = $null
$env:BREKTRA_SEARXNG_URL = $null
$env:BREKTRA_BRAVE_SEARCH_KEY = $null
$env:OLLAMA_URL = 'http://127.0.0.1:1'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archivePath = (Resolve-Path -LiteralPath $Archive).Path
$root = Split-Path $PSScriptRoot -Parent
$zip = [IO.Compression.ZipFile]::OpenRead($archivePath)
try {
  $files = @($zip.Entries | Where-Object { !$_.FullName.EndsWith('/') })
  $exact = @('server.mjs', 'VERSION.txt', 'README.md', 'ABOUT_BREKTRA.md', 'CHANGELOG.md', '.env.example', 'READ ME FIRST.txt', 'THIRD-PARTY-NOTICES.txt',
    'START BREKTRA.cmd', 'STOP BREKTRA.cmd', 'Run-Brektra.ps1', 'Stop-Brektra.ps1', 'ALLOW LAN ACCESS.cmd', 'Allow-Lan.ps1',
    'Setup_BREKTRA.exe', 'Setup-Brektra.ps1', 'Setup-Tasks.ps1', 'Setup.xaml',
    'UPDATE BREKTRA.cmd', 'Update-Brektra.ps1', 'Portable-Location.ps1', 'UPDATE GUIDE.html',
    'runtime/node.exe', 'runtime/LICENSE.txt', 'dist/index.html', 'dist/brektra-icon.png', 'docs/WORKING_NOTES.md',
    'docs/BREKTRA_IMPLEMENTATION_PLAN_v1.6.2.md', 'docs/IMPLEMENTATION_STATUS.md', 'docs/PERSISTENCE.md',
    'docs/HOSTED_SETUP.md', 'docs/COMPANY_MIGRATION.md', 'docs/LOCAL_SETUP.md')
  foreach ($entry in $files) {
    $path = $entry.FullName.Replace('\', '/')
    if (!$path.StartsWith('BREKTRA/')) { throw "Unexpected archive root: $path" }
    $relative = $path.Substring(8)
    if ($relative -notin $exact -and $relative -notmatch '^dist/assets/[A-Za-z0-9_-]+\.(js|css)$') {
      throw "Non-allowlisted file in ZIP: $path"
    }
  }
  foreach ($required in $exact) {
    if (!($files | Where-Object { $_.FullName.Replace('\', '/') -eq "BREKTRA/$required" })) { throw "Missing $required" }
  }
  $fileCount = $files.Count
} finally { $zip.Dispose() }

$verificationRoot = Join-Path ([IO.Path]::GetTempPath()) ('BREKTRA-Verify-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $verificationRoot | Out-Null
& tar.exe -xf $archivePath -C $verificationRoot
if ($LASTEXITCODE -ne 0) { throw 'ZIP extraction failed.' }
$appRoot = Join-Path $verificationRoot 'BREKTRA'
$run = Join-Path $appRoot 'Run-Brektra.ps1'
$stop = Join-Path $appRoot 'Stop-Brektra.ps1'
$started = $false
try {
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -NoBrowser
  if ($LASTEXITCODE -ne 0) { throw 'Packaged startup failed.' }
  $started = $true
  $instance = Get-Content -LiteralPath (Join-Path $appRoot '.runtime\instance.json') -Raw | ConvertFrom-Json
  if ($instance.port -ne 4310) { throw 'Fresh portable launch changed the fixed default port.' }
  $url = "http://127.0.0.1:$($instance.port)"
  $health = Invoke-RestMethod "$url/api/health"
  if ($health.app -ne 'BREKTRA' -or $health.pid -ne $instance.processId -or $health.workspaceId -ne $instance.workspaceId) { throw 'Packaged identity mismatch.' }
  $expectedVersion = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
  if ($health.version -ne $expectedVersion -or (Get-Content -LiteralPath (Join-Path $appRoot 'VERSION.txt') -Raw).Trim() -ne $expectedVersion) { throw 'Packaged version mismatch.' }
  foreach ($name in @('README.md', 'ABOUT_BREKTRA.md', 'CHANGELOG.md')) {
    if ((Get-FileHash -LiteralPath (Join-Path $appRoot $name)).Hash -ne (Get-FileHash -LiteralPath (Join-Path $root $name)).Hash) { throw "Packaged document differs: $name" }
  }
  $guide = Join-Path $appRoot 'UPDATE GUIDE.html'
  if ((Get-FileHash -LiteralPath $guide).Hash -ne
      (Get-FileHash -LiteralPath (Join-Path $root 'scripts\portable\UPDATE GUIDE.html')).Hash) { throw 'Packaged update guide differs.' }
  $statusCode = 0
  try { $null = Invoke-WebRequest "$url/api/workspace" -UseBasicParsing } catch { $statusCode = [int]$_.Exception.Response.StatusCode }
  if ($statusCode -ne 401) { throw 'Fresh workspace does not require sign-in.' }
  $status = Invoke-RestMethod "$url/api/auth/status"
  if (!$status.setupRequired -or !$status.canSetup) { throw 'Host administrator registration unavailable.' }
  $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $PSDefaultParameterValues['Invoke-RestMethod:WebSession'] = $session
  $PSDefaultParameterValues['Invoke-WebRequest:WebSession'] = $session
  $registration = @{ name = 'Portable test owner'; email = 'portable@example.invalid'; username = 'portable.owner'; password = 'Portable-Test-Password' } | ConvertTo-Json
  $login = @{ identifier = 'PORTABLE.OWNER'; password = 'Portable-Test-Password' } | ConvertTo-Json
  $null = Invoke-RestMethod "$url/api/auth/register" -Method Post -ContentType 'application/json' -Body $registration
  $null = Invoke-RestMethod "$url/api/auth/login" -Method Post -ContentType 'application/json' -Body $login
  $workspace = Invoke-RestMethod "$url/api/workspace"
  $browserAutomation = Invoke-RestMethod "$url/api/browser-automation"
  if ($browserAutomation.preferences.mode -ne 'off' -or !$browserAutomation.preferences.warnings -or
      $browserAutomation.open -or $browserAutomation.run) { throw 'Fresh browser automation is not disabled.' }
  $agent = Invoke-RestMethod "$url/api/setup/agent"
  if ($agent.enabled -or $agent.restartRequired -or $agent.operatorManaged) { throw 'Fresh AI Agent setting is not off and editable.' }
  $agent = Invoke-RestMethod "$url/api/setup/agent" -Method Put -ContentType 'application/json' -Body '{"enabled":true}'
  $agentEnv = Join-Path $appRoot '.env'
  if (!$agent.enabled -or !$agent.restartRequired -or $agent.active -or
      (Get-Content -LiteralPath $agentEnv -Raw).Trim() -ne 'BREKTRA_AGENT=1') { throw 'AI Agent setting did not persist pending restart.' }
  $sample = "TEST_PRESERVE='first line`r`nBREKTRA_AGENT=0`r`nlast line'`r`n"
  $fixture = "export BREKTRA_AGENT = '1'  # preserve this comment`r`n" + $sample
  [IO.File]::WriteAllText($agentEnv, $fixture)
  $agent = Invoke-RestMethod "$url/api/setup/agent" -Method Put -ContentType 'application/json' -Body '{"enabled":false}'
  if ($agent.enabled -or $agent.restartRequired -or
      [IO.File]::ReadAllText($agentEnv) -cne ("export BREKTRA_AGENT = 0  # preserve this comment`r`n" + $sample)) {
    throw 'AI Agent toggle changed unrelated .env content.'
  }
  $agent = Invoke-RestMethod "$url/api/setup/agent" -Method Put -ContentType 'application/json' -Body '{"enabled":true}'
  if (!$agent.restartRequired -or (Invoke-RestMethod "$url/api/workspace").health.agent) { throw 'AI Agent took effect before restart.' }
  $search = Invoke-RestMethod "$url/api/setup/public-search"
  if ($search.enabled -or $search.providerConfigured -or $workspace.health.publicSearch) { throw 'Public search is available without a key.' }
  $statusCode = 0
  try { $null = Invoke-WebRequest "$url/api/setup/public-search" -Method Put -ContentType 'application/json' -Body '{"enabled":true}' -UseBasicParsing }
  catch { $statusCode = [int]$_.Exception.Response.StatusCode }
  if ($statusCode -ne 400) { throw 'Public search accepted enable without a key.' }
  [IO.File]::AppendAllText($agentEnv, "BREKTRA_BRAVE_SEARCH_KEY=portable-test-fixture`r`n")
  $original = [IO.File]::ReadAllText($agentEnv)
  $search = Invoke-RestMethod "$url/api/setup/public-search"
  if (!$search.enabled -or !$search.providerConfigured -or !$search.restartRequired -or $search.active -or
      ($search | ConvertTo-Json -Compress) -match 'portable-test-fixture') { throw 'Existing key did not keep search enabled, or was exposed in the response.' }
  $search = Invoke-RestMethod "$url/api/setup/public-search" -Method Put -ContentType 'application/json' -Body '{"enabled":false}'
  if ($search.enabled -or [IO.File]::ReadAllText($agentEnv) -cne ($original + "BREKTRA_PUBLIC_SEARCH=0`r`n")) { throw 'Disabling search did not preserve the key and other .env entries.' }
  $keylessEnv = [IO.File]::ReadAllText($agentEnv).Replace('BREKTRA_BRAVE_SEARCH_KEY=portable-test-fixture', 'BREKTRA_SEARXNG_URL=http://127.0.0.1:1')
  [IO.File]::WriteAllText($agentEnv, $keylessEnv)
  $search = Invoke-RestMethod "$url/api/setup/public-search" -Method Put -ContentType 'application/json' -Body '{"enabled":true}'
  if (!$search.enabled -or $search.provider -ne 'searxng' -or !$search.restartRequired -or
      (Invoke-RestMethod "$url/api/workspace").health.publicSearch) { throw 'Key-free public search enable did not wait for restart.' }
  $network = Invoke-RestMethod "$url/api/network"
  if (!$network.lan) { throw 'Portable LAN access is not enabled.' }
  if ($network.urls.Count -gt 0) {
    $invitationBody = @{name='Portable guest'; email='guest@example.invalid'; role='viewer'} | ConvertTo-Json
    $invitation = Invoke-RestMethod "$url/api/team/invitations" -Method Post -ContentType 'application/json' -Body $invitationBody
    $invitationUri = [Uri]$invitation.url
    $invitationOrigin = $invitationUri.GetLeftPart([UriPartial]::Authority)
    if ($invitation.scope -ne 'lan' -or $invitationOrigin -notin $network.urls) { throw 'Host-created invitation did not use a LAN address.' }
    foreach ($link in $invitation.urls) {
      if (([Uri]$link).GetLeftPart([UriPartial]::Authority) -notin $network.urls) { throw 'Invitation has an unapproved address.' }
    }
    $guest = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $accept = @{token=$invitationUri.Fragment.Substring(6); username='portable.guest'; password='Portable-Guest-Password'} | ConvertTo-Json
    $null = Invoke-RestMethod "$invitationOrigin/api/auth/accept" -Method Post -ContentType 'application/json' -Body $accept -WebSession $guest
    $guestLogin = @{identifier='portable.guest'; password='Portable-Guest-Password'} | ConvertTo-Json
    $null = Invoke-RestMethod "$invitationOrigin/api/auth/login" -Method Post -ContentType 'application/json' -Body $guestLogin -WebSession $guest
    if ((Invoke-RestMethod "$invitationOrigin/api/workspace" -WebSession $guest).auth.user.username -ne 'portable.guest') { throw 'LAN invitation acceptance/sign-in failed.' }
  }
  foreach ($address in $network.urls) {
    $null = $session.Headers.Remove('Origin')
    $lanHealth = Invoke-RestMethod "$address/api/health" -TimeoutSec 5
    if ($lanHealth.pid -ne $health.pid) { throw 'LAN did not reach the same server.' }
    $statusCode = 0
    try { $null = Invoke-WebRequest "$address/api/workspace" -UseBasicParsing } catch { $statusCode = [int]$_.Exception.Response.StatusCode }
    if ($statusCode -ne 401) { throw 'LAN visitor bypassed sign-in.' }
    $null = Invoke-RestMethod "$address/api/auth/login" -Method Post -ContentType 'application/json' -Body $login
    $lanWorkspace = Invoke-RestMethod "$address/api/workspace" -TimeoutSec 5
    if ($lanWorkspace.health.mode -ne 'demo') { throw 'LAN workspace unavailable.' }
    $statusCode = 0
    try { $null = Invoke-WebRequest "$address/api/linkedin/connect" -Method Post -ContentType 'application/json' -Body '{}' -Headers @{ Origin = $address } -UseBasicParsing }
    catch { $statusCode = [int]$_.Exception.Response.StatusCode }
    if ($statusCode -ne 409) { throw 'LinkedIn authorization started from an address that cannot receive its callback cookie.' }
    $null = Invoke-WebRequest $address -UseBasicParsing -TimeoutSec 5
    foreach ($path in @('/api/setup', '/api/setup/ollama/start', '/api/setup/agent', '/api/setup/public-search', '/api/setup/public-search/options')) {
      $statusCode = 0
      try { $null = Invoke-WebRequest ($address + $path) -Method $(if ($path.EndsWith('/start')) { 'POST' } else { 'GET' }) -UseBasicParsing }
      catch { $statusCode = [int]$_.Exception.Response.StatusCode }
      if ($statusCode -ne 403) { throw "LAN server setup was not protected: $path" }
    }
    $statusCode = 0
    try { $null = Invoke-WebRequest "$address/api/settings/training" -Method Patch -ContentType 'application/json' -Body '{"enabled":false}' -Headers @{ Origin = 'http://attacker.example' } -UseBasicParsing }
    catch { $statusCode = [int]$_.Exception.Response.StatusCode }
    if ($statusCode -ne 403) { throw 'LAN cross-origin mutation was not blocked.' }
    $null = Invoke-RestMethod "$address/api/settings/training" -Method Patch -ContentType 'application/json' -Body '{"enabled":false}' -Headers @{ Origin = $address }
  }
  $null = $session.Headers.Remove('Origin')
  if ($workspace.health.mode -ne 'demo' -or $workspace.state.accounts.Count -ne 1 -or $workspace.state.settings[0].trainingCollection) { throw 'Fresh package did not start with clean demo state.' }
  if ($workspace.state.trainingExamples.Count -ne 0 -or $workspace.state.trainingFeedback.Count -ne 0) { throw 'Package contains captured personal state.' }
  if (!$workspace.auth.required -or $workspace.state.members.Count -ne 1 -or $workspace.state.outreachActions.Count -ne 0) { throw 'Package contains unexpected team/outreach state.' }
  if ($workspace.state.mailboxes[0].provider -ne 'demo' -or $workspace.state.mailboxes[0].sendingEnabled) { throw 'Fresh package has a real or enabled sending mailbox.' }
  if ($workspace.state.companies.Count -ne 0 -or $workspace.state.companyMigrations.Count -ne 0 -or $workspace.state.companyMemberships.Count -ne 0) { throw 'Fresh package contains configured company data.' }
  $setup = Invoke-RestMethod "$url/api/setup"
  if (!$setup.local -or $setup.connected -or $setup.spreadsheetId -or ($setup | ConvertTo-Json -Depth 10) -match 'private_key') { throw 'Packaged setup exposes configuration or is not available in clean local mode.' }
  $html = Invoke-WebRequest $url -UseBasicParsing
  if ($html.StatusCode -ne 200 -or $html.Content -notmatch 'BREKTRA') { throw 'Frontend was not served.' }
  if ($html.Content -notmatch 'rel="icon"[^>]*href="/brektra-icon\.png"' -or
      $html.Content -notmatch 'rel="apple-touch-icon"[^>]*href="/brektra-icon\.png"') { throw 'BREKTRA icon links are missing.' }
  $icon = Invoke-WebRequest "$url/brektra-icon.png" -UseBasicParsing
  if ($icon.StatusCode -ne 200 -or $icon.Headers['Content-Type'] -notmatch '^image/png') { throw 'BREKTRA icon was not served as a PNG.' }
  $assets = [regex]::Matches($html.Content, '(?:src|href)="(/assets/[^\"]+)"')
  if (!$assets.Count) { throw 'Built frontend assets are missing.' }
  foreach ($asset in $assets) {
    $assetResponse = Invoke-WebRequest ($url + $asset.Groups[1].Value) -UseBasicParsing
    if ($assetResponse.StatusCode -ne 200) { throw 'Frontend asset failed.' }
    if ($asset.Groups[1].Value.EndsWith('.js') -and $assetResponse.Content -notmatch 'Real workspace setup') { throw 'Guided setup UI is missing from bundled frontend.' }
    if ($asset.Groups[1].Value.EndsWith('.js') -and ($assetResponse.Content -notmatch 'Build ' -or
        $assetResponse.Content -notmatch [regex]::Escape($expectedVersion))) { throw 'Build version is missing from bundled frontend.' }
    if ($asset.Groups[1].Value.EndsWith('.js') -and $assetResponse.Content -notmatch 'Find prospects on the public web and check the results with Ollama') { throw 'Public Web Search setting is missing from bundled frontend.' }
    if ($asset.Groups[1].Value.EndsWith('.js') -and $assetResponse.Content -notmatch 'PUBLIC WEB SEARCH WALKTHROUGH') { throw 'Public Web Search walkthrough is missing from bundled frontend.' }
  }
  $agentBundle = Get-ChildItem -LiteralPath (Join-Path $appRoot 'dist\assets') -Filter 'AgentPanel-*.js' -File
  if (!(Select-String -LiteralPath $agentBundle.FullName -SimpleMatch 'Find prospects on the public web' -Quiet)) { throw 'Public search is missing from the bundled AI Agent.' }
  foreach ($name in @('WORKING_NOTES.md', 'BREKTRA_IMPLEMENTATION_PLAN_v1.6.2.md', 'IMPLEMENTATION_STATUS.md', 'PERSISTENCE.md', 'HOSTED_SETUP.md', 'COMPANY_MIGRATION.md', 'LOCAL_SETUP.md')) {
    $packaged = (Get-FileHash -LiteralPath (Join-Path $appRoot "docs\$name") -Algorithm SHA256).Hash
    $source = (Get-FileHash -LiteralPath (Join-Path $root "docs\$name") -Algorithm SHA256).Hash
    if ($packaged -ne $source) { throw "Packaged document differs: $name" }
  }
  # Exercise the actual bundled feature with disposable in-memory demo state.
  $preview = Invoke-RestMethod "$url/api/settings/company-migration"
  $preparation = @{ name = 'Portable verification company'; fingerprint = $preview.fingerprint; backupConfirmed = $true } | ConvertTo-Json
  $null = Invoke-RestMethod "$url/api/settings/company-migration" -Method Post -ContentType 'application/json' -Body $preparation
  $prepared = Invoke-RestMethod "$url/api/workspace"
  if ($prepared.state.companies.Count -ne 1 -or $prepared.state.companyMigrations.Count -ne 1) { throw 'Bundled company preparation failed.' }
  foreach ($lead in $prepared.state.leads) {
    if ($lead.companyId -ne $prepared.state.companies[0].id) { throw 'Bundled preparation lost lead ownership.' }
  }
  if (@($prepared.state.mailboxes | Where-Object { $_.sendingEnabled }).Count -ne 0) { throw 'Preparation failed to pause mailbox sending.' }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -NoBrowser
  if ($LASTEXITCODE -ne 0 -or (Invoke-RestMethod "$url/api/health").pid -ne $health.pid) { throw 'Repeated launch did not reuse the process.' }
  $secondRoot = Join-Path $verificationRoot 'second-installation'
  New-Item -ItemType Directory -Path (Join-Path $secondRoot 'runtime') -Force | Out-Null
  foreach ($name in @('Run-Brektra.ps1','Stop-Brektra.ps1','Portable-Location.ps1','server.mjs')) { Copy-Item -LiteralPath (Join-Path $appRoot $name) -Destination (Join-Path $secondRoot $name) }
  Copy-Item -LiteralPath (Join-Path $appRoot 'runtime\node.exe') -Destination (Join-Path $secondRoot 'runtime\node.exe')
  try {
    $conflict = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $secondRoot 'Run-Brektra.ps1') -NoBrowser
    if ($LASTEXITCODE -eq 0 -or ($conflict -join ' ') -notmatch 'Another BREKTRA installation') { throw 'Second installation did not reject the occupied fixed port.' }
    if ((Invoke-RestMethod "$url/api/health").pid -ne $health.pid) { throw 'Conflict disturbed the original server.' }
    Copy-Item -LiteralPath (Join-Path $appRoot '.runtime\instance.json') -Destination (Join-Path $secondRoot '.runtime\instance.json')
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $secondRoot 'Stop-Brektra.ps1')
    if ($LASTEXITCODE -ne 0 -or (Invoke-RestMethod "$url/api/health").pid -ne $health.pid) { throw 'Stop disturbed a different installation.' }
    $listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try {
      "PORT=$($listener.LocalEndpoint.Port)" | Set-Content -LiteralPath (Join-Path $secondRoot '.env')
      $conflict = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $secondRoot 'Run-Brektra.ps1') -NoBrowser
      if ($LASTEXITCODE -eq 0 -or ($conflict -join ' ') -notmatch 'another application') { throw 'Occupied non-BREKTRA port was not rejected.' }
    } finally { $listener.Stop() }
  } finally { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $secondRoot 'Stop-Brektra.ps1') }
  Remove-Item -LiteralPath (Join-Path $appRoot '.runtime\instance.json')
  & (Join-Path $appRoot 'STOP BREKTRA.cmd')
  if ($LASTEXITCODE -ne 0) { throw 'Packaged shutdown failed.' }
  Start-Sleep -Milliseconds 500
  $stillRunning = $false
  try { $null = Invoke-RestMethod "$url/api/health" -TimeoutSec 1; $stillRunning = $true } catch {}
  if ($stillRunning) { throw 'Packaged server remained after stop.' }
  $started = $false
  # A forced launcher stop must also release the new OS ownership lock.
  $env:BREKTRA_LAN = '0'
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -NoBrowser
  if ($LASTEXITCODE -ne 0) { throw 'Packaged restart could not reacquire ownership.' }
  $started = $true
  $restartedProcessId = (Invoke-RestMethod "$url/api/health").pid
  $status = Invoke-RestMethod "$url/api/auth/status"
  if ($status.authenticated -or $status.setupRequired) { throw 'Restart did not preserve registration and revoke sessions.' }
  $null = Invoke-RestMethod "$url/api/auth/login" -Method Post -ContentType 'application/json' -Body $login
  $restarted = Invoke-RestMethod "$url/api/workspace"
  $agent = Invoke-RestMethod "$url/api/setup/agent"
  if (!$agent.enabled -or !$agent.active -or $agent.restartRequired -or !$restarted.health.agent) { throw 'AI Agent setting did not take effect after restart.' }
  $agent = Invoke-RestMethod "$url/api/setup/agent" -Method Put -ContentType 'application/json' -Body '{"enabled":false}'
  if ($agent.enabled -or !$agent.active -or !$agent.restartRequired) { throw 'AI Agent disable was not queued for restart.' }
  $search = Invoke-RestMethod "$url/api/setup/public-search"
  if (!$search.enabled -or !$search.active -or $search.provider -ne 'searxng' -or $search.restartRequired -or
      !$restarted.health.publicSearch) { throw 'Key-free public search enable did not take effect after restart.' }
  $search = Invoke-RestMethod "$url/api/setup/public-search" -Method Put -ContentType 'application/json' -Body '{"enabled":false}'
  if ($search.enabled -or !$search.active -or !$search.restartRequired) { throw 'Public search disable was not queued for restart.' }
  if ((Invoke-RestMethod "$url/api/network").lan) { throw 'PC-only opt-out did not disable LAN sharing.' }
  if ($restarted.state.companies.Count -ne 0) { throw 'Demo preparation did not reset after restart.' }
  'invalid JSON' | Set-Content -LiteralPath (Join-Path $appRoot '.runtime\instance.json')
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $stop
  if ($LASTEXITCODE -ne 0) { throw 'Final packaged stop failed.' }
  if (Get-Process -Id $restartedProcessId -ErrorAction SilentlyContinue) { throw 'Restarted server remained after stop.' }
  $started = $false
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -NoBrowser
  if ($LASTEXITCODE -ne 0) { throw 'Packaged restart for public search disable failed.' }
  $started = $true
  $null = Invoke-RestMethod "$url/api/auth/login" -Method Post -ContentType 'application/json' -Body $login
  $search = Invoke-RestMethod "$url/api/setup/public-search"
  if ($search.active -or $search.enabled -or !$search.providerConfigured -or $search.restartRequired -or
      (Invoke-RestMethod "$url/api/workspace").health.publicSearch) { throw 'Public search disable did not take effect after restart.' }
  $statusCode = 0
  try {
    $null = Invoke-WebRequest "$url/api/prospects/search" -Method Post -ContentType 'application/json' -UseBasicParsing -TimeoutSec 5 `
      -Body '{"role":"Director","sector":"","geography":"","companySize":"","exclusions":"","includeLinkedIn":false}'
  } catch { $statusCode = [int]$_.Exception.Response.StatusCode }
  if ($statusCode -ne 403) { throw 'Disabled public search was not blocked at the API.' }
  $fixtureSource = @'
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/search" || url.searchParams.get("format") !== "json") {
    res.writeHead(403).end();
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
    results: [{ url: "https://studio.example.com/", title: "Studio", content: "Game development studio" }],
  }));
});
server.listen(0, "127.0.0.1", () => writeFileSync("searxng-fixture.port", String(server.address().port)));
'@
  [IO.File]::WriteAllText((Join-Path $verificationRoot 'searxng-fixture.mjs'), $fixtureSource)
  $fixtureProcess = Start-Process -FilePath (Join-Path $appRoot 'runtime\node.exe') -WorkingDirectory $verificationRoot -ArgumentList 'searxng-fixture.mjs' -PassThru -WindowStyle Hidden
  try {
    $portFile = Join-Path $verificationRoot 'searxng-fixture.port'
    for ($i = 0; $i -lt 25 -and !(Test-Path -LiteralPath $portFile); $i++) { Start-Sleep -Milliseconds 200 }
    $fixturePort = [int][IO.File]::ReadAllText($portFile)
    $connectionBody = @{ url = "http://127.0.0.1:$fixturePort" } | ConvertTo-Json
    $statusCode = 0
    try { $null = Invoke-WebRequest "$url/api/setup/public-search/connect" -Method Post -ContentType 'application/json' -Body $connectionBody -UseBasicParsing }
    catch { $statusCode = [int]$_.Exception.Response.StatusCode }
    if ($statusCode -lt 400) { throw 'Walkthrough saved an unverified connection.' }
    $statusCode = 0
    try { $null = Invoke-WebRequest "$url/api/setup/public-search/check" -Method Post -ContentType 'application/json' -Body '{"url":"https://example.com"}' -UseBasicParsing }
    catch { $statusCode = [int]$_.Exception.Response.StatusCode }
    if ($statusCode -lt 400) { throw 'Walkthrough accepted a public host.' }
    $checked = Invoke-RestMethod "$url/api/setup/public-search/check" -Method Post -ContentType 'application/json' -Body $connectionBody
    if ($checked.results -ne 1) { throw 'Walkthrough did not verify a search response.' }
    $beforeConnect = (Invoke-RestMethod "$url/api/health").pid
    $null = Invoke-RestMethod "$url/api/setup/public-search/connect" -Method Post -ContentType 'application/json' -Body $connectionBody
    $search = Invoke-RestMethod "$url/api/setup/public-search"
    if (!$search.active -or $search.restartRequired -or $search.provider -ne 'searxng' -or
        (Invoke-RestMethod "$url/api/health").pid -ne $beforeConnect -or !(Invoke-RestMethod "$url/api/workspace").health.publicSearch -or
        [IO.File]::ReadAllText($agentEnv) -notmatch "BREKTRA_SEARXNG_URL=http://127\.0\.0\.1:$fixturePort") {
      throw 'Walkthrough did not persist and enable the verified provider without restart.'
    }
  } finally { Stop-Process -InputObject $fixtureProcess -ErrorAction SilentlyContinue }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $stop
  if ($LASTEXITCODE -ne 0) { throw 'Packaged stop after public search verification failed.' }
  $started = $false
  [pscustomobject]@{
    archive = $archivePath
    sha256 = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash
    extraction = $appRoot
    allowlistedFiles = $fileCount
    checks = 'fixed port startup, occupied BREKTRA/unrelated port refusal, release version, health identity, clean workspace, frontend/assets, LAN health/workspace/frontend, host-created LAN invitation and acceptance when an interface exists, LAN setup protection, cross-origin blocking, same-origin mutations, PC-only opt-out, document hashes, bundled company preview/apply, AI Agent and Public Web Search persistence and restart, disabled search API protection, SearXNG walkthrough private URL and verification checks and immediate activation, repeat-start reuse, shutdown with missing or invalid instance file, isolation from a second installation, ownership reacquisition, registration persistence, session revocation, demo reset, private-file allowlist'
  } | ConvertTo-Json
} finally {
  if ($started) { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $stop }
}
