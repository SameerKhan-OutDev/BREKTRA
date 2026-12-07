@echo off
setlocal
set "BREKTRA_HOME=%~dp0..\BREKTRA-app\BREKTRA"
if not exist "%BREKTRA_HOME%\" set "BREKTRA_HOME=%~dp0release\BREKTRA-Windows-x64"
if exist "%BREKTRA_HOME%\START BREKTRA.cmd" (
  call "%BREKTRA_HOME%\START BREKTRA.cmd"
) else (
  echo START BREKTRA is missing from "%BREKTRA_HOME%". See README.md.
  pause
)
