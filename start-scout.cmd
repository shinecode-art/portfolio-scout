@echo off
rem Starts Portfolio Scout at http://localhost:3005 (production build).
cd /d "%~dp0"
set NODE_ENV=production
if not exist ".next\BUILD_ID" (
  echo Building the app first...
  node node_modules\next\dist\bin\next build --webpack
)
start "" http://localhost:3005
node node_modules\next\dist\bin\next start -p 3005
