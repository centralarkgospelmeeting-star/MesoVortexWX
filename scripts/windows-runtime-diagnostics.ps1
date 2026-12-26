#!/usr/bin/env pwsh
#===============================================================================
# MesoVortexWX Windows Runtime Diagnostic Script
#
# Purpose: Diagnose MesoVortexWX Windows installation and runtime behavior.
#          Designed to run on a clean Windows machine without Python, Node.js,
#          or development tools.
#
# Usage:   Right-click this file and select "Run with PowerShell"
#          OR: powershell.exe -ExecutionPolicy Bypass -File windows-runtime-diagnostics.ps1
#
# Output:  Writes MesoVortexWX-Diagnostics-<timestamp>.txt in the current directory
#
# Data Collected: System info, app version, process status, port status,
#                 SHARPpy health response, file existence checks, error messages.
#
# Data NOT Collected: Passwords, API keys, authentication tokens, user files,
#                     unrelated system information.
#===============================================================================

# Suppress verbose progress output for cleaner logging
$ProgressPreference = 'SilentlyContinue'

#-------------------------------------------------------------------------------
# Helper functions
#-------------------------------------------------------------------------------
function Write-SectionHeader {
    param([string]$Title)
    Write-Host ""
    Write-Host ("=" * 70)
    Write-Host $Title
    Write-Host ("=" * 70)
}

function Write-Result {
    param([string]$Check, [string]$Status, [string]$Detail = "")
    $statusColor = switch ($Status) {
        "PASS" { "Green" }
        "FAIL" { "Red" }
        "BLOCKED" { "Yellow" }
        "INFO"   { "Cyan" }
        default { "White" }
    }
    Write-Host ("{0,-45} : {1}" -f $Check, $Status) -ForegroundColor $statusColor
    if ($Detail) {
        Write-Host ("{0,-47}   {1}" -f "", $Detail) -ForegroundColor "Gray"
    }
}

function Test-FileExists {
    param([string]$Path)
    return Test-Path $path
}

function Test-ProcessRunning {
    param([string]$ProcessName)
    return (Get-Process -Name $processName -ErrorAction SilentlyContinue) -ne $null
}

function Test-PortListening {
    param([int]$Port)
    try {
        $socket = New-Object System.Net.Sockets.TcpClient
        $result = $socket.ConnectAsync("127.0.0.1", $port, 1000)
        $result.Wait(1000)
        if ($result.IsCompleted) {
            $socket.Close()
            return $true
        }
        $socket.Close()
        return $false
    } catch {
        return $false
    }
}

function Test-HttpEndpoint {
    param([string]$Url, [int]$TimeoutMs = 5000)
    try {
        $response = Invoke-RestMethod -Uri $url -TimeoutMilliseconds $timeoutMs -ErrorAction Stop
        return @{ ok = $true; statusCode = $response.status; body = $response }
    } catch {
        return @{ ok = $false; error = $_.Exception.Message }
    }
}

#-------------------------------------------------------------------------------
# Results collection
#-------------------------------------------------------------------------------
$results = @()
$passCount = 0
$failCount = 0
$blockCount = 0
$infoCount = 0

function Add-Result {
    param([string]$Check, [string]$Status, [string]$Detail = "")
    $results += [PSCustomObject]@{
        Check = $check
        Status = $status
        Detail = $detail
        Time = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    }
    switch ($status) {
        "PASS" { $script:passCount++ }
        "FAIL" { $script:failCount++ }
        "BLOCKED" { $script:blockCount++ }
        default { $script:infoCount++ }
    }
}

#-------------------------------------------------------------------------------
# Section 1: Environment Information
#-------------------------------------------------------------------------------
Write-SectionHeader "MESOVORTEXWX WINDOWS RUNTIME DIAGNOSTICS"
Write-Host "Date: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Write-Host "Computer: $env:COMPUTERNAME"
Write-Host "User: $env:USERNAME"

Add-Result "Windows Version" "INFO" "$(Get-WmiObject -Class Win32_OperatingSystem | Select-Object -ExpandProperty Caption) $(Get-WmiObject -Class Win32_OperatingSystem | Select-Object -ExpandVersion)"
Add-Result "Architecture" "INFO" "$([System.Environment]::Is64BitProcess ? '64-bit' : '32-bit') process on $([System.Environment]::Is64BitOperatingSystem ? '64-bit' : '32-bit') OS"
Add-Result "PowerShell Version" "INFO" "$($PSVersionTable.PSVersion)"

