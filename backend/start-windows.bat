@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing backend dependencies...
  call npm install
  if errorlevel 1 pause & exit /b 1
)
if not exist .env copy .env.example .env
call npm start
