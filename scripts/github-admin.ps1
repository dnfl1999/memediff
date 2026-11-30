param([ValidateSet('inspect','status')][string]$Action = 'inspect')
$ErrorActionPreference = 'Stop'
$env:GIT_TERMINAL_PROMPT='0'
$env:GCM_INTERACTIVE='never'
$credentialLines = "protocol=https`nhost=github.com`n`n" | git credential fill
if ($LASTEXITCODE -ne 0) { throw 'Existing Git credential unavailable. Login requires user action.' }
$credentialPassword = ($credentialLines | Where-Object { $_ -like 'password=*' }) -replace '^password=',''
if (!$credentialPassword) { throw 'No credential returned.' }
$headers = @{Authorization="Bearer $credentialPassword"; Accept='application/vnd.github+json'}

function Read-MemeDiffGitHub([string]$Path, [switch]$AllowMissing) {
  try {
    $response = Invoke-WebRequest -Uri ('https://api.github.com' + $Path) -Headers $headers -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 15
  } catch {
    $failed = $_.Exception.Response
    if (!$failed) { throw 'GitHub request unavailable. Stopped without retrying.' }
    $status = [int]$failed.StatusCode
    if ($AllowMissing -and $status -eq 404 -and !$failed.Headers['Retry-After'] -and $failed.Headers['X-RateLimit-Remaining'] -ne '0') {
      return $null
    }
    throw "GitHub HTTP $status. Retry-After=$($failed.Headers['Retry-After']); X-RateLimit-Reset=$($failed.Headers['X-RateLimit-Reset']). Stopped without retrying."
  }
  if ($response.Headers['X-RateLimit-Remaining'] -eq '0') {
    throw "GitHub API quota exhausted. X-RateLimit-Reset=$($response.Headers['X-RateLimit-Reset'])."
  }
  return ($response.Content | ConvertFrom-Json)
}

try {
  $account = Read-MemeDiffGitHub '/user'
  if ($account.login -cne 'dnfl1999' -or $account.suspended_at) { throw 'Account identity or restriction requires review.' }
  Write-Output ('Verified account: ' + $account.login)
  if ($account.two_factor_authentication -is [bool]) {
    Write-Output ('Two-factor authentication: ' + $account.two_factor_authentication)
  } else {
    Write-Output 'Two-factor authentication: unavailable to the existing credential'
  }
  $base = '/repos/dnfl1999/memediff'
  if ($Action -eq 'status') {
    $runs = Read-MemeDiffGitHub "$base/actions/runs?per_page=5"
    $runs.workflow_runs | Select-Object id,status,conclusion,html_url,head_sha | ConvertTo-Json
    $pages = Read-MemeDiffGitHub "$base/pages" -AllowMissing
    if ($pages) { $pages | Select-Object html_url,status,build_type | ConvertTo-Json } else { Write-Output 'Pages configuration unavailable (404).' }
  } else {
    $repo = Read-MemeDiffGitHub $base -AllowMissing
    if ($repo) { $repo | Select-Object full_name,private,default_branch,html_url,permissions | ConvertTo-Json } else { Write-Output 'MemeDiff repository unavailable (404).' }
  }
} finally {
  $credentialPassword = $null
  $credentialLines = $null
  $headers = $null
}
