// Essai de bout en bout du lanceur, sans le reste d'Omnis : vraie fenêtre LauncherWindow + vraie TrayIcon.
//   - clics souris envoyés sur chaque tuile -> l'action attendue arrive ;
//   - Échap ferme la fenêtre, et l'appel d'une « 2e instance » (SignalRunningInstance) la rouvre ;
//   - l'icône est bien ajoutée près de l'horloge (Shell_NotifyIcon).
//   launchertest.exe <dossier des polices>     code de sortie 0 = tout est bon
#include "ui/LauncherWindow.hpp"
#include "ui/TrayIcon.hpp"

#include <cstdio>
#include <string>
#include <string_view>
#include <vector>

using namespace companion;
using A = LauncherView::Action;

namespace {
void Pump(int ms) {
    const DWORD end = GetTickCount() + static_cast<DWORD>(ms);
    MSG msg;
    while (GetTickCount() < end) {
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        Sleep(10);
    }
}
}  // namespace

int wmain(int argc, wchar_t** argv) {
    if (argc < 2) return 2;
    if (std::wstring_view(argv[1]) == L"--signal") return TrayIcon::SignalRunningInstance() ? 0 : 1;  // la « 2e instance »
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    HINSTANCE inst = GetModuleHandleW(nullptr);
    std::vector<A> got;
    int opens = 0;
    LauncherWindow win;
    TrayIcon tray;
    const auto status = [] {
        LauncherStatus s;
        s.brainReady = s.stt = s.tts = true;
        s.diffusionFound = true;
        s.videos = L"2 proposées · 0 publiée";
        s.feuN = 2;
        s.feuTitre = L"Mon ventilateur me déteste";
        s.feuQuestion = L"Envoyer les prompts acceptés chez Google ?";
        s.feuSans = s.feuConversation = true;
        return s;
    };
    const auto action = [&](A a) { got.push_back(a); };
    const auto open = [&] {
        ++opens;
        win.Open(inst, argv[1], action, status);
    };
    const bool trayOk = tray.Create(inst, open, action, [] { return TrayMenuState{}; });
    std::printf("icone pres de l'horloge : %s\n", trayOk ? "ajoutee" : "REFUSEE (pas de zone de notification ?)");

    open();
    if (!win.IsOpen()) {
        std::printf("ECHEC : la fenetre ne s'ouvre pas\n");
        return 1;
    }
    Pump(300);
    HWND hwnd = FindWindowW(L"CompanionAI.Launcher", nullptr);
    RECT rc{};
    GetClientRect(hwnd, &rc);
    const float scale = static_cast<float>(rc.right) / LauncherView::kWidth;
    std::printf("fenetre : %ld x %ld (echelle %.2f)\n", rc.right, rc.bottom, scale);

    // Centre de chaque tuile (coordonnées logiques de LauncherView), puis « lancer avec Windows ».
    struct Click { float x, y; A want; const char* name; };
    const float col0 = 32 + 261.f / 2, col1 = 32 + 261 + 14 + 261.f / 2;
    const Click clicks[] = {
        {col0, 562 + 33, A::Talk, "PARLER"},          {col1, 562 + 33, A::ToggleAvatar, "MASQUER"},
        {col0, 642 + 33, A::Settings, "REGLAGES"},    {col1, 642 + 33, A::Diffusion, "OMNIS DIFFUSION"},
        {col0, 722 + 33, A::Help, "AIDE"},            {col1, 722 + 33, A::Quit, "QUITTER"},
        {100, 814, A::Autostart, "LANCER AVEC WINDOWS"}, {300, 300, A::None, "encadre ETAT (rien)"},
        // TON FEU VERT : oui, sans visuels, non (un 1er clic demande « sûr ? »), puis non confirmé, conversation
        {94, 523, A::FeuOui, "FEU : OUI"},            {214, 523, A::FeuSans, "FEU : SANS VISUELS"},
        {349, 523, A::None, "FEU : NON (1er clic)"},  {349, 523, A::FeuNon, "FEU : NON (confirme)"},
        {478, 523, A::Conversation, "FEU : CONVERSATION"}, {300, 470, A::None, "titre du feu (rien)"},
    };
    int fails = 0;
    for (const auto& c : clicks) {
        got.clear();
        const LPARAM lp = MAKELPARAM(static_cast<int>(c.x * scale), static_cast<int>(c.y * scale));
        SendMessageW(hwnd, WM_MOUSEMOVE, 0, lp);
        SendMessageW(hwnd, WM_LBUTTONDOWN, MK_LBUTTON, lp);
        SendMessageW(hwnd, WM_LBUTTONUP, 0, lp);
        const bool ok = c.want == A::None ? got.empty() : (got.size() == 1 && got[0] == c.want);
        std::printf("clic %-22s : %s\n", c.name, ok ? "ok" : "ECHEC");
        fails += !ok;
    }
    // L'en-tête sert à déplacer la fenêtre ; la croix ferme.
    POINT head{static_cast<LONG>(300 * scale), static_cast<LONG>(30 * scale)};
    ClientToScreen(hwnd, &head);
    const LRESULT hit = SendMessageW(hwnd, WM_NCHITTEST, 0, MAKELPARAM(head.x, head.y));
    std::printf("en-tete deplacable       : %s\n", hit == HTCAPTION ? "ok" : "ECHEC");
    fails += hit != HTCAPTION;

    SendMessageW(hwnd, WM_KEYDOWN, VK_ESCAPE, 0);
    std::printf("Echap ferme la fenetre   : %s\n", !win.IsOpen() ? "ok" : "ECHEC");
    fails += win.IsOpen();

    const int before = opens;
    // Une vraie 2e instance (autre processus), comme quand on relance le raccourci du bureau.
    wchar_t self[MAX_PATH];
    GetModuleFileNameW(nullptr, self, MAX_PATH);
    std::wstring cmd = L"\"" + std::wstring(self) + L"\" --signal";
    STARTUPINFOW si{sizeof(si)};
    PROCESS_INFORMATION pi{};
    bool sent = false;
    if (CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) {
        WaitForSingleObject(pi.hProcess, 20000);
        DWORD code = 1;
        GetExitCodeProcess(pi.hProcess, &code);
        sent = code == 0;
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
    }
    Pump(500);
    const bool reopened = sent && opens == before + 1 && win.IsOpen();
    std::printf("2e instance -> lanceur   : %s\n", reopened ? "ok" : "ECHEC");
    fails += !reopened;

    win.Tick(0.6f);  // rafraîchissement d'état sans plantage
    win.Close();
    tray.Destroy();
    std::printf("%s\n", fails ? "DES ECHECS" : "TOUT EST BON");
    return fails ? 1 : 0;
}
