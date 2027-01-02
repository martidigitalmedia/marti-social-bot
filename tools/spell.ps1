# Spelling check with the checker already in Windows. Free, offline.
#   powershell -STA -File tools/spell.ps1 file1 [file2 ...]      reads .txt .json .mjs .html; exit 1 if a word looks wrong
param([Parameter(ValueFromRemainingArguments=$true)][string[]]$Files)
Add-Type -AssemblyName PresentationFramework
$ok = 'Marti','Mira','Maruthi','Bengaluru','Blinkit','Zepto','Flipkart','Meesho','Myntra','Instamart','Nykaa','Neralu','Farha','WhatsApp','LinkedIn','Instagram','Facebook','Sankranti','jaggery','ragi','Hinglish','bot','bots','AI','online','martidigitalmedia','automate','automated','SEO','reel','reels','hashtag','hashtags','audit','UPI','GST','COD','emoji','Amazon','website','websites','inbox','smartphone','app','apps','DM','DMs','Canva','ChatGPT','Google'
$bad = 0
foreach ($f in $Files) {
  $t = [IO.File]::ReadAllText((Resolve-Path $f), [Text.Encoding]::UTF8)
  $t = $t -replace 'https?://\S+|\S+\.(com|jpg|png|mp4|html|mjs)\S*|#\w+|@\w+', ' ' -replace '<[^>]+>', ' ' -replace '\\n', ' ' -replace [char]0x2019, "'"
  $b = New-Object Windows.Controls.TextBox; $b.SpellCheck.IsEnabled = $true; $b.Language = [Windows.Markup.XmlLanguage]::GetLanguage('en-GB'); $b.Text = $t
  $i = 0
  while (($i = $b.GetNextSpellingErrorCharacterIndex($i, 'Forward')) -ge 0) {
    $n = $b.GetSpellingErrorLength($i); $w = $b.Text.Substring($i, $n)
    if ($ok -notcontains $w -and $w -notmatch '^\W*$|\d') { $bad++; $s = [Math]::Max(0, $i - 25); Write-Output ("{0}: '{1}'  ...{2}..." -f (Split-Path $f -Leaf), $w, ($b.Text.Substring($s, [Math]::Min(70, $b.Text.Length - $s)) -replace '\s+', ' ')) }
    $i += [Math]::Max(1, $n)
  }
}
Write-Output "$bad word(s) to look at in $($Files.Count) file(s)"; if ($bad) { exit 1 }
