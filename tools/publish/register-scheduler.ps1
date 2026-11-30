# CreamStack campaign: Windows Task Scheduler setup for the publisher (OWNER tool).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish\register-scheduler.ps1 -Mode Check       (default: shows the plan, changes nothing)
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish\register-scheduler.ps1 -Mode Register    (creates or replaces the ONE task)
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish\register-scheduler.ps1 -Mode Verify      (checks the registered task; exit 1 on any mismatch)
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish\register-scheduler.ps1 -Mode Unregister  (removes it)
#
# Times come from the campaign config (slots, end_date), never from this file. The task only starts
# tools\publish\run-slot-scheduled.cmd, which runs `publisher.mjs run-slot` once; every publishing rule (owner approval,
# QA, commercial voice, ledger duplicate protection, one Reel per slot, daily cap, kill switch, one attempt per Reel)
# is enforced there. No catch-up: a missed start is not run later, and a late start outside the slot window publishes
# nothing. No secrets are read or printed here; Node loads .env itself when the task runs.
param([ValidateSet("Check", "Register", "Verify", "Unregister")][string]$Mode = "Check",
      [string]$Campaign = "config\campaign-2026-11-27.json")
$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$TaskPath = "\CreamStack\"
$TaskName = "CreamStack Publish Reel Slot"
$Wrapper = Join-Path $Root "tools\publish\run-slot-scheduled.cmd"
$Node = "C:\Program Files\nodejs\node.exe"
$Conhost = Join-Path $env:WINDIR "System32\conhost.exe"
$LimitMinutes = 30

