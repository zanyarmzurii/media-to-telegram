@echo off
REM Destpêkirina Media-to-Telegram server
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
    node server.js
) else (
    "C:\Users\jiwar computer\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" server.js
)
