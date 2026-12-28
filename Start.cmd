@echo off
setlocal
cd /d "%~dp0"
set NEXUS_OPEN=1
where node >nul 2>&1
if errorlevel 1 goto neednode
node -e "process.exit(parseInt(process.versions.node,10)>=24?0:1)"
if errorlevel 1 goto neednode
if exist server\server.mjs (
 if not exist node_modules\ws\package.json goto setup
 if not exist node_modules\yjs\package.json goto setup
 if not exist client\writer.bundle.js call npm.cmd run build
 if not exist client\writer.bundle.js goto setup
 node server\server.mjs
) else (
 node nexus.cjs
)
if errorlevel 1 pause
exit /b
:setup
echo This source copy needs a one-time setup.
echo Open PowerShell in this folder and run both commands.
echo   npm.cmd ci
echo   npm.cmd run build
echo Then double-click Start.cmd again.
echo The portable Nexus-local.zip already includes these libraries.
pause
exit /b 1
:neednode
echo Nexus needs Node.js 24 or newer. This build was tested on Node.js 26.4.
pause
exit /b 1