$cfg = Get-Content -Raw -LiteralPath (Join-Path $Root $Campaign) | ConvertFrom-Json
$problems = @()
if ($cfg.timezone -ne "Asia/Kolkata" -or $cfg.utc_offset_minutes -ne 330) { $problems += "campaign timezone is not Asia/Kolkata (+05:30)" }
if ((Get-TimeZone).Id -ne "India Standard Time") { $problems += "Windows time zone is $((Get-TimeZone).Id), not India Standard Time; triggers use local time" }
foreach ($f in @($Wrapper, $Node, $Conhost)) { if (-not (Test-Path -LiteralPath $f)) { $problems += "missing $f" } }
if (-not (Test-Path -LiteralPath (Join-Path $Root ".env"))) { $problems += "missing .env (the token file); the task could not authenticate" }
$slots = @($cfg.slots)
if ($slots.Count -lt 1 -or $slots.Count -gt $cfg.max_per_day) { $problems += "slot count $($slots.Count) vs max_per_day $($cfg.max_per_day)" }
$end = "$($cfg.end_date)T23:59:59"
$start = (Get-Date).ToString("yyyy-MM-dd")
if ($start -lt $cfg.start_date) { $start = $cfg.start_date }
# conhost --headless: no console window, so nobody can close it mid-upload (27 Nov: Ctrl+C interrupted an upload).
$Arg = "--headless cmd.exe /c `"$Wrapper`""

function Show-Plan {
  "Task:        $TaskPath$TaskName"
  "Runs as:     $env:USERDOMAIN\$env:USERNAME (only while logged on; no password stored)"
  "Triggers:    daily at $($slots -join ', ') IST (campaign slots; window +/- $($cfg.slot_window_minutes) min), $start to $end"
  "Action:      $Conhost $Arg"
  "Start in:    $Root"
  "Runs:        $Node --env-file=.env tools\publish\publisher.mjs run-slot  (log: content\campaign-2026-11-27\scheduler.log)"
  "Settings:    limit $LimitMinutes min; overlapping runs ignored; no catch-up after a missed start; no task restarts; runs on battery; wakes the PC"
}

$existing = Get-ScheduledTask -TaskPath $TaskPath -ErrorAction SilentlyContinue

switch ($Mode) {
  "Check" {
    Show-Plan
    "Existing:    " + $(if ($existing) { ($existing | ForEach-Object { "$($_.TaskPath)$($_.TaskName) [$($_.State)]" }) -join "; " } else { "none" })
    if ($problems) { "BLOCKED:"; $problems | ForEach-Object { "  - $_" }; exit 1 } else { "CHECK OK (nothing changed)" }
  }
  "Register" {
    if ($problems) { "BLOCKED, not registered:"; $problems | ForEach-Object { "  - $_" }; exit 1 }
    $others = @($existing | Where-Object { $_.TaskName -ne $TaskName })
    if ($others.Count) { "BLOCKED: other tasks under $TaskPath would also publish: $(($others | ForEach-Object TaskName) -join ', ')"; exit 1 }
    $action = New-ScheduledTaskAction -Execute $Conhost -Argument $Arg -WorkingDirectory $Root
    $triggers = foreach ($s in $slots) { $t = New-ScheduledTaskTrigger -Daily -At ([datetime]"$start $s"); $t.EndBoundary = $end; $t }
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -WakeToRun -DontStopOnIdleEnd `
      -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes $LimitMinutes) -RestartCount 0
    $settings.StartWhenAvailable = $false
    $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
    # -Force replaces a task of the same name: there is only ever one.
    Register-ScheduledTask -TaskPath $TaskPath -TaskName $TaskName -Action $action -Trigger $triggers -Settings $settings -Principal $principal `
      -Description "CreamStack campaign publisher: runs publisher.mjs run-slot once per slot (one Reel per slot, owner approval required, kill switch: content\campaign-2026-11-27\KILL)." -Force | Out-Null
    "REGISTERED $TaskPath$TaskName"
    Show-Plan
  }
  "Verify" {
    if (-not $existing -or -not ($existing | Where-Object TaskName -eq $TaskName)) { "NOT REGISTERED: $TaskPath$TaskName"; exit 1 }
    $t = Get-ScheduledTask -TaskPath $TaskPath -TaskName $TaskName
    $info = Get-ScheduledTaskInfo -TaskPath $TaskPath -TaskName $TaskName
    $bad = @()
    $times = @($t.Triggers | ForEach-Object { ([datetime]$_.StartBoundary).ToString("HH:mm") })
    if (($times -join ",") -ne ($slots -join ",")) { $bad += "trigger times $($times -join ',') differ from campaign slots $($slots -join ',')" }
    foreach ($tr in $t.Triggers) {
      if (-not $tr.Enabled) { $bad += "a trigger is disabled" }
      if ($tr.DaysInterval -ne 1) { $bad += "trigger is not daily" }
      if (-not $tr.EndBoundary -or -not $tr.EndBoundary.StartsWith($cfg.end_date)) { $bad += "trigger end $($tr.EndBoundary) is not $($cfg.end_date)" }
      if ($tr.Repetition.Interval) { $bad += "a trigger repeats ($($tr.Repetition.Interval))" }
    }
    $a = @($t.Actions)
    if ($a.Count -ne 1 -or $a[0].Execute -ne $Conhost -or $a[0].Arguments -ne $Arg -or $a[0].WorkingDirectory -ne $Root) { $bad += "action differs from the plan" }
    $s = $t.Settings
    if ($s.ExecutionTimeLimit -ne "PT$($LimitMinutes)M") { $bad += "execution limit $($s.ExecutionTimeLimit)" }
    if ($s.MultipleInstances -ne "IgnoreNew") { $bad += "overlap policy $($s.MultipleInstances)" }
    if ($s.StartWhenAvailable) { $bad += "catch-up (StartWhenAvailable) is on" }
    if ($s.RestartCount) { $bad += "task restarts are on ($($s.RestartCount))" }
    if ($s.DisallowStartIfOnBatteries) { $bad += "will not start on battery" }
    if ($t.Principal.RunLevel -ne "Limited") { $bad += "runs elevated" }
    # Command lines only (comments excluded): exactly one Node call, and it is publisher.mjs run-slot.
    $cmds = @(Get-Content -LiteralPath $Wrapper | Where-Object { $_ -notmatch '^\s*(rem\b|::|@echo)' -and $_ -match 'node' })
    if ($cmds.Count -ne 1 -or $cmds[0] -notmatch 'tools\\publish\\publisher\.mjs run-slot\b' -or $cmds[0] -match 'reset|verify|insights|meta-auth') { $bad += "wrapper does not run exactly publisher.mjs run-slot" }
    "Task:          $TaskPath$TaskName"
    "State:         $($t.State)"
    "Triggers:      " + (($t.Triggers | ForEach-Object { "daily $(([datetime]$_.StartBoundary).ToString('HH:mm')) from $($_.StartBoundary) until $($_.EndBoundary), enabled=$($_.Enabled)" }) -join "`n               ")
    "Action:        $($a[0].Execute) $($a[0].Arguments)"
    "Start in:      $($a[0].WorkingDirectory)"
    "Runs as:       $($t.Principal.UserId) ($($t.Principal.LogonType), $($t.Principal.RunLevel))"
    "Settings:      limit $($s.ExecutionTimeLimit), overlap $($s.MultipleInstances), catch-up $($s.StartWhenAvailable), restarts $($s.RestartCount), on battery $(-not $s.DisallowStartIfOnBatteries), wake $($s.WakeToRun)"
    "Next run:      $($info.NextRunTime)"
    "Last run:      $($info.LastRunTime) (result $($info.LastTaskResult))"
    if ($t.State -eq "Disabled") { $bad += "task is disabled" }
    if ($bad) { "VERIFY FAILED:"; $bad | ForEach-Object { "  - $_" }; exit 1 } else { "VERIFY OK" }
  }
  "Unregister" {
    if ($existing | Where-Object TaskName -eq $TaskName) { Unregister-ScheduledTask -TaskPath $TaskPath -TaskName $TaskName -Confirm:$false; "UNREGISTERED $TaskPath$TaskName" } else { "nothing to remove" }
  }
}
