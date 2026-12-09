Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [IO.Compression.ZipFile]::OpenRead("$env:USERPROFILE\Downloads\@Moon.zip")
$z.Entries | ? { $_.FullName -notmatch '\.(pbo|bisign)$' } | % { "{0}`t{1}" -f $_.Length, $_.FullName }
"total entries: " + $z.Entries.Count
$z.Dispose()
