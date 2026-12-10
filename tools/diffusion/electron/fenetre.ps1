# Aide Windows du tournage d'OMNIS (lancée par electron/tournage.cjs, jamais seule).
#  - agrandit et met au premier plan LA fenêtre filmée (son identifiant vient de la capture d'Electron) ;
#  - suit la souris et ses clics, en coordonnées relatives à cette fenêtre (0..1), pour les zooms du montage ;
#  - envoie un raccourci clavier, SEULEMENT si cette fenêtre a le focus (sinon rien n'est tapé nulle part).
# Commandes sur l'entrée standard, une par ligne : « cible <hwnd> », « suivre », « arreter », « touches <SendKeys> », « fin ».
# Réponses sur la sortie standard : une ligne JSON par message.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[W]::SetProcessDPIAware() | Out-Null
function Dire($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
$h = [IntPtr]::Zero; $suivre = $false; $r = New-Object W+R; $n = 0
$lecture = [Console]::In.ReadLineAsync()
while ($true) {
  if ($lecture.IsCompleted) {
    $ligne = $lecture.Result
    if ($null -eq $ligne) { break }
    $cmd, $arg = $ligne.Trim() -split ' ', 2
    try {
      switch ($cmd) {
        'cible' {
          $h = [IntPtr][Int64]$arg
          if (-not [W]::IsWindow($h)) { $h = [IntPtr]::Zero; Dire @{ err = 'fenetre' } }
          else { [W]::ShowWindow($h, 3) | Out-Null; [W]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 300
                 [W]::GetWindowRect($h, [ref]$r) | Out-Null; Dire @{ ok = 'cible'; rect = @($r.L, $r.T, $r.Ri, $r.B) } }
        }
        'suivre' { $suivre = ($h -ne [IntPtr]::Zero); Dire @{ ok = 'suivre' } }
        'arreter' { $suivre = $false; Dire @{ ok = 'arreter' } }
        'touches' {
          if ($h -eq [IntPtr]::Zero) { Dire @{ err = 'fenetre' } }
          else {
            if ([W]::GetForegroundWindow() -ne $h) { [W]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 200 }
            if ([W]::GetForegroundWindow() -ne $h) { Dire @{ err = 'focus' } }
            else { [System.Windows.Forms.SendKeys]::SendWait($arg); Dire @{ ok = 'touches' } }
          }
        }
        'fin' { exit 0 }
        default { Dire @{ err = 'commande' } }
      }
    } catch { Dire @{ err = $_.Exception.Message } }
    $lecture = [Console]::In.ReadLineAsync()
  }
  if ($suivre) {
    if (($n++ % 30) -eq 0) { [W]::GetWindowRect($h, [ref]$r) | Out-Null }
    $p = New-Object W+P; [W]::GetCursorPos([ref]$p) | Out-Null
    $lw = [Math]::Max(1, $r.Ri - $r.L); $lh = [Math]::Max(1, $r.B - $r.T)
    $b = [int](([W]::GetAsyncKeyState(1) -band 0x8000) -ne 0)
    $fg = [int]([W]::GetForegroundWindow() -eq $h)
    [Console]::Out.WriteLine('{"s":[' + [Math]::Round(($p.X - $r.L) / $lw, 4).ToString([Globalization.CultureInfo]::InvariantCulture) + ',' + [Math]::Round(($p.Y - $r.T) / $lh, 4).ToString([Globalization.CultureInfo]::InvariantCulture) + ',' + $b + ',' + $fg + ',' + $lw + ',' + $lh + ']}')
    [Console]::Out.Flush()
  }
  Start-Sleep -Milliseconds 33
}
