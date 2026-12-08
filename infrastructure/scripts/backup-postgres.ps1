param(
  [string]$Directory = "D:\Projects\TomMember\infrastructure\backups"
)

if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
  throw "DATABASE_URL is required"
}

New-Item -ItemType Directory -Force -Path $Directory | Out-Null
$stamp = [DateTime]::UtcNow.ToString("yyyyMMddTHHmmssZ")
$target = Join-Path $Directory "tommember-$stamp.dump"
pg_dump --format=custom --file $target $env:DATABASE_URL
Write-Output $target
