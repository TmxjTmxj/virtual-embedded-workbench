$ErrorActionPreference = 'Stop'
$toolsDir = Join-Path $PSScriptRoot '.tooling'
New-Item -ItemType Directory -Path $toolsDir -Force | Out-Null
$archive = Join-Path $toolsDir 'arduino-cli.zip'
$url = 'https://downloads.arduino.cc/arduino-cli/arduino-cli_1.3.1_Windows_64bit.zip'
Invoke-WebRequest -Uri $url -OutFile $archive
$expected = 'CFECE6F356FDC9CA003CC3F0A488470030719C8E0E7BFCE5E42AC9410D87441F'
if ((Get-FileHash -LiteralPath $archive).Hash -ne $expected) { throw 'Arduino CLI SHA-256 mismatch' }
Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $toolsDir 'cli') -Force
$env:ARDUINO_DIRECTORIES_DATA = Join-Path $toolsDir 'arduino-data'
$env:ARDUINO_DIRECTORIES_USER = Join-Path $toolsDir 'arduino-user'
$arduino = Join-Path $toolsDir 'cli/arduino-cli.exe'
& $arduino core update-index
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $arduino core install 'arduino:avr@1.8.6'
exit $LASTEXITCODE
