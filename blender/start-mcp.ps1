param([string]$BlenderPath = '')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
if (-not $BlenderPath) { $BlenderPath = 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe' }
if (-not (Test-Path -LiteralPath $BlenderPath)) {
    $installRoot = Join-Path $env:ProgramFiles 'Blender Foundation'
    $candidates = Get-ChildItem -LiteralPath $installRoot -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
    foreach ($candidate in $candidates) {
        $candidateExe = Join-Path $candidate.FullName 'blender.exe'
        if (Test-Path -LiteralPath $candidateExe) { $BlenderPath = $candidateExe; break }
    }
}
if (-not (Test-Path -LiteralPath $BlenderPath)) { throw 'Blender was not found. Rerun with -BlenderPath followed by the full path to blender.exe.' }
$scenePath = Join-Path $PSScriptRoot 'ballon-dor-action-museum.blend'
$bridgePath = Join-Path $PSScriptRoot 'start_mcp_background.py'
if (-not (Test-Path -LiteralPath $scenePath)) { throw 'The museum .blend file is missing. Run the scene build script first.' }
Write-Host 'Starting the standalone museum. Keep this terminal open. Ctrl+C stops this instance.'
Write-Host 'If port 9876 is already occupied, use the existing MCP instance or close that instance yourself.'
& $BlenderPath --background --online-mode $scenePath --python $bridgePath
