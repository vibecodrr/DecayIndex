@echo off
cd /d "%~dp0"
if not exist node.exe (
  echo Copy the Windows x64 Node.js 24 runtime to node.exe before packaging.
  exit /b 1
)
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /out:DecayIndex.exe Launcher.cs || exit /b 1
DecayIndex.exe --test || exit /b 1
powershell.exe -NoProfile -Command "Compress-Archive -Force -Path DecayIndex.exe,DecayIndex.cmd,node.exe,NODE-LICENSE.txt,vendor,uk.json,index.html,style.css,app.js,server.mjs,test.mjs,smoke.mjs,README.md,LICENSE,.env.example -DestinationPath DecayIndex-UK-Windows-x64.zip"
