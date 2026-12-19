Get-Process | Where-Object { $_.ProcessName -like '*sonora*' -or $_.ProcessName -like '*electron*' -or $_.ProcessName -like '*app-builder*' } | Select-Object ProcessName, Id
