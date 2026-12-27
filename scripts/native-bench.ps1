param([string]$Exe = "$PSScriptRoot\..\target\release\nosidian-native.exe", [int[]]$Counts = @(0,100,700,5000))
$ErrorActionPreference = 'Stop'
$benchRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("nosidian-bench-" + [guid]::NewGuid())
foreach ($n in $Counts) {
    $case = Join-Path $benchRoot "$n"
    $vault = Join-Path $case 'vault'
    $data = Join-Path $vault '.nosidian'
    [void][IO.Directory]::CreateDirectory($data)
    @{activeVault=$vault} | ConvertTo-Json | Set-Content "$case\config.json" -Encoding utf8NoBOM
    if ($n -gt 0) {
        @{openTabs=@('0.md');activeTab='0.md'} | ConvertTo-Json | Set-Content "$data\workspace.json" -Encoding utf8NoBOM
    }
    for ($i=0; $i -lt $n; $i++) {
        [IO.File]::WriteAllText("$vault\$i.md", "# سلام $i" + [Environment]::NewLine + ('[[test]] متن فارسی ' * 60))
    }
    $proc = Start-Process -FilePath $Exe -ArgumentList "--test-config ""$case""" -PassThru
    try {
        $watch=[Diagnostics.Stopwatch]::StartNew()
        while (!(Test-Path "$case\ready.json") -and !$proc.HasExited -and $watch.Elapsed.TotalSeconds -lt 25) {
            Start-Sleep -Milliseconds 50
        }
        $sample = Get-Content "$case\ready.json" -Raw | ConvertFrom-Json
        if ($sample.notes -ne $n -or $sample.webProcesses -ne 0) {throw "Bad startup: $sample"}
        Start-Sleep -Milliseconds 1500
        $proc.Refresh()
        [pscustomobject]@{Notes=$n;ReadyMs=$sample.startupMs;WorkingMiB=[math]::Round($proc.WorkingSet64/1MB,2);
            PrivateMiB=[math]::Round($proc.PrivateMemorySize64/1MB,2);WebView2=$sample.webProcesses}
    } finally {
        if (!$proc.HasExited) {
            [void]$proc.CloseMainWindow()
            if (!$proc.WaitForExit(5000)) {throw "Benchmark still open: $case"}
        }
    }
}
