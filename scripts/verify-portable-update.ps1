param(
  [string]$Archive = (Join-Path $PSScriptRoot '..\release\BREKTRA-Windows-x64.zip'),
  [string]$PreviousArchive
)
$ErrorActionPreference = 'Stop'
if (!$PreviousArchive) {
  $release = Join-Path $PSScriptRoot '..\release'
  $PreviousArchive = Get-ChildItem -LiteralPath $release -Directory -Filter 'previous-*' |
    Sort-Object LastWriteTime -Descending |
    ForEach-Object { Join-Path $_.FullName 'BREKTRA-Windows-x64.zip' } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
    Select-Object -First 1
  if (!$PreviousArchive) { throw 'Supply a previous Windows release ZIP with -PreviousArchive.' }
}
$verification = Join-Path ([IO.Path]::GetTempPath()) ('BREKTRA-Update-Verify-' + [Guid]::NewGuid().ToString('N'))
$installedParent = Join-Path $verification 'Installed'
$incomingParent = Join-Path $verification 'Incoming'
foreach ($path in @($installedParent, $incomingParent)) { $null = [IO.Directory]::CreateDirectory($path) }
$installed = Join-Path $installedParent 'BREKTRA'
$incoming = Join-Path $incomingParent 'BREKTRA'
$run = Join-Path $installed 'Run-Brektra.ps1'
$freshRun = Join-Path $incoming 'Run-Brektra.ps1'
$update = Join-Path $incoming 'Update-Brektra.ps1'
$base = 'http://127.0.0.1:4310'
$env:LOCALAPPDATA = Join-Path $verification 'LocalAppData'
$env:BREKTRA_PORTABLE_ISOLATED = $null
$env:BREKTRA_AUTH = '1'
$env:BREKTRA_LAN = '0'
$env:STORAGE_MODE = 'demo'
$env:BREKTRA_HOSTED = '0'
$env:BREKTRA_SECRET_KEY = $null
$env:OLLAMA_URL = 'http://127.0.0.1:1'
$env:BREKTRA_AGENT = $null

function Get-OwnerWorkspace {
  $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $null = Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body $login -WebSession $session
  return @{
    session = $session
    workspace = Invoke-RestMethod "$base/api/workspace" -WebSession $session
  }
}

