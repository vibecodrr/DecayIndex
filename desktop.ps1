$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$package = 'webview-sdk.zip'
if (!(Test-Path $package)) {
  Invoke-WebRequest -UseBasicParsing https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg -OutFile $package
}
if ((Get-FileHash $package).Hash -ne '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA') { throw 'WebView2 package checksum mismatch' }
Expand-Archive $package webview-sdk -Force
Copy-Item webview-sdk/lib/net462/Microsoft.Web.WebView2.Core.dll,webview-sdk/lib/net462/Microsoft.Web.WebView2.WinForms.dll,webview-sdk/runtimes/win-x64/native/WebView2Loader.dll .
Copy-Item webview-sdk/LICENSE.txt WEBVIEW-LICENSE.txt
Copy-Item webview-sdk/NOTICE.txt WEBVIEW-NOTICE.txt
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /win32icon:assets/DecayIndex.ico /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll /out:DecayIndex.exe Launcher.cs
if ($LASTEXITCODE) { throw 'Compilation failed' }

if ($env:DECAYINDEX_SIGN_CERT) {
    $cert = Get-Item ("Cert:\CurrentUser\My\" + $env:DECAYINDEX_SIGN_CERT)
    Set-AuthenticodeSignature -FilePath .\DecayIndex.exe -Certificate $cert -HashAlgorithm SHA256 | Format-List Status,StatusMessage
    if ((Get-AuthenticodeSignature .\DecayIndex.exe).SignerCertificate.Thumbprint -ne $cert.Thumbprint) { throw 'Missing signing certificate on launcher' }
}
