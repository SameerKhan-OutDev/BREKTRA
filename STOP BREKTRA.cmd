@echo off
setlocal
set "BREKTRA_HOME=%~dp0..\BREKTRA-app\BREKTRA"
if not exist "%BREKTRA_HOME%\" set "BREKTRA_HOME=%~dp0release\BREKTRA-Windows-x64"
if exist "%BREKTRA_HOME%\STOP BREKTRA.cmd" (
  call "%BREKTRA_HOME%\STOP BREKTRA.cmd"
) else (
  echo STOP BREKTRA is missing from "%BREKTRA_HOME%".
  pause
)
