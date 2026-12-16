@echo off
cd /d "%~dp0"
set "runtime=node"
if exist node.exe set "runtime=.\node.exe"
"%runtime%" server.mjs --open
if errorlevel 1 pause
