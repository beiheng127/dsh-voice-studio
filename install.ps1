param(
  [string]$Profile = ""
)
$ErrorActionPreference = "Stop"
$src = (Split-Path -Parent $MyInvocation.MyCommand.Path)

if (-not $Profile) {
  $roots = @(Get-ChildItem (Join-Path $env:USERPROFILE ".dsh\profiles") -Directory -ErrorAction SilentlyContinue)
  $cand = @($roots | Where-Object {
    $pf = Join-Path $_.FullName "package.json"
    (Test-Path $pf) -and ((Get-Content $pf -Raw) -match '"dsh"\s*:')
  })
  if ($cand.Count -ne 1) {
    if ($cand.Count -eq 0) { throw "No DSH profile found under ~\.dsh\profiles. Pass -Profile <profile-dir>." }
    $names = ($cand | ForEach-Object { $_.Name }) -join ", "
    throw "More than one DSH profile found ($names). Pass -Profile <profile-dir>."
  }
  $Profile = $cand[0].FullName
}
$pkg = Join-Path $Profile "package.json"
if (-not (Test-Path $pkg)) { throw "Missing $pkg" }

$srcFwd = $src -replace '\\', '/'
Write-Host "Plugin dir : $src"
Write-Host "DSH profile: $Profile"

$node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $node) { throw "node.exe not on PATH. Start DSH once or add Node to PATH, then re-run." }

$js = @'
const fs = require('fs');
const [pkgPath, src] = process.argv.slice(1);
const raw = fs.readFileSync(pkgPath, 'utf8');
const j = JSON.parse(raw);
j.dependencies = j.dependencies || {};
const key = '@local/dsh-voice-studio';
j.dependencies[key] = 'link:' + src;
j.dsh = j.dsh || {};
j.dsh.profile = j.dsh.profile || {};
j.dsh.profile.bundles = j.dsh.profile.bundles || [];
if (!j.dsh.profile.bundles.includes(key)) j.dsh.profile.bundles.push(key);
fs.writeFileSync(pkgPath, JSON.stringify(j, null, 2) + '\n', 'utf8');
console.log('package.json updated: ' + key);
'@
$tmpJs = Join-Path $env:TEMP "vs-install-profile.js"
Set-Content -Path $tmpJs -Value $js -Encoding UTF8
& $node.Source $tmpJs $pkg $srcFwd
if ($LASTEXITCODE -ne 0) { throw "Failed to update profile package.json" }
Remove-Item $tmpJs -ErrorAction SilentlyContinue

$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
if ($pnpm) {
  Push-Location $Profile
  try { & pnpm.Source install } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) { Write-Warning "pnpm install returned $LASTEXITCODE - run 'pnpm install' in $Profile manually." }
} else {
  Write-Warning "pnpm not on PATH. Run 'pnpm install' in $Profile manually."
}

Write-Host ""
Write-Host "Done. Restart DeepSeek Harness, then click the 'Voice Studio' floating button."