Write-Host ""

#-------------------------------------------------------------------------------
# Section 2: Application Installation
#-------------------------------------------------------------------------------
Write-SectionHeader "APPLICATION INSTALLATION"

$installPath = "C:\Program Files\MesoVortexWX"
$exePath = "$installPath\MesoVortexWX.exe"
$pythonExe = "$installPath\sharppy_service\venv\Scripts\python.exe"
$appPy = "$installPath\sharppy_service\app.py"

Test-InstallPath {
    param($path)
    return Test-Path $path
}

if (Test-Path $installPath) {
    Add-Result "Installation Directory" "PASS" "$installPath"
} else {
    Add-Result "Installation Directory" "FAIL" "Not found at $installPath"
}

if (Test-Path $exePath) {
    Add-Result "Application Executable" "PASS" "$exePath"
} else {
    Add-Result "Application Executable" "FAIL" "Not found at $exePath"
}

if (Test-Path $pythonExe) {
    Add-Result "Bundled Python Executable" "PASS" "$pythonExe"
} else {
    Add-Result "Bundled Python Executable" "FAIL" "Not found at $pythonExe"
}

if (Test-Path $appPy) {
    Add-Result "SHARPpy Service Script" "PASS" "$appPy"
} else {
    Add-Result "SHARPpy Service Script" "FAIL" "Not found at $appPy"
}

# Check package.json version
$packageJson = "$installPath\package.json"
if (Test-Path $packageJson) {
    try {
        $pkg = Get-Content $packageJson | ConvertFrom-Json
        Add-Result "Application Version" "INFO" "$($pkg.version)"
    } catch {
        Add-Result "Application Version" "FAIL" "Unable to parse package.json"
    }
} else {
    Add-Result "Application Version" "FAIL" "package.json not found"
}

#-------------------------------------------------------------------------------
# Section 3: Process Status
#-------------------------------------------------------------------------------
Write-SectionHeader "PROCESS STATUS"

# Check for Electron (MesoVortexWX) process
$mesoProcess = Get-Process -Name "MesoVortexWX" -ErrorAction SilentlyContinue
if ($mesoProcess) {
    Add-Result "MesoVortexWX Process" "PASS" "PID: $($mesoProcess.Id), Started: $($mesoProcess.StartTime)"
} else {
    Add-Result "MesoVortexWX Process" "FAIL" "Not running"
}

# Check for Python service process
$pythonProcess = Get-Process -Name "python" -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq "python" -or $_.ProcessName -eq "python3" }
if ($pythonProcess) {
    Add-Result "Python Service Process" "PASS" "PID: $($pythonProcess.Id), Started: $($pythonProcess.StartTime)"
} else {
    Add-Result "Python Service Process" "FAIL" "Not running"
}

# Check for Node.js process
$nodeProcess = Get-Process -Name "node" -ErrorAction SilentlyContinue
if ($nodeProcess) {
    Add-Result "Node.js Process" "PASS" "PID: $($nodeProcess.Id), Started: $($nodeProcess.StartTime)"
} else {
    Add-Result "Node.js Process" "INFO" "Not running (expected if app not running)"
}

#-------------------------------------------------------------------------------
# Section 4: Service Health
#-------------------------------------------------------------------------------
Write-SectionHeader "SERVICE HEALTH"

# Check SHARPpy health endpoint
$sharppyHealth = Test-HttpEndpoint -Url "http://localhost:8000/api/health"
if ($sharppyHealth.ok) {
    Add-Result "SHARPpy Health Endpoint" "PASS" "HTTP 200 OK at http://localhost:8000/api/health"
} else {
    Add-Result "SHARPpy Health Endpoint" "FAIL" "$($sharppyHealth.error)"
}

# Check Next.js server
$nextHealth = Test-HttpEndpoint -Url "http://localhost:3217/"
if ($nextHealth.ok) {
    Add-Result "Next.js Server" "PASS" "HTTP 200 OK at http://localhost:3217/"
} else {
    Add-Result "Next.js Server" "FAIL" "$($nextHealth.error)"
}

