@echo off
chcp 65001 >nul
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
set "IB_EXIT=%ERRORLEVEL%"
if not "%IB_EXIT%"=="0" (
  echo.
  echo Startup did not complete ^(exit code %IB_EXIT%^). See the message above.
  pause
)
exit /b %IB_EXIT%
