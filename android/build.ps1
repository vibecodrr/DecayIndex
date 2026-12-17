$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot\.."
$build='pw\android'
$env:JAVA_HOME=(Get-ChildItem $build -Directory -Filter 'jdk-*'|Select-Object -First 1).FullName
$tools=(Resolve-Path "$build\build-tools\android-15").Path
$lib=(Resolve-Path "$build\platforms\android-35-ext15\android.jar").Path
$bin="$env:JAVA_HOME\bin"
$folder="$HOME\DecayIndex-Private"
New-Item -ItemType Directory -Force $folder,"$build\classes","$build\dex"|Out-Null
$key="$folder\android-signing.p12"
$pass="$folder\android-signing.password"
if(!(Test-Path $key)){
 if(!(Test-Path $pass)){[IO.File]::WriteAllText($pass,([guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')))}
 & "$bin\keytool.exe" -genkeypair -keystore $key -storepass:file $pass -keyalg RSA -keysize 3072 -validity 10000 -alias decay -dname "CN=DecayIndex, O=vibecodrr, C=GB"
 if($LASTEXITCODE){throw 'Cannot create Android key'}
}
& "$tools\aapt2.exe" compile --dir android\res -o "$build\resources.zip"
if($LASTEXITCODE){throw 'Android resources'}
& "$tools\aapt2.exe" link -I $lib --manifest android\AndroidManifest.xml -o "$build\base.apk" "$build\resources.zip"
if($LASTEXITCODE){throw 'Android link'}
& "$bin\javac.exe" -encoding UTF-8 --release 8 -classpath $lib -d "$build\classes" android\Main.java
if($LASTEXITCODE){throw 'Android compilation'}
& "$bin\jar.exe" cf "$build\app.jar" -C "$build\classes" .
& "$tools\d8.bat" --lib $lib --min-api 26 --output "$build\dex" "$build\app.jar"
if($LASTEXITCODE){throw 'Android dex'}
& "$bin\jar.exe" uf "$build\base.apk" -C "$build\dex" classes.dex
& "$tools\zipalign.exe" -f 4 "$build\base.apk" "$build\aligned.apk"
if($LASTEXITCODE){throw 'Android alignment'}
& "$tools\apksigner.bat" sign --v4-signing-enabled false --ks $key --ks-pass "file:$pass" --out community\public\android.apk "$build\aligned.apk"
if($LASTEXITCODE){throw 'Android signing'}
& "$tools\apksigner.bat" verify --verbose community\public\android.apk
if($LASTEXITCODE){throw 'Android verification'}
