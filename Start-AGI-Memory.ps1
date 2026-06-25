$ErrorActionPreference = "Continue"
$LogDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$LogFile = Join-Path $LogDir ("launcher-" + (Get-Date -Format "yyyy-MM-dd") + ".log")
Add-Content -LiteralPath $LogFile -Encoding UTF8 -Value ("[{0}] Starting AGI Memory launcher." -f (Get-Date -Format o))

$Command = 'cd /d "{0}" && npm run desktop >> "{1}" 2>>&1' -f $PSScriptRoot, $LogFile
Start-Process -FilePath "cmd.exe" -ArgumentList "/d", "/s", "/c", $Command -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
