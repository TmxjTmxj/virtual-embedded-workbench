$ErrorActionPreference = 'Stop'
$tooling = Join-Path $PSScriptRoot '.tooling'
$destination = Join-Path $tooling 'renode-1.17.1'
$archive = Join-Path $tooling 'renode-1.17.1.windows-portable.zip'
New-Item -Path $tooling -ItemType Directory -Force | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $destination 'renode_1.17.1-portable/renode.exe'))) {
    curl.exe -fL --retry 1 -o $archive 'https://github.com/renode/renode/releases/download/v1.17.1/renode-1.17.1.windows-portable.zip'
    if ($LASTEXITCODE -ne 0) { throw 'Renode download failed.' }
    if ((Get-FileHash -LiteralPath $archive).Hash -ne '226e7f984e9532847733ef3befe11063a225991e6ad7e7c1423d1f59edf2e744') {
        throw 'Renode SHA-256 mismatch.'
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $destination -Force
    Remove-Item -LiteralPath $archive
}
Get-Item -LiteralPath (Join-Path $destination 'renode_1.17.1-portable/renode.exe')
