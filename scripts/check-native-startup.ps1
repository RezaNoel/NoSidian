# Exercise the ordinary startup path. --test-config used to bypass the Standard-mode redirect.
param([string]$Exe = "$PSScriptRoot\..\target\release\nosidian-native.exe")
$ErrorActionPreference = "Stop"
$root = [IO.Path]::Combine([IO.Path]::GetTempPath(), "nosidian-start-" + [guid]::NewGuid())
$dir = Join-Path $root "app.nosidian.studio"
[void][IO.Directory]::CreateDirectory($dir)
'{"mode":"Standard"}' | Set-Content -LiteralPath "$dir\native-performance.json" -Encoding utf8NoBOM
$app = Start-Process $Exe -Environment @{ APPDATA=$root } -PassThru
try {
    [void]$app.WaitForInputIdle(12000)
    Start-Sleep -Seconds 2
    $app.Refresh()
    if ($app.HasExited -or !$app.MainWindowHandle) { throw "Native should own a window even with a saved Standard profile" }
    $children = @(Get-Process -Name nosidian,msedgewebview2 -ErrorAction Ignore | Where-Object { $_.Parent.Id -eq $app.Id })
    if ($children.Count) { throw "Unexpected browser or Studio host" }
    [pscustomobject]@{SavedMode='Standard'; NativeMiB=[math]::Round($app.WorkingSet64/1MB,2);
        PrivateMiB=[math]::Round($app.PrivateMemorySize64/1MB,2); BrowserChildren=$children.Count}
} finally {
    if (!$app.HasExited) {
        [void]$app.CloseMainWindow()
        if (!$app.WaitForExit(5000)){throw "Benchmark window is still open."}
    }
}
