param([string]$Exe = "$PSScriptRoot\..\target\release\StudioBench.exe", [int]$Cycles=1)
$ErrorActionPreference="Stop"
for ($i=1;$i -le $Cycles;$i++) {
    $watch=[Diagnostics.Stopwatch]::StartNew()
    $app=Start-Process -FilePath $Exe -PassThru
    while(!$app.HasExited -and !$app.MainWindowHandle -and $watch.Elapsed.TotalSeconds -lt 6){
        Start-Sleep -Milliseconds 40
        $app.Refresh()
    }
    $shown=if ($app.MainWindowHandle) {$watch.ElapsedMilliseconds}
    Start-Sleep -Milliseconds 5000
    if($app.HasExited){throw "Exited before sampling: $($app.ExitCode)"}
    $tree=@(Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Where-Object {
        $_.Parent.Id -eq $app.Id -or $_.Parent.Parent.Id -eq $app.Id -or $_.Parent.Parent.Parent.Id -eq $app.Id
    })
    $app.Refresh()
    $all = @($app)+$tree
    $working=($all | Measure-Object WorkingSet64 -Sum).Sum
    $private=($all | Measure-Object PrivateMemorySize64 -Sum).Sum
    $hostWorking=$app.WorkingSet64
    if (!$app.WaitForExit(25000)) {throw "No automatic exit. Check that this is the isolated benchmark build."}
    Start-Sleep -Seconds 2
    [pscustomobject]@{Cycle=$i;VisibleMs=$shown;HostMiB=[math]::Round($hostWorking/1MB,2)
        TreeMiB=[math]::Round($working/1MB,2);PrivateMiB=[math]::Round($private/1MB,2)
        WebProcesses=$tree.Count;Remaining=@($tree | Where-Object {!$_.HasExited}).Count}
}
