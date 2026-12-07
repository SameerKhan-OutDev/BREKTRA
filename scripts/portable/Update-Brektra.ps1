param([string]$Target, [switch]$NoBrowser, [switch]$NoStart, [switch]$AllowOlder)
$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
. (Join-Path $source 'Portable-Location.ps1')
$managed = @(
  'server.mjs', 'dist', 'docs', 'runtime', 'README.md', 'ABOUT_BREKTRA.md', 'CHANGELOG.md',
  'VERSION.txt', 'READ ME FIRST.txt', 'THIRD-PARTY-NOTICES.txt', '.env.example',
  'START BREKTRA.cmd', 'STOP BREKTRA.cmd', 'ALLOW LAN ACCESS.cmd', 'Run-Brektra.ps1',
  'Stop-Brektra.ps1', 'Allow-Lan.ps1', 'Setup_BREKTRA.exe', 'Setup-Brektra.ps1',
  'Setup-Tasks.ps1', 'Setup.xaml', 'UPDATE BREKTRA.cmd', 'Update-Brektra.ps1', 'Portable-Location.ps1', 'UPDATE GUIDE.html'
)
$mutex = $null
$locked = $false

function Confirm-RealPath([string]$Path) {
  $item = Get-Item -LiteralPath $Path -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw "The update cannot use a linked file or folder: $Path"
  }
  if ($item.PSIsContainer) {
    foreach ($child in Get-ChildItem -LiteralPath $Path -Force) { Confirm-RealPath $child.FullName }
  }
}

function Copy-AppFiles([string]$From, [string]$To, [bool]$Required) {
  $null = [IO.Directory]::CreateDirectory($To)
  foreach ($name in $managed) {
    $item = Join-Path $From $name
    if (Test-Path -LiteralPath $item) {
      Confirm-RealPath $item
      Copy-Item -LiteralPath $item -Destination $To -Recurse -Force
    } elseif ($Required) { throw "The extracted update is missing $name. Extract the entire ZIP and try again." }
  }
}

function Remove-ManagedPath([string]$Parent, [string]$Name) {
  $path = Join-Path $Parent $Name
  if (!(Test-Path -LiteralPath $path)) { return }
  $absolute = (Resolve-Path -LiteralPath $path).Path
  if ((Split-Path -Parent $absolute) -ne $Parent) { throw "Unexpected path while updating: $absolute" }
  Confirm-RealPath $absolute
  Remove-Item -LiteralPath $absolute -Recurse -Force
}

function Stop-Installation {
  $runtime = Join-Path $Target 'runtime\node.exe'
  $servers = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.ExecutablePath -eq $runtime })
  foreach ($server in $servers) {
    $process = Get-Process -Id $server.ProcessId -ErrorAction SilentlyContinue
    if (!$process -or [Math]::Abs(($process.StartTime - $server.CreationDate).Ticks) -ge 10) { continue }
    if ($server.CommandLine -notmatch '\s(?:server\.mjs|"server\.mjs")\s+--production\s*$') {
      throw 'The installed BREKTRA runtime is still in use. Close it and run the update again.'
    }
    $null = $process.Handle
    Stop-Process -InputObject $process
    if (!$process.WaitForExit(10000)) { throw 'Could not stop your current BREKTRA installation.' }
  }
}

function Restore-AppFiles {
  Stop-Installation
  foreach ($name in $managed) { Remove-ManagedPath $Target $name }
  Copy-AppFiles $backup $Target $false
}