try {
  & tar.exe -xf (Resolve-Path -LiteralPath $PreviousArchive).Path -C $installedParent
  if ($LASTEXITCODE -ne 0) { throw 'Could not extract the previous release.' }
  & tar.exe -xf (Resolve-Path -LiteralPath $Archive).Path -C $incomingParent
  if ($LASTEXITCODE -ne 0) { throw 'Could not extract the update release.' }
  $previous = [IO.File]::ReadAllText((Join-Path $installed 'VERSION.txt')).Trim()
  $next = [IO.File]::ReadAllText((Join-Path $incoming 'VERSION.txt')).Trim()
  if ($previous -eq $next) { throw 'Use two different release archives for the update test.' }
  $settings = Join-Path $installed '.env'
  [IO.File]::WriteAllText($settings, "BREKTRA_LAN=0`r`nOLLAMA_MODEL=qwen3:1.7b`r`n")
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -NoBrowser
  if ($LASTEXITCODE -ne 0) { throw 'The previous release could not start.' }
  $registration = @{ name = 'Existing owner'; email = 'existing@example.invalid'; password = 'Existing-Owner-Fixture-Password' } | ConvertTo-Json
  $login = @{ identifier = 'existing@example.invalid'; password = 'Existing-Owner-Fixture-Password' } | ConvertTo-Json
  $null = Invoke-RestMethod "$base/api/auth/register" -Method Post -ContentType 'application/json' -Body $registration
  $old = Get-OwnerWorkspace
  $pidBefore = (Invoke-RestMethod "$base/api/health").pid
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $freshRun -NoBrowser
  if ($LASTEXITCODE -ne 0 -or (Invoke-RestMethod "$base/api/health").pid -ne $pidBefore) { throw 'Fresh extract did not find the running legacy installation.' }
  if (Test-Path -LiteralPath (Join-Path $incoming '.runtime')) { throw 'Fresh extract created separate workspace data.' }
  $secretStore = Join-Path $installed '.runtime\private.enc'
  $preserved = @{}
  foreach ($path in @($settings, $secretStore, (Join-Path $installed '.runtime\private-key.dpapi'))) {
    $preserved[$path] = (Get-FileHash -LiteralPath $path).Hash
  }
  $ciphertext = [IO.File]::ReadAllBytes($secretStore)
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -Stop
  if ($LASTEXITCODE -ne 0) { throw 'Could not stop the test app before simulating damaged storage.' }
  [IO.File]::WriteAllText($secretStore, 'simulated invalid ciphertext')
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $update -NoBrowser
  if ($LASTEXITCODE -eq 0 -or [IO.File]::ReadAllText($secretStore) -cne 'simulated invalid ciphertext' -or
      [IO.File]::ReadAllText((Join-Path $installed 'VERSION.txt')).Trim() -ne $previous) {
    throw 'The updater replaced incompatible workspace data or installed files.'
  }
  [IO.File]::WriteAllBytes($secretStore, $ciphertext)
  $pending = Join-Path $installed '.runtime\portable-update'
  $null = [IO.Directory]::CreateDirectory($pending)
  & tar.exe -xf (Resolve-Path -LiteralPath $PreviousArchive).Path -C $pending
  if ($LASTEXITCODE -ne 0) { throw 'Could not stage the interrupted-update fixture.' }
  Move-Item -LiteralPath (Join-Path $pending 'BREKTRA') -Destination (Join-Path $pending 'previous')
  [IO.File]::WriteAllText((Join-Path $pending 'ready'), $previous)
  Remove-Item -LiteralPath (Join-Path $installed 'server.mjs')
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $update -NoBrowser
  if ($LASTEXITCODE -ne 0) { throw 'The portable updater failed.' }
  $health = Invoke-RestMethod "$base/api/health"
  $new = Get-OwnerWorkspace
  if ($health.version -ne $next -or $new.workspace.auth.user.id -ne $old.workspace.auth.user.id -or
      $new.workspace.auth.user.role -ne 'owner') { throw 'The updated app did not open the original owner workspace.' }
  foreach ($path in $preserved.Keys) {
    if ((Get-FileHash -LiteralPath $path).Hash -ne $preserved[$path]) { throw "Update modified private data at $path." }
  }
  $rollback = Join-Path $installed '.runtime\previous-app\VERSION.txt'
  if ([IO.File]::ReadAllText($rollback).Trim() -ne $previous) { throw 'The previous app version was not retained.' }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $update -NoBrowser
  if ($LASTEXITCODE -ne 0 -or [IO.File]::ReadAllText($rollback).Trim() -ne $previous -or
      (Invoke-RestMethod "$base/api/health").pid -ne $health.pid) { throw 'Reopening the same update replaced rollback files or restarted the app.' }
  $guide = "$base/api/setup-progress/linkedin"
  $legacy = '{"progress":{"status":"active","step":"callback","admin":true},"importLegacy":true}'
  $first = Invoke-RestMethod $guide -Method Put -ContentType 'application/json' -Body $legacy -WebSession $new.session
  $null = Invoke-RestMethod $guide -Method Put -ContentType 'application/json' -Body '{"progress":{"status":"skipped","step":"credentials"}}' -WebSession $new.session
  $repeat = Invoke-RestMethod $guide -Method Put -ContentType 'application/json' -Body $legacy -WebSession $new.session
  if ($first.progress.step -ne 'callback' -or $repeat.progress.step -ne 'credentials') { throw 'Legacy walkthrough import overwrote saved progress.' }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -Stop
  if ($LASTEXITCODE -ne 0) { throw 'Could not stop the updated installation.' }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $freshRun -NoBrowser
  if ($LASTEXITCODE -ne 0) { throw 'Fresh extract did not start the registered, stopped installation.' }
  $restarted = Get-OwnerWorkspace
  $progress = Invoke-RestMethod $guide -WebSession $restarted.session
  if ($progress.progress.step -ne 'credentials' -or $restarted.workspace.auth.user.id -ne $old.workspace.auth.user.id) {
    throw 'Setup progress or owner identity was lost after restart.'
  }
  Write-Host "Portable update verified: $previous -> $next. Owner, settings, encrypted store, discovery, compatibility rejection, interrupted update recovery, and walkthrough restart passed."
} finally {
  if (Test-Path -LiteralPath $run) { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run -Stop }
  if ((Resolve-Path -LiteralPath $verification).Path -eq $verification -and (Split-Path -Leaf $verification) -match '^BREKTRA-Update-Verify-[0-9a-f]{32}$') {
    Remove-Item -LiteralPath $verification -Recurse -Force
  }
}
