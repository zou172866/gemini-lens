@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo 请先安装 Node.js 22.16 或更高版本，再重新打开此文件。
  echo https://nodejs.org/
  pause
  popd
  exit /b 1
)
node.exe scripts\preflight.cjs
if errorlevel 1 (
  pause
  popd
  exit /b 1
)
node.exe server.mjs --open
if errorlevel 1 (
  echo 请确认已完整解压到可写目录，并保留 vendor、public 和 lib 文件夹。
  pause
  popd
  exit /b 1
)
popd
endlocal