try {
  if (!$Target) {
    try { $Target = Find-BrektraLocation $source } catch { Write-Host $_.Exception.Message }
  }
  if (!$Target -or $Target -eq $source) {
    Add-Type -AssemblyName System.Windows.Forms
    $picker = New-Object Windows.Forms.FolderBrowserDialog
    try {
      $picker.Description = 'Select the existing BREKTRA folder that contains START BREKTRA.'
      $picker.ShowNewFolderButton = $false
      if ($picker.ShowDialog() -ne [Windows.Forms.DialogResult]::OK) { exit 0 }
      $Target = $picker.SelectedPath
    } finally { $picker.Dispose() }
  }
  if (!$Target -or ![IO.Path]::IsPathRooted($Target) -or $Target.StartsWith('\')) {
    throw 'Choose an existing BREKTRA folder on this PC.'
  }
  $Target = (Resolve-Path -LiteralPath $Target).Path
  if ($Target -eq $source) { throw 'Extract the update into a separate folder, then open UPDATE BREKTRA there.' }
  if ((Get-Item -LiteralPath $Target -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'Select the actual installation folder on this PC.'
  }
  if ($source.StartsWith($Target.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Extract the update beside the existing BREKTRA folder and try again.'
  }
  $state = Join-Path $Target '.runtime'
  $pending = Join-Path $state 'portable-update'
  $backup = Join-Path $pending 'previous'
  $ready = Join-Path $pending 'ready'
  if (!(Test-BrektraFolder $Target) -and !(Test-Path -LiteralPath $ready -PathType Leaf)) {
    throw 'Select the existing BREKTRA folder that contains START BREKTRA and VERSION.txt.'
  }
  if (Test-BrektraData $source) { throw 'Use the clean folder extracted from the update ZIP as the update source.' }
  $null = [IO.Directory]::CreateDirectory($state)
  if ((Get-Item -LiteralPath $state -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'BREKTRA private data must be in the installation folder before it can be updated.'
  }
  $mutex = New-Object Threading.Mutex($false, ('Local\BREKTRA-' + (Get-BrektraMutex $Target)))
  try { $locked = $mutex.WaitOne(20000) }
  catch [Threading.AbandonedMutexException] { $locked = $true }
  if (!$locked) { throw 'Another BREKTRA operation is still running. Try the update again in a moment.' }
  if (Test-Path -LiteralPath $pending) {
    Confirm-RealPath $pending
    if (Test-Path -LiteralPath $ready -PathType Leaf) {
      Write-Host 'Recovering application files from the interrupted update...'
      Restore-AppFiles
    }
    Remove-ManagedPath $state 'portable-update'
  }
  $current = [version]([IO.File]::ReadAllText((Join-Path $Target 'VERSION.txt')).Trim())
  $incoming = [version]([IO.File]::ReadAllText((Join-Path $source 'VERSION.txt')).Trim())
  if ($incoming -eq $current -and
      (Get-FileHash -LiteralPath (Join-Path $source 'server.mjs')).Hash -eq
      (Get-FileHash -LiteralPath (Join-Path $Target 'server.mjs')).Hash) {
    Write-Host "BREKTRA $incoming is already installed."
    if (!$NoStart) {
      & (Join-Path $Target 'Run-Brektra.ps1') -ThisFolder -NoBrowser:$NoBrowser
      if ($LASTEXITCODE -ne 0) { throw 'Could not start the installed app.' }
    }
    exit 0
  }
  if ($incoming -lt $current -and !$AllowOlder) {
    $answer = Read-Host "This ZIP is numbered $incoming and the installed build is $current. Type UPDATE to continue with this ZIP"
    if ($answer -cne 'UPDATE') { exit 0 }
  }
  Write-Host "Preparing BREKTRA $incoming for $Target..."
  $staging = Join-Path $pending 'next'
  Copy-AppFiles $source $staging $true
  Stop-Installation
  # Use the new server against the original working directory and keys.
  # The check decrypts and validates existing data before any app files change.
  $check = Start-Process -FilePath (Join-Path $staging 'runtime\node.exe') -WorkingDirectory $Target -WindowStyle Hidden -PassThru -Wait `
    -ArgumentList @('--no-warnings', ('"' + (Join-Path $staging 'server.mjs') + '"'), '--check-storage') `
    -RedirectStandardOutput (Join-Path $pending 'check.out') -RedirectStandardError (Join-Path $pending 'check.err')
  if ($check.ExitCode -ne 0) {
    $reason = (Get-Content -LiteralPath (Join-Path $pending 'check.err') | Where-Object { $_ -match '^Error: ' } | Select-Object -First 1) -replace '^Error: ', ''
    Remove-ManagedPath $state 'portable-update'
    throw "The update could not validate this workspace. The installed app and workspace files are still in place. $reason"
  }
  Write-Host (Get-Content -LiteralPath (Join-Path $pending 'check.out') -Raw).Trim()
  Copy-AppFiles $Target $backup $false
  [IO.File]::WriteAllText($ready, [string]$current)
  try {
    foreach ($name in $managed) { Remove-ManagedPath $Target $name }
    Copy-AppFiles $staging $Target $true
    if (!$NoStart) {
      & (Join-Path $Target 'Run-Brektra.ps1') -NoBrowser -DuringUpdate
      if ($LASTEXITCODE -ne 0) { throw 'The updated app could not start.' }
      $instance = [IO.File]::ReadAllText((Join-Path $state 'instance.json')) | ConvertFrom-Json
      $url = "http://127.0.0.1:$($instance.port)"
      $health = Invoke-RestMethod "$url/api/health" -TimeoutSec 5
      if ($health.app -ne 'BREKTRA' -or $health.version -ne [string]$incoming -or $health.workspaceId -ne $instance.workspaceId) {
        throw 'The running app did not report the expected update.'
      }
      $access = Invoke-RestMethod "$url/api/auth/status" -TimeoutSec 5
      if ($access.workspaceUnavailable) { throw 'The updated app could not load the workspace accounts.' }
    }
    Save-BrektraLocation $Target
  } catch {
    Restore-AppFiles
    Remove-ManagedPath $state 'portable-update'
    throw
  }
  # Once verified, mark the update committed and keep just its previous app files.
  [IO.File]::Delete($ready)
  Remove-ManagedPath $state 'previous-app'
  Move-Item -LiteralPath $backup -Destination (Join-Path $state 'previous-app')
  Remove-ManagedPath $state 'portable-update'
  Write-Host "BREKTRA $incoming is installed. Sign in with your existing account." -ForegroundColor Green
  if (!$NoStart -and !$NoBrowser) { Start-Process $url }
  exit 0
} catch {
  Write-Host "BREKTRA update: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if ($locked) { $mutex.ReleaseMutex() }
  if ($mutex) { $mutex.Dispose() }
}
