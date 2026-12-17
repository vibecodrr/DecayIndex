@echo off
cd /d "%~dp0"
if not exist node.exe (
  echo Copy the Windows x64 Node.js 24 runtime to node.exe before packaging.
  exit /b 1
)
powershell.exe -NoProfile -File .\desktop.ps1 || exit /b 1
node.exe --test test.mjs || exit /b 1
powershell.exe -NoProfile -Command "Compress-Archive -Force -Path DecayIndex.exe,DecayIndex.cmd,node.exe,NODE-LICENSE.txt,vendor,uk.json,index.html,style.css,app.js,gate.js,visual.mjs,vault.mjs,discovery.mjs,news.mjs,deep.mjs,server.mjs,footprints.bundle.mjs,TILES-LICENSE.txt,README.md,LICENSE,LICENSE-MIT-legacy.txt,.env.example,Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.WinForms.dll,WebView2Loader.dll,WEBVIEW-LICENSE.txt,WEBVIEW-NOTICE.txt -DestinationPath DecayIndex-UK-Windows-x64.zip; if (!$?) {exit 1}"
