Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = "选择包含 PDF 的文件夹"
$dialog.ShowNewFolderButton = $false
$dialog.UseDescriptionForTitle = $true

if ($env:PDF_MANAGER_INITIAL_DIR -and (Test-Path -LiteralPath $env:PDF_MANAGER_INITIAL_DIR)) {
    $dialog.SelectedPath = $env:PDF_MANAGER_INITIAL_DIR
}

$owner = New-Object System.Windows.Forms.Form
$owner.Text = "选择文件夹"
$owner.TopMost = $true
$owner.ShowInTaskbar = $false
$owner.FormBorderStyle = 'None'
$owner.StartPosition = 'CenterScreen'
$owner.Width = 1
$owner.Height = 1
$owner.Opacity = 0
$owner.Show()
$owner.Activate()

$result = $dialog.ShowDialog($owner)
$owner.Close()

if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::Out.Write($dialog.SelectedPath)
}