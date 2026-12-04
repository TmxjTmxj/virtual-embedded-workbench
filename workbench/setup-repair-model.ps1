$ErrorActionPreference = 'Stop'
$directory = Join-Path $PSScriptRoot '.tooling/repair-model'
New-Item -Path $directory -ItemType Directory -Force | Out-Null
$binary = Join-Path $directory 'llama-b12843'
$archive = Join-Path $directory 'llama-b12843-bin-win-cpu-x64.zip'
if (!(Test-Path -LiteralPath (Join-Path $binary 'llama-completion.exe'))) {
    curl.exe -fL --silent --show-error --retry 1 -o $archive 'https://github.com/ggml-org/llama.cpp/releases/download/b12843/llama-b12843-bin-win-cpu-x64.zip'
    if ($LASTEXITCODE -ne 0) { throw 'llama.cpp download failed.' }
    if ((Get-FileHash -LiteralPath $archive).Hash -ne '53cc9a5e7a796398a86b0665ff07a360735ad070ee13e4fdd69f68950ff1b44c') {
        throw 'llama.cpp SHA-256 mismatch.'
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $binary -Force
    Remove-Item -LiteralPath $archive
}
$model = Join-Path $directory 'qwen2.5-coder-0.5b-instruct-q2_k.gguf'
$expected = 'f9bddf294ef15c80bb64a2cdcf15d5b25caf88fb4f4a12383bc9f7a01a09c2e3'
if (!(Test-Path -LiteralPath $model) -or (Get-FileHash -LiteralPath $model).Hash -ne $expected) {
    curl.exe -fL --silent --show-error --retry 1 --max-time 150 -o $model 'https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-0.5b-instruct-q2_k.gguf?download=true'
    if ($LASTEXITCODE -ne 0) { throw 'Qwen download failed.' }
    if ((Get-FileHash -LiteralPath $model).Hash -ne $expected) { throw 'Qwen SHA-256 mismatch.' }
}
Get-Item -LiteralPath $model
