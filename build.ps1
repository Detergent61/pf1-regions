param(
    [ValidateSet('all', 'pf1-v11', 'pf1-v12')]
    [string]$Target = 'all'
)

$ErrorActionPreference = 'Stop'
$moduleRoot = $PSScriptRoot
$tracks = if ($Target -eq 'all') { @('pf1-v11', 'pf1-v12') } else { @($Target) }
foreach ($track in $tracks) {
    $sourceRoot = if ($track -eq 'pf1-v11') { $moduleRoot } else { Join-Path $moduleRoot 'pf1-v12' }
    $manifestPath = Join-Path $sourceRoot 'module.json'
    $manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
    $dist = Join-Path $moduleRoot "dist/$track"
    New-Item -ItemType Directory -Path $dist -Force | Out-Null
    $archive = Join-Path $dist ("pf1-regions-{0}-{1}.zip" -f $manifest.version, $track)
    $files = @('module.json', 'scripts', 'lang', 'README.md', 'LICENSE') | ForEach-Object { Join-Path $sourceRoot $_ }
    Compress-Archive -LiteralPath $files -DestinationPath $archive -Force
    Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $dist 'module.json') -Force
    Write-Output $archive
}
