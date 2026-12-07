@echo off
title Update BREKTRA
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Update-Brektra.ps1"
if errorlevel 1 pause
