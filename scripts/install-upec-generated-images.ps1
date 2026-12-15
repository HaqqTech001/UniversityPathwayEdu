$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$archive = Join-Path $repoRoot 'UPEC_Generated_Images.zip'
$target = Join-Path $repoRoot 'apps/web/public/images'
if (!(Test-Path $archive)) { throw "Place UPEC_Generated_Images.zip in the repository root: $repoRoot" }
New-Item -ItemType Directory -Force -Path $target | Out-Null
$temp = Join-Path $env:TEMP ('upec-images-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try {
  Expand-Archive -LiteralPath $archive -DestinationPath $temp -Force
  $expected = @('UPEC_AUTH_REGISTER.jpg','UPEC_AUTH_RECOVERY.jpg','UPEC_PORTAL_BACKDROP.jpg','UPEC_BLOG_HERO.jpg','UPEC_BLOG_JAMB.jpg','UPEC_BLOG_OLEVEL.jpg','UPEC_BLOG_ALEVEL.jpg','UPEC_BLOG_COUNSELLING.jpg','UPEC_BLOG_INTERNATIONAL.jpg','UPEC_BLOG_STUDY_SKILLS.jpg','UPEC_AVATAR_AMINA.jpg','UPEC_AVATAR_FATIMA.jpg','UPEC_AVATAR_TUNDE.jpg','UPEC_GALLERY_STUDENT_LIFE.jpg')
  foreach ($name in $expected) {
    $source = Join-Path $temp $name
    if (!(Test-Path $source)) { throw "Archive is missing required asset: $name" }
    $destination = Join-Path $target $name
    if (Test-Path $destination) {
      $backup = "$destination.bak-$(Get-Date -Format yyyyMMddHHmmss)"
      Copy-Item -LiteralPath $destination -Destination $backup
    }
    $bytes = [System.IO.File]::ReadAllBytes($source)
    $jpegStart = -1
    for ($i = 0; $i -lt ($bytes.Length - 1); $i++) {
      if ($bytes[$i] -eq 0xFF -and $bytes[$i + 1] -eq 0xD8) { $jpegStart = $i; break }
    }
    if ($jpegStart -lt 0) { throw "Asset is not a readable JPEG: $name" }
    [System.IO.File]::WriteAllBytes($destination, $bytes[$jpegStart..($bytes.Length - 1)])
  }
  Write-Host "Installed $($expected.Count) UPEC image assets into $target" -ForegroundColor Green
} finally { Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue }
