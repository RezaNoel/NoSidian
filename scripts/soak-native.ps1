# PowerShell 7. Send editor messages only to the new isolated test window.
param([string]$Exe = "$PSScriptRoot\..\target\release\nosidian-native.exe",
      [ValidateRange(1, 86400)][int]$Seconds = 28800,
      [ValidateRange(1, 600)][int]$Interval = 30)
$ErrorActionPreference='Stop'
if (!('SoakUi' -as [type])) {
    Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class SoakUi {
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr parent, int id);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr window, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr window, uint msg, IntPtr w, string text);
}
'@
}
$run=Join-Path $PSScriptRoot ("..\target\soak-" + [guid]::NewGuid())
$root=[IO.Path]::GetFullPath($run)
$vault=Join-Path $root 'notes'
$data=Join-Path $vault '.nosidian'
[void][IO.Directory]::CreateDirectory($data)
@{activeVault=$vault} | ConvertTo-Json | Set-Content "$root\config.json" -Encoding utf8NoBOM
@{openTabs=@('test.md');activeTab='test.md'} | ConvertTo-Json | Set-Content "$data\workspace.json" -Encoding utf8NoBOM
$file="$vault\test.md"
$body="# سلام" + [Environment]::NewLine + ('[[link]] text 🪴 ' * 512)
[IO.File]::WriteAllText($file,$body)
$app=Start-Process -FilePath $Exe -ArgumentList "--test-config ""$root""" -PassThru -WindowStyle Minimized
"Results in $root"
try {
    $watch=[Diagnostics.Stopwatch]::StartNew()
    while (!(Test-Path "$root\ready.json") -and !$app.HasExited -and $watch.Elapsed.TotalSeconds -lt 20) {Start-Sleep -Milliseconds 100}
    $app.Refresh()
    $h=$app.MainWindowHandle
    $ed=[SoakUi]::GetDlgItem($h,3)
    if ($ed -eq 0) {throw 'Editor unavailable'}
    $i=0
    do {
        if ($app.HasExited) {throw 'Test host exited'}
        $i++
        $next=$body+" $i"
        [void][SoakUi]::SendMessageW($ed,12,0,$next)
        [void][SoakUi]::SendMessageW($ed,185,1,[IntPtr]::Zero)
        [void][SoakUi]::SendMessageW($h,273,4,[IntPtr]::Zero)
        $deadline=$watch.Elapsed.TotalSeconds+4
        do {
            Start-Sleep -Milliseconds 60
            $current=[IO.File]::ReadAllText($file)
        } while($current -cne $next -and $watch.Elapsed.TotalSeconds -lt $deadline)
        if ($current -cne $next) {throw "Save mismatch $i"}
        $app.Refresh()
        [pscustomobject]@{Iteration=$i;Elapsed=$watch.Elapsed.TotalSeconds;Working=$app.WorkingSet64;
            Private=$app.PrivateMemorySize64;CPU=$app.TotalProcessorTime.TotalSeconds;Handles=$app.HandleCount} |
            Export-Csv "$root\samples.csv" -Append
        Start-Sleep -Seconds $Interval
    } while($watch.Elapsed.TotalSeconds -lt $Seconds)
    "Verified $i writes" | Out-File "$root\complete.txt"
} finally {
    if (!$app.HasExited) { [void]$app.CloseMainWindow() }
}