#-------------------------------------------------------------------------------
# Section 5: Listening Ports
#-------------------------------------------------------------------------------
Write-SectionHeader "NETWORK PORTS"

$portsToCheck = @(8000, 3217, 3000)
foreach ($port in $portsToCheck) {
    if (Test-PortListening -Port $port) {
        Add-Result "Port $port Listening" "PASS" "Port is open on localhost"
    } else {
        Add-Result "Port $port Listening" "FAIL" "Port is not listening"
    }
}

#-------------------------------------------------------------------------------
# Section 6: File Integrity
#-------------------------------------------------------------------------------
Write-SectionHeader "PACKAGED FILES"

$requiredFiles = @(
    "sharppy_service/app.py",
    "sharppy_service/hrrr_decoder.py",
    "sharppy_service/requirements.txt",
    "desktop/main.cjs",
    "desktop/preload.cjs"
)

foreach ($relPath in $requiredFiles) {
    $fullPath = Join-Path $installPath $relPath
    if (Test-Path $fullPath) {
        Add-Result "Packaged File: $relPath" "PASS" "Exists"
    } else {
        Add-Result "Packaged File: $relPath" "FAIL" "Not found"
    }
}

#-------------------------------------------------------------------------------
# Section 7: Summary
#-------------------------------------------------------------------------------
Write-SectionHeader "DIAGNOSTIC SUMMARY"

Write-Host ("PASS: {0}" -f $passCount) -ForegroundColor "Green"
Write-Host ("FAIL: {0}" -f $failCount) -ForegroundColor "Red"
Write-Host ("BLOCKED: {0}" -f $blockCount) -ForegroundColor "Yellow"
Write-Host ("INFO: {0}" -f $infoCount) -ForegroundColor "Cyan"
Write-Host ("TOTAL: {0}" -f ($passCount + $failCount + $blockCount + $infoCount)) -ForegroundColor "White"

Write-Host ""
if ($failCount -eq 0 -and $blockCount -eq 0) {
    Write-Host "RESULT: ALL CHECKS PASSED" -ForegroundColor "Green"
} elseif ($failCount -gt 0) {
    Write-Host "RESULT: FAILURES DETECTED - Review failed items above" -ForegroundColor "Red"
} elseif ($blockCount -gt 0) {
    Write-Host "RESULT: SOME CHECKS BLOCKED - Review blocked items above" -ForegroundColor "Yellow"
} else {
    Write-Host "RESULT: NO CHECKS PERFORMED" -ForegroundColor "Yellow"
}

#-------------------------------------------------------------------------------
# Write diagnostic report file
#-------------------------------------------------------------------------------
$reportFileName = "MesoVortexWX-Diagnostics-{0:yyyyMMdd-HHmmss}.txt" -f (Get-Date)
$reportContent = @"
MesoVortexWX Windows Runtime Diagnostic Report
================================================
Date: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
Computer: $env:COMPUTERNAME
User: $env:USERNAME
Windows Version: $(Get-WmiObject -Class Win32_OperatingSystem | Select-Object -ExpandProperty Caption) $(Get-WmiObject -Class Win32_OperatingSystem | Select-Object -ExpandVersion)

$(
    $results | ForEach-Object {
        "{0,-45} : {1}" -f $_.Check, $_.Status
        if ($_.Detail) { "           $($_.Detail)" }
    }
)

SUMMARY:
  PASS: $passCount
  FAIL: $failCount
  BLOCKED: $blockCount
  INFO: $infoCount
  TOTAL: $($passCount + $failCount + $blockCount + $infoCount)
"@

try {
    Set-Content -Path $reportFileName -Value $reportContent -Encoding UTF8
    Write-Host ""
    Write-Host "Diagnostic report saved to: $reportFileName" -ForegroundColor "Green"
} catch {
    Write-Host "WARNING: Could not write diagnostic report: $($_.Exception.Message)" -ForegroundColor "Yellow"
}

# Exit with appropriate code
if ($failCount -gt 0) {
    exit 1
} elseif ($blockCount -gt 0) {
    exit 2
} else {
    exit 0
}