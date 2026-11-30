@echo off
rem CreamStack campaign: run ONE publishing slot (Windows Task Scheduler entry point).
rem All safety rules live in tools/publish/publisher.mjs: owner approval + QA (check-package), commercial voice,
rem duplicate protection (ledger + idempotency key), one Reel per slot, daily cap, kill switch, one attempt per Reel.
rem Outside a slot window it publishes nothing. The token is read from .env by Node and is never printed or logged.
rem Output is appended to the scheduler log (ignored by git via *.log). Exit code: 0 ok, 2 slot failed, 3 halted.
setlocal
cd /d "%~dp0..\..\" || exit /b 1
set "LOG=content\campaign-2026-11-27\scheduler.log"
if not exist "content\campaign-2026-11-27" mkdir "content\campaign-2026-11-27"
echo ==== %DATE% %TIME% run-slot >> "%LOG%"
"C:\Program Files\nodejs\node.exe" --env-file=.env tools\publish\publisher.mjs run-slot >> "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
echo ==== exit %RC% >> "%LOG%"
exit /b %RC%
