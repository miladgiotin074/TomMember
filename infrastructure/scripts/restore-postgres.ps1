param(
  [Parameter(Mandatory = $true)][string]$File,
  [switch]$Confirm
)

if (-not $Confirm) {
  throw "Pass -Confirm. This replaces the database named by DATABASE_URL."
}

if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
  throw "DATABASE_URL is required"
}

pg_restore --clean --if-exists --no-owner --dbname $env:DATABASE_URL $File
