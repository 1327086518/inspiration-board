[CmdletBinding()]
param(
  [int]$CdpPort = 9237,
  [int]$TimeoutSeconds = 60,
  [switch]$Restart,
  [string]$AppId = '',
  [string]$Executable = '',
  [switch]$PrintAppId,
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'
$PackagesRoot = 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages'

function Get-PackageFamilyName {
  param([string]$FullName)
  $parts = @($FullName -split '_')
  if ($parts.Count -lt 5) { return '' }
  $name = $parts[0]
  $publisher = $parts[$parts.Count - 1]
  if ([string]::IsNullOrWhiteSpace($name) -or [string]::IsNullOrWhiteSpace($publisher)) { return '' }
  return $name + '_' + $publisher
}

function Get-PackageScore {
  param([string]$PackageName, [string]$DisplayName)
  $package = $PackageName.ToLowerInvariant()
  $display = ([string]$DisplayName).ToLowerInvariant()
  if ($package -like 'openai.chatgpt*') { return 120 }
  if ($package -like 'openai.codex*') { return 110 }
  if ($display -eq 'chatgpt') { return 100 }
  if ($display -match 'chatgpt') { return 90 }
  if ($display -match 'codex') { return 80 }
  if ($package -match 'chatgpt') { return 70 }
  if ($package -match 'codex') { return 60 }
  return 0
}

function Find-PackagedApp {
  param([string]$Root = $PackagesRoot)
  if (-not (Test-Path -LiteralPath $Root)) { return $null }
  $best = $null
  foreach ($package in @(Get-ChildItem -LiteralPath $Root -ErrorAction SilentlyContinue)) {
    $fullName = $package.PSChildName
    $displayName = [string]$package.GetValue('DisplayName')
    if ($fullName -notmatch 'OpenAI|ChatGPT|Codex' -and $displayName -notmatch 'ChatGPT|Codex') { continue }
    $family = Get-PackageFamilyName $fullName
    if ([string]::IsNullOrWhiteSpace($family)) { continue }
    $baseScore = Get-PackageScore $fullName $displayName
    if ($baseScore -le 0) { continue }
    $appIds = @($package.GetSubKeyNames() | Where-Object { $_ -and $_ -notmatch '!' })
    if ($appIds.Count -eq 0) { continue }
    $candidates = @()
    if ($appIds -contains 'App') { $candidates = @('App') } else { $candidates = $appIds }
    foreach ($appName in $candidates) {
      $score = $baseScore
      if ($appName -eq 'App') { $score += 1000 }
      $candidate = [pscustomobject]@{
        Aumid = $family + '!' + $appName
        DisplayName = $displayName
        Package = $fullName
        Score = $score
      }
      if ($null -eq $best -or $candidate.Score -gt $best.Score) { $best = $candidate }
    }
  }
  return $best
}

function Find-ClassicApp {
  $candidates = @()
  if ($env:LOCALAPPDATA) {
    $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\ChatGPT\ChatGPT.exe')
    $candidates += (Join-Path $env:LOCALAPPDATA 'ChatGPT\ChatGPT.exe')
    $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Codex\Codex.exe')
    $candidates += (Join-Path $env:LOCALAPPDATA 'Codex\Codex.exe')
  }
  if ($env:ProgramFiles) {
    $candidates += (Join-Path $env:ProgramFiles 'ChatGPT\ChatGPT.exe')
  }
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  return $null
}

function Test-CdpEndpoint {
  param([int]$Port)
  $response = $null
  try {
    $request = [System.Net.WebRequest]::Create('http://127.0.0.1:' + $Port + '/json/version')
    $request.Method = 'GET'
    $request.Timeout = 1000
    $request.ReadWriteTimeout = 1000
    $request.Proxy = $null
    $response = $request.GetResponse()
    $reader = New-Object System.IO.StreamReader($response.GetResponseStream())
    try { $body = $reader.ReadToEnd() } finally { $reader.Close() }
    $json = $body | ConvertFrom-Json
    return [bool]($json.Browser -or $json.webSocketDebuggerUrl)
  } catch {
    return $false
  } finally {
    if ($response) { $response.Close() }
  }
}

function Stop-ChatGptProcesses {
  $stopped = $false
  foreach ($processName in @('ChatGPT', 'Codex')) {
    foreach ($proc in @(Get-Process -Name $processName -ErrorAction SilentlyContinue)) {
      try {
        Stop-Process -Id $proc.Id -Force -ErrorAction Stop
        $stopped = $true
        Write-Host ('已结束旧进程：' + $proc.ProcessName + '（PID ' + $proc.Id + '）')
      } catch {
        Write-Warning ('无法结束进程 ' + $proc.ProcessName + '（PID ' + $proc.Id + '）：' + $_.Exception.Message)
      }
    }
  }
  if ($stopped) { Start-Sleep -Milliseconds 1200 }
}

function Initialize-DesktopActivator {
  if (-not ('DesktopAppActivator' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

[ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IApplicationActivationManager {
  [PreserveSig]
  int ActivateApplication(
    [MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
    [MarshalAs(UnmanagedType.LPWStr)] string arguments,
    int options,
    out uint processId);
}

[ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]
public class ApplicationActivationManager {
}

public static class DesktopAppActivator {
  public static uint Activate(string aumid, string arguments) {
    IApplicationActivationManager manager = (IApplicationActivationManager)new ApplicationActivationManager();
    uint processId;
    int hr = manager.ActivateApplication(aumid, arguments, 0, out processId);
    Marshal.ThrowExceptionForHR(hr);
    return processId;
  }
}
'@
  }
}

function Start-ChatGptDesktop {
  param([int]$Port, [string]$ExplicitAppId, [string]$ExplicitExe)
  $arguments = '--remote-debugging-port=' + $Port + ' --remote-allow-origins=http://127.0.0.1:' + $Port
  if ($ExplicitExe) {
    if (-not (Test-Path -LiteralPath $ExplicitExe)) { throw ('找不到指定的可执行文件：' + $ExplicitExe) }
    Start-Process -FilePath $ExplicitExe -ArgumentList $arguments | Out-Null
    Write-Host ('已通过可执行文件启动：' + $ExplicitExe)
    return
  }
  $app = $null
  if ($ExplicitAppId) {
    $app = [pscustomobject]@{ Aumid = $ExplicitAppId; DisplayName = '(手动指定)'; Package = ''; Score = 9999 }
  } else {
    $app = Find-PackagedApp
  }
  if ($null -ne $app) {
    Initialize-DesktopActivator
    $activatedPid = [DesktopAppActivator]::Activate($app.Aumid, $arguments)
    Write-Host ('已通过 AUMID 启动：' + $app.Aumid + '（PID ' + $activatedPid + '）')
    return
  }
  $classic = Find-ClassicApp
  if ($classic) {
    Start-Process -FilePath $classic -ArgumentList $arguments | Out-Null
    Write-Host ('已启动经典桌面安装：' + $classic)
    return
  }
  throw '未找到已安装的 ChatGPT / Codex 桌面版。请确认已从 Microsoft Store 安装，或使用 -AppId / -Executable 手动指定。'
}

if ($SelfTest) {
  $failures = @()
  $family = Get-PackageFamilyName 'OpenAI.Codex_26.1111.2228.0_x64__2p2nqsd0c76g0'
  if ($family -ne 'OpenAI.Codex_2p2nqsd0c76g0') { $failures += ('family=' + $family) }
  if ((Get-PackageFamilyName 'ChatGPT_1.0.0.0_x64__2p2nqsdc0c76g0') -ne 'ChatGPT_2p2nqsdc0c76g0') { $failures += 'package family derivation' }
  if ((Get-PackageScore 'OpenAI.ChatGPT-Desktop_1.0_x64__abc' '') -ne 120) { $failures += 'ChatGPT package score' }
  if ((Get-PackageScore 'OpenAI.Codex_1.0_x64__abc' '') -ne 110) { $failures += 'Codex package score' }
  if ((Get-PackageScore 'Some.Other_1.0_x64__abc' 'ChatGPT') -ne 100) { $failures += 'ChatGPT display score' }
  if ((Get-PackageScore 'Some.Other_1.0_x64__abc' 'Notepad') -ne 0) { $failures += 'unrelated package score' }
  try {
    Initialize-DesktopActivator
    if (-not ('DesktopAppActivator' -as [type])) { $failures += 'COM activator type missing' }
  } catch {
    $failures += ('COM activator compile failed: ' + $_.Exception.Message)
  }
  if ($failures.Count -gt 0) {
    Write-Error ('SelfTest failed: ' + ($failures -join '; '))
    exit 1
  }
  Write-Output 'SelfTest passed'
  exit 0
}

if ($PrintAppId) {
  if ($AppId) { Write-Output $AppId; exit 0 }
  $found = Find-PackagedApp
  if ($null -eq $found) {
    Write-Error '未找到已注册的 ChatGPT / Codex 打包应用。'
    exit 2
  }
  Write-Output $found.Aumid
  exit 0
}

if ($CdpPort -lt 1 -or $CdpPort -gt 65535) { throw 'CdpPort 必须在 1–65535 之间。' }
if ($TimeoutSeconds -le 0) { throw 'TimeoutSeconds 必须大于 0。' }

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw '需要 Node.js 22 或更高版本，并确保 node 在 PATH 中。' }
$nodeVersion = [string](& $node.Source -p 'process.versions.node')
$nodeMajor = 0
if ($nodeVersion -match '^(\d+)') { $nodeMajor = [int]$Matches[1] }
if ($nodeMajor -lt 22) { throw ('需要 Node.js 22 或更高版本，当前为 ' + $nodeVersion + '。') }

Write-Host '灵感快线 · ChatGPT 桌面版启动器'
Write-Host ('调试端口：127.0.0.1:' + $CdpPort + '（只监听本机回环地址）')

if (Test-CdpEndpoint $CdpPort) {
  Write-Host '检测到已由启动器启动的调试实例，跳过重启并重新注入。'
} else {
  $running = @(Get-Process -Name ChatGPT, Codex -ErrorAction SilentlyContinue)
  if ($running.Count -gt 0 -and -not $Restart) {
    Write-Host 'ChatGPT 桌面版当前正在运行，但未开启本工具的调试端口。'
    Write-Host '请先保存未发送的内容并完全退出桌面版后重试；或运行：'
    Write-Host ('  powershell -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -Restart')
    Write-Host '注意：-Restart 会强制关闭现有的 ChatGPT / Codex 桌面进程。'
    exit 3
  }
  if ($running.Count -gt 0) {
    Write-Host '正在按 -Restart 要求重启 ChatGPT / Codex 桌面进程…'
    Stop-ChatGptProcesses
  }
  Start-ChatGptDesktop -Port $CdpPort -ExplicitAppId $AppId -ExplicitExe $Executable
}

& $node.Source (Join-Path $PSScriptRoot 'inject.mjs') --port $CdpPort --timeout $TimeoutSeconds
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host '完成。ChatGPT 桌面版保持运行；下次可直接重新运行本脚本以重新注入。'
