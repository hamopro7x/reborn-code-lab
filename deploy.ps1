# deploy.ps1 - deploy latest updates to Fly.io
# Run from the project folder:  .\deploy.ps1

param(
    [switch]$DeployLatest
)

$ErrorActionPreference = "Stop"
$Fly = Join-Path $HOME ".fly\bin\flyctl.exe"
if (-not (Test-Path $Fly)) { $Fly = "flyctl" }
Set-Location $PSScriptRoot

function Assert-LastCommandSucceeded([string]$Step) {
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed with exit code $LASTEXITCODE. Production was NOT updated."
    }
}

# PowerShell يحمّل السكربت كاملًا قبل تنفيذه. لذلك مرحلة السحب لا تنشر بنفس
# النسخة المحمّلة في الذاكرة، بل تبدأ نسخة جديدة صراحةً من الملف المحدّث.
# نستخدم switch خاصًا بالاستدعاء بدل متغير بيئة يبقى عالقًا في جلسة PowerShell.
if (-not $DeployLatest) {
    Write-Host "Pulling latest changes from Git..." -ForegroundColor Cyan
    git pull origin main
    Assert-LastCommandSucceeded "git pull"
    & $PSCommandPath -DeployLatest
    exit $LASTEXITCODE
}

# لا تنشر الموقع إن كانت خطوة بناء/رفع برنامج الموظف لم تكتمل. عند النجاح
# يكتب release.mjs نفس الرقم في package.json وagent-release.ts؛ أي اختلاف
# يعني أن ملف التثبيت الجديد لم يُرفع، وبالتالي سيظل الموظفون على النسخة القديمة.
$agentPackage = Get-Content agent/package.json -Raw | ConvertFrom-Json
$releaseSource = Get-Content src/lib/agent-release.ts -Raw
$releaseVersionMatch = [regex]::Match($releaseSource, 'version:\s*"([0-9]+\.[0-9]+\.[0-9]+)"')
if (-not $releaseVersionMatch.Success) {
    throw "Could not read the uploaded employee-app version. Deployment stopped."
}
$expectedAgentVersion = $releaseVersionMatch.Groups[1].Value
if ($agentPackage.version -ne $expectedAgentVersion) {
    Write-Warning "Employee-app package is $($agentPackage.version), published release stays $expectedAgentVersion. Deploying the website only."
}

# امنع نشر أي نسخة أعادت مساري المنتجات القديمين بالخطأ، بدون الاعتماد على rg.
$legacyProductCode = Get-ChildItem src/routes,src/components -Recurse -File -Include *.ts,*.tsx |
    Select-String -Pattern 'from\(["'']products["'']\)\.(insert|update|delete)','products/\$\{Date\.now\(\)\}.*\.name'
if ($legacyProductCode) {
    $legacyProductCode | ForEach-Object { Write-Host $_ -ForegroundColor Red }
    throw "Legacy client-side product write/upload path detected. Deployment stopped."
}

# احتفظ برقم النسخة الحية قبل النشر. بعد النشر يجب أن يعرض الموقع رقمًا
# مختلفًا، وإلا فمعنى ذلك أن Fly لم يستبدل النسخة التي تخدم الدومين.
$previousBuild = $null
try {
    $beforeDeploy = Invoke-RestMethod -Uri "https://mag-pro1.com/api/public/build-version?before=$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())" -Headers @{ "Cache-Control" = "no-cache, no-store, max-age=0" }
    $previousBuild = $beforeDeploy.build
} catch {
    Write-Warning "Could not read the current production build number; deployment will continue."
}

# اقرأ مفتاح الخدمة من ملف .env إن وُجد. لو الملف غير موجود على هذا الجهاز،
# نكتفي بتثبيت روابط/مفاتيح القاعدة العامة ونترك مفتاح الخدمة المحفوظ في Fly كما هو.
$serviceRoleKey = $null
if (Test-Path .env) {
    $envContent = Get-Content .env -Raw
    $serviceRoleMatch = [regex]::Match($envContent, 'SUPABASE_SERVICE_ROLE_KEY="?([^"\r\n]+)"?')
    if ($serviceRoleMatch.Success) {
        $serviceRoleKey = $serviceRoleMatch.Groups[1].Value
    }
}

