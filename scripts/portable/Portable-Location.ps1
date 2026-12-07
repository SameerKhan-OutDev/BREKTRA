function Test-BrektraFolder([string]$Path) {
  if (!$Path -or ![IO.Path]::IsPathRooted($Path) -or $Path.StartsWith('\')) { return $false }
  return (Test-Path -LiteralPath (Join-Path $Path 'server.mjs') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $Path 'Run-Brektra.ps1') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $Path 'VERSION.txt') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $Path 'runtime\node.exe') -PathType Leaf)
}

function Test-BrektraData([string]$Path) {
  return (Test-Path -LiteralPath (Join-Path $Path '.runtime\private.enc') -PathType Leaf) -or
    (Test-Path -LiteralPath (Join-Path $Path '.env') -PathType Leaf)
}

function Get-BrektraLocationFile {
  Join-Path $env:LOCALAPPDATA 'BREKTRA\portable-installation.txt'
}

function Save-BrektraLocation([string]$Root) {
  if ($env:BREKTRA_PORTABLE_ISOLATED -eq '1') { return }
  $file = Get-BrektraLocationFile
  $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $file))
  $temp = $file + '.' + [Guid]::NewGuid().ToString('N')
  try {
    [IO.File]::WriteAllText($temp, $Root)
    if ([IO.File]::Exists($file)) { [IO.File]::Replace($temp, $file, [NullString]::Value) }
    else { [IO.File]::Move($temp, $file) }
  } finally {
    if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
  }
}

function Find-BrektraLocation([string]$Root) {
  if ($env:BREKTRA_PORTABLE_ISOLATED -eq '1') { return }
  if (Test-BrektraData $Root) { return $Root }
  $file = Get-BrektraLocationFile
  if ([IO.File]::Exists($file)) {
    $known = [IO.File]::ReadAllText($file).Trim()
    if (Test-BrektraFolder $known) { return (Resolve-Path -LiteralPath $known).Path }
    if ($known -and [IO.Path]::IsPathRooted($known) -and !$known.StartsWith('\') -and
        (Test-Path -LiteralPath (Join-Path $known '.runtime\portable-update\ready') -PathType Leaf)) {
      return (Resolve-Path -LiteralPath $known).Path
    }
    throw 'The saved BREKTRA folder is unavailable. Open UPDATE BREKTRA and select your existing installation.'
  }
  # Older releases may still be running, or may have been extracted alongside this ZIP.
  $candidates = @()
  try {
    $health = Invoke-RestMethod 'http://127.0.0.1:4310/api/health' -TimeoutSec 1
    if ($health.app -eq 'BREKTRA' -and $health.pid -is [ValueType]) {
      $process = Get-CimInstance Win32_Process -Filter "ProcessId = $([int]$health.pid)"
      if ($process.ExecutablePath -and $process.CommandLine -match '\s(?:server\.mjs|"server\.mjs")\s+--production\s*$') {
        $candidates += Split-Path -Parent (Split-Path -Parent $process.ExecutablePath)
      }
    }
  } catch { }
  $parent = Split-Path -Parent $Root
  if ($parent) {
    $candidates += @(Get-ChildItem -LiteralPath $parent -Directory -Filter '*BREKTRA*' -ErrorAction SilentlyContinue |
      ForEach-Object { $_.FullName; Join-Path $_.FullName 'BREKTRA' })
  }
  $nearby = @($candidates | Where-Object { $_ -ne $Root -and (Test-BrektraFolder $_) -and (Test-BrektraData $_) } | Sort-Object -Unique)
  if ($nearby.Count -eq 1) { return (Resolve-Path -LiteralPath $nearby[0]).Path }
  if ($nearby.Count -gt 1) { throw 'Several BREKTRA folders contain existing data. Open UPDATE BREKTRA and select your workspace folder.' }
}

function Get-BrektraMutex([string]$Root) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $digest = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Root.Replace('\', '/').ToLowerInvariant()))
    return ([BitConverter]::ToString($digest)).Replace('-', '').ToLowerInvariant()
  } finally { $sha.Dispose() }
}
