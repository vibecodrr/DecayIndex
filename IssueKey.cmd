@echo off
cd /d "%~dp0"
if exist node.exe (set "runtime=.\node.exe") else (set "runtime=node")
"%runtime%" owner.mjs issue %1
if not errorlevel 1 start "" "%USERPROFILE%\DecayIndex-Private"
pause