# بعض أجهزة ويندوز (Smart App Control / Application Control) تمنع تشغيل flyctl.exe.
# في هذه الحالة ننشر عبر GitHub Actions بدل تشغيل Fly من الجهاز.
# امنع flyctl من تحديث نفسه أثناء النشر: النسخة الجديدة قد يحجبها ويندوز في منتصف العملية.
$env:FLY_NO_UPDATE_CHECK = "1"
function Test-FlyUsable {
    try {
        & $Fly version *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}
$flyUsable = Test-FlyUsable

$maxAttempts = 24
if ($flyUsable) {
  try {
    Write-Host "Setting the new database connection on Fly..." -ForegroundColor Cyan
    $secretArgs = @(
        'SUPABASE_URL=https://kcdsdaytrnzoiharmyxo.supabase.co',
        'SUPABASE_PROJECT_ID=kcdsdaytrnzoiharmyxo',
        'SUPABASE_PUBLISHABLE_KEY=sb_publishable_RTmbXinMhCr9B3oNa6dqqg_iVsKBKG6',
        'SUPABASE_ANON_KEY=sb_publishable_RTmbXinMhCr9B3oNa6dqqg_iVsKBKG6'
    )
    if ($serviceRoleKey) {
        $secretArgs += "SUPABASE_SERVICE_ROLE_KEY=$serviceRoleKey"
    } else {
        Write-Warning "No local .env service key found; keeping the SUPABASE_SERVICE_ROLE_KEY already stored on Fly."
        $existingSecrets = & $Fly secrets list -a m-hamo
        if (-not ($existingSecrets -match 'SUPABASE_SERVICE_ROLE_KEY')) {
            throw "SUPABASE_SERVICE_ROLE_KEY is missing both locally and on Fly. Deployment stopped."
        }
    }
    & $Fly secrets set -a m-hamo @secretArgs
    Assert-LastCommandSucceeded "fly secrets set"

    Write-Host "Deploying to Fly.io..." -ForegroundColor Green
    & $Fly deploy -a m-hamo --config fly.toml --no-cache --strategy immediate `
      --build-arg VITE_SUPABASE_URL=https://kcdsdaytrnzoiharmyxo.supabase.co `
      --build-arg VITE_SUPABASE_PROJECT_ID=kcdsdaytrnzoiharmyxo `
      --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_RTmbXinMhCr9B3oNa6dqqg_iVsKBKG6
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "The default Fly builder failed. Retrying without Depot..."
        & $Fly deploy -a m-hamo --config fly.toml --no-cache --strategy immediate --depot=false `
          --build-arg VITE_SUPABASE_URL=https://kcdsdaytrnzoiharmyxo.supabase.co `
          --build-arg VITE_SUPABASE_PROJECT_ID=kcdsdaytrnzoiharmyxo `
          --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_RTmbXinMhCr9B3oNa6dqqg_iVsKBKG6
    }
    Assert-LastCommandSucceeded "fly deploy (including the non-Depot retry)"

    # لا تعتمد على رسالة Fly وحدها: انتظر حتى تستقر النسخة الجديدة وتصبح سليمة.
    Write-Host "Waiting for the new Fly release to become healthy..." -ForegroundColor Cyan
    & $Fly status -a m-hamo
    Assert-LastCommandSucceeded "fly status"
  } catch {
    # flyctl قد يحدّث نفسه أثناء النشر ثم يحجب ويندوز النسخة الجديدة. لو لم يعد
    # يعمل، أكمل النشر عبر GitHub بدل التوقف؛ أي عطل آخر يوقف النشر كما كان.
    if (Test-FlyUsable) { throw }
    $flyUsable = $false
  }
}
if (-not $flyUsable) {
    Write-Warning "Windows blocked flyctl on this computer. Deploying through GitHub instead..."
    if (-not (git config user.email)) { git config user.email "hamopro7x@users.noreply.github.com" }
    if (-not (git config user.name)) { git config user.name "hamopro7x" }
    git add src/lib/agent-release.ts agent/package.json
    git diff --cached --quiet
    if ($LASTEXITCODE -ne 0) {
        git commit -m "Release employee app $expectedAgentVersion"
        Assert-LastCommandSucceeded "git commit"
    }
    git push origin HEAD:main
    Assert-LastCommandSucceeded "git push"
    $deployTag = "deploy-" + (Get-Date -Format "yyyyMMdd-HHmmss")
    git tag $deployTag
    Assert-LastCommandSucceeded "git tag"
    git push origin $deployTag
    Assert-LastCommandSucceeded "git push tag"
    Write-Host "GitHub is now building and deploying ($deployTag). This usually takes 5-10 minutes..." -ForegroundColor Cyan
    Write-Host "Progress: https://github.com/hamopro7x/reborn-code-lab/actions" -ForegroundColor Cyan
    $maxAttempts = 180
}

Write-Host "Verifying the production bundle..." -ForegroundColor Cyan
$verified = $false
for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
    $cacheBust = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $headers = @{ "Cache-Control" = "no-cache, no-store, max-age=0"; "Pragma" = "no-cache" }
    # في وضع GitHub: لو عملية النشر فشلت هناك، أوقف فورًا بدل الانتظار 15 دقيقة.
    if ((-not $flyUsable) -and ($attempt % 6 -eq 0)) {
        $runFailed = $false
        try {
            $runs = Invoke-RestMethod -TimeoutSec 20 -Uri "https://api.github.com/repos/hamopro7x/reborn-code-lab/actions/runs?per_page=10"
            $run = $runs.workflow_runs | Where-Object { $_.head_branch -eq $deployTag } | Select-Object -First 1
            if ($run -and $run.status -eq "completed" -and $run.conclusion -ne "success") { $runFailed = $true }
        } catch { }
        if ($runFailed) {
            throw "GitHub deploy failed ($deployTag). Most likely the FLY_API_TOKEN secret is missing or wrong: https://github.com/hamopro7x/reborn-code-lab/settings/secrets/actions  Details: $($run.html_url)"
        }
    }
    try {
        $html = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 -Uri "https://mag-pro1.com/admin?panel=products&deploy=$cacheBust" -Headers $headers).Content
        $assetMatches = [regex]::Matches($html, '(?:src|href)="([^"]+\.js[^"]*)"')
        $legacyLiveCode = $false
        foreach ($match in $assetMatches) {
            $assetPath = $match.Groups[1].Value
            $assetUrl = if ($assetPath.StartsWith("/")) { "https://mag-pro1.com$assetPath" } else { $assetPath }
            $separator = if ($assetUrl.Contains("?")) { "&" } else { "?" }
            $asset = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 -Uri "$assetUrl${separator}deploy=$cacheBust" -Headers $headers).Content
            # افحص النصوص الفعلية التي ظهرت في الحزمة القديمة بعد التصغير، بما فيها backticks.
            if (
                $asset.Contains('products/${Date.now()}-${e.name}') -or
                $asset -match 'products/\$\{Date\.now\(\)\}[^`"'']*\.name' -or
                $asset -match '\.from\([`"'']products[`"'']\)\.(insert|update|delete)'
            ) {
                $legacyLiveCode = $true
            }
        }

        $buildResponse = Invoke-RestMethod -TimeoutSec 20 -Uri "https://mag-pro1.com/api/public/build-version?deploy=$cacheBust" -Headers $headers
        $liveBuild = $buildResponse.build
        $agentResponse = Invoke-RestMethod -TimeoutSec 20 -Uri "https://mag-pro1.com/api/public/agent-version?deploy=$cacheBust" -Headers $headers
        $liveAgentVersion = $agentResponse.version

        # قسم المنتجات حُذف، لذلك لا نبحث عن علامته القديمة. نجاح النشر يعني أن
        # رقم النسخة تغيّر فعلًا وأن الملفات الحية لا تحتوي مسار المنتجات القديم.
        $newBuildIsLive = $liveBuild -and (($null -eq $previousBuild) -or ($liveBuild -ne $previousBuild))
        if (-not $legacyLiveCode -and $newBuildIsLive) {
            $verified = $true
            break
        }
    } catch {
        # أثناء strategy=immediate قد يرفض النطاق الاتصال لثوانٍ بينما تُستبدل
        # الأجهزة. لا تجعل هذا الانقطاع المؤقت ينهي النشر قبل اكتماله.
        Write-Warning "Production is temporarily unavailable while Fly switches machines (attempt $attempt/$maxAttempts)."
    }
    if ($attempt -lt $maxAttempts) {
        Write-Warning "Production has not switched to the new build yet (attempt $attempt/$maxAttempts). Retrying in 5 seconds..."
        Start-Sleep -Seconds 5
    }
}
if (-not $verified) {
    throw "Fly finished, but mag-pro1.com did not switch to the new build. Production was NOT verified."
}

Write-Host "Deploy finished and mag-pro1.com is serving the new build." -ForegroundColor Green
