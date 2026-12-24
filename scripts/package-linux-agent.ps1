#requires -Version 7.3
[CmdletBinding()]
param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$agent = Join-Path $root 'agent'
$native = Join-Path $root 'src-tauri/native/linux-agent'
$packages = Join-Path $agent 'target/packages'
$targets = [ordered]@{
    arm64 = 'aarch64-unknown-linux-musl'
    armv7hf = 'armv7-unknown-linux-musleabihf'
    x86_64 = 'x86_64-unknown-linux-musl'
}

$metadata = cargo metadata --manifest-path "$agent/Cargo.toml" --locked --no-deps --format-version 1
if ($LASTEXITCODE -ne 0) { throw 'Cannot read Linux Agent metadata' }
$version = ($metadata | ConvertFrom-Json).packages.Where({ $_.name -eq 'lazyterm-agent' })[0].version
if ($version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$') { throw 'Expected a three-part Linux Agent version' }

if (!$SkipBuild) {
    $previous = $env:RUSTFLAGS
    try {
        $env:RUSTFLAGS = '-C linker=rust-lld'
        $targetArgs = foreach ($target in $targets.Values) { '--target'; $target }
        cargo build --release --locked --manifest-path "$agent/Cargo.toml" --target-dir "$agent/target" @targetArgs
        if ($LASTEXITCODE -ne 0) { throw 'Linux Agent compilation failed' }
    } finally {
        $env:RUSTFLAGS = $previous
    }
}

function Write-AgentEntry($Writer, $Path, $Name, $Mode = 420) {
    $entry = [System.Formats.Tar.PaxTarEntry]::new([System.Formats.Tar.TarEntryType]::RegularFile, $Name)
    $entry.Mode = [System.IO.UnixFileMode]$Mode
    $entry.DataStream = if ($Path -is [byte[]]) { [IO.MemoryStream]::new($Path) } else { [IO.File]::OpenRead($Path) }
    try { $Writer.WriteEntry($entry) } finally { $entry.DataStream.Dispose() }
}

# Reject stale cross-compiled outputs before replacing any embedded executable.
foreach ($target in $targets.Values) {
    $bytes = [IO.File]::ReadAllBytes("$agent/target/$target/release/lazyterm-agent")
    if (![Text.Encoding]::Latin1.GetString($bytes).Contains("lazyterm-agent $version`n")) {
        throw "Expected Linux Agent $version for $target. Recompile before packaging."
    }
}
[void][IO.Directory]::CreateDirectory($packages)
$embeddedHashes = foreach ($arch in $targets.Keys) {
    $target = $targets[$arch]
    [void][IO.Directory]::CreateDirectory("$native/$arch")
    $binary = "$native/$arch/lazyterm-agent"
    Copy-Item -LiteralPath "$agent/target/$target/release/lazyterm-agent" -Destination $binary -Force
    $hash = (Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $arch/lazyterm-agent"
    $name = "lazyterm-agent-linux-$arch.tar.gz"
    $source = @('https://github.com/LeoJhon8/LazyTerm', "lazyterm-agent $version", $target, "$hash  lazyterm-agent")
    if ($env:GITHUB_SHA) { $source += $env:GITHUB_SHA }
    $gzip = [IO.Compression.GZipStream]::new([IO.File]::Create("$packages/$name"), [IO.Compression.CompressionLevel]::Optimal)
    try {
        $writer = [System.Formats.Tar.TarWriter]::new($gzip, [System.Formats.Tar.TarEntryFormat]::Pax, $true)
        try {
            Write-AgentEntry $writer $binary 'lazyterm-agent' 493 # 0755, including archives created on Windows
            Write-AgentEntry $writer ([Text.Encoding]::ASCII.GetBytes(($source -join [char]10) + [char]10)) 'SOURCE.txt'
            foreach ($file in 'LICENSE', 'THIRD_PARTY_NOTICES.md') { Write-AgentEntry $writer "$root/$file" $file }
            foreach ($file in 'Cargo.toml', 'Cargo.lock') { Write-AgentEntry $writer "$agent/$file" "agent/$file" }
            foreach ($src in Get-ChildItem "$agent/src" -File -Recurse -Filter '*.rs') {
                $relative = [IO.Path]::GetRelativePath($agent, $src.FullName).Replace('\', '/')
                Write-AgentEntry $writer $src.FullName "agent/$relative"
            }
        } finally { $writer.Dispose() }
    } finally { $gzip.Dispose() }
    $archiveHash = (Get-FileHash "$packages/$name" -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText("$packages/$name.sha256", "$archiveHash  $name" + [char]10)
}
[IO.File]::WriteAllText("$native/VERSION", "$version`n")
[IO.File]::WriteAllText("$native/SHA256SUMS", ($embeddedHashes -join [char]10) + [char]10)
$checksums = foreach ($arch in $targets.Keys) { Get-Content "$packages/lazyterm-agent-linux-$arch.tar.gz.sha256" }
[IO.File]::WriteAllText("$packages/SHA256SUMS", ($checksums -join [char]10) + [char]10)
Write-Host "Packaged Linux Agent $version in $packages"
