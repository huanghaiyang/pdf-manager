@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 墨读 · 本地 PDF 书房

where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js，请先安装 Node.js 18 或更高版本。
  pause
  exit /b 1
)

if not exist node_modules (
  echo 首次运行，正在安装依赖...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo 依赖安装失败，请检查网络后重试。
    pause
    exit /b 1
  )
)

if not exist dist (
  echo 正在构建前端...
  call npm run build
  if errorlevel 1 (
    echo 构建失败。
    pause
    exit /b 1
  )
)

start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:5180"
echo 墨读已启动：http://127.0.0.1:5180
echo 关闭此窗口即可停止服务。
node server/index.mjs
pause