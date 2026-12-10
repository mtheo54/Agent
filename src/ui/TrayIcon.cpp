#include "ui/TrayIcon.hpp"

#include <shellapi.h>
#include <windowsx.h>

#include <cwchar>

namespace companion {
namespace {

constexpr wchar_t kClass[] = L"CompanionAI.Tray";
constexpr wchar_t kOpenMessage[] = L"CompanionAI.OpenLauncher";
constexpr UINT kCallback = WM_APP + 40;
constexpr UINT kIconId = 1;

enum MenuId : UINT { kOpen = 100, kTalk, kToggle, kSettings, kDiffusion, kHelp, kQuit };

}  // namespace

bool TrayIcon::Create(HINSTANCE instance, OpenFn onOpen, ActionFn onAction, StateFn state) {
    onOpen_ = std::move(onOpen);
    onAction_ = std::move(onAction);
    state_ = std::move(state);
    if (hwnd_) return true;
    taskbarCreated_ = RegisterWindowMessageW(L"TaskbarCreated");
    openMessage_ = RegisterWindowMessageW(kOpenMessage);

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = &TrayIcon::WndProc;
    wc.hInstance = instance;
    wc.lpszClassName = kClass;
    RegisterClassExW(&wc);
    // Fenêtre jamais affichée (pas « message-only » : celles-là ne reçoivent pas TaskbarCreated, diffusé à tous).
    hwnd_ = CreateWindowExW(WS_EX_TOOLWINDOW, kClass, L"Omnis", WS_POPUP, 0, 0, 0, 0, nullptr, nullptr, instance, this);
    if (!hwnd_) return false;
    // Un programme sans droits d'admin doit autoriser ces messages s'ils viennent d'un processus plus « bas ».
    ChangeWindowMessageFilterEx(hwnd_, taskbarCreated_, MSGFLT_ALLOW, nullptr);
    ChangeWindowMessageFilterEx(hwnd_, openMessage_, MSGFLT_ALLOW, nullptr);

    icon_ = static_cast<HICON>(LoadImageW(instance, MAKEINTRESOURCEW(1), IMAGE_ICON, GetSystemMetrics(SM_CXSMICON),
                                          GetSystemMetrics(SM_CYSMICON), LR_DEFAULTCOLOR));
    ownsIcon_ = icon_ != nullptr;
    if (!icon_) icon_ = LoadIconW(nullptr, IDI_APPLICATION);  // exe compilé sans src/app.rc
    return AddIcon();
}

bool TrayIcon::AddIcon() {
    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = hwnd_;
    nid.uID = kIconId;
    nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP | NIF_SHOWTIP;
    nid.uCallbackMessage = kCallback;
    nid.hIcon = icon_;
    wcsncpy_s(nid.szTip, tip_.c_str(), _TRUNCATE);
    added_ = Shell_NotifyIconW(NIM_ADD, &nid) != FALSE;
    if (added_) {
        nid.uVersion = NOTIFYICON_VERSION_4;  // clics décodés proprement (NIN_SELECT, WM_CONTEXTMENU)
        Shell_NotifyIconW(NIM_SETVERSION, &nid);
    }
    return added_;
}

void TrayIcon::SetTooltip(const std::wstring& tip) {
    if (tip == tip_ || !hwnd_) return;
    tip_ = tip;
    if (!added_) return;
    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = hwnd_;
    nid.uID = kIconId;
    nid.uFlags = NIF_TIP | NIF_SHOWTIP;
    wcsncpy_s(nid.szTip, tip_.c_str(), _TRUNCATE);
    Shell_NotifyIconW(NIM_MODIFY, &nid);
}

void TrayIcon::Destroy() {
    if (added_) {
        NOTIFYICONDATAW nid{};
        nid.cbSize = sizeof(nid);
        nid.hWnd = hwnd_;
        nid.uID = kIconId;
        Shell_NotifyIconW(NIM_DELETE, &nid);
        added_ = false;
    }
    if (hwnd_) {
        HWND h = hwnd_;
        hwnd_ = nullptr;
        DestroyWindow(h);
    }
    if (ownsIcon_ && icon_) DestroyIcon(icon_);
    icon_ = nullptr;
    ownsIcon_ = false;
}

bool TrayIcon::SignalRunningInstance() {
    HWND other = FindWindowW(kClass, nullptr);
    if (!other) return false;
    DWORD pid = 0;
    GetWindowThreadProcessId(other, &pid);
    AllowSetForegroundWindow(pid);  // sinon Windows interdit à l'autre de passer sa fenêtre au premier plan
    return PostMessageW(other, RegisterWindowMessageW(kOpenMessage), 0, 0) != FALSE;
}

void TrayIcon::ShowMenu(POINT at) {
    const TrayMenuState st = state_ ? state_() : TrayMenuState{};
    HMENU menu = CreatePopupMenu();
    AppendMenuW(menu, MF_STRING, kOpen, L"Ouvrir Omnis");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, kTalk, st.listening ? L"Envoyer ce que j'ai dit\tCtrl+Alt+C" : L"Parler\tCtrl+Alt+C");
    AppendMenuW(menu, MF_STRING | (st.avatarVisible ? MF_CHECKED : MF_UNCHECKED), kToggle, L"Afficher le personnage\tCtrl+Alt+H");
    AppendMenuW(menu, MF_STRING, kSettings, L"Réglages\tCtrl+Alt+O");
    AppendMenuW(menu, MF_STRING | (st.diffusionFound ? 0u : MF_GRAYED), kDiffusion, L"Omnis Diffusion");
    AppendMenuW(menu, MF_STRING, kHelp, L"Aide");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, kQuit, L"Quitter Omnis\tCtrl+Alt+Q");
    SetMenuDefaultItem(menu, kOpen, FALSE);  // en gras : ce que fait le clic gauche

    SetForegroundWindow(hwnd_);  // sans ça, le menu ne se ferme pas quand on clique ailleurs
    const UINT cmd = TrackPopupMenuEx(menu, TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON |
                                                (GetSystemMetrics(SM_MENUDROPALIGNMENT) ? TPM_RIGHTALIGN : TPM_LEFTALIGN),
                                      at.x, at.y, hwnd_, nullptr);
    PostMessageW(hwnd_, WM_NULL, 0, 0);
    DestroyMenu(menu);
    switch (cmd) {
        case kOpen: if (onOpen_) onOpen_(); break;
        case kTalk: if (onAction_) onAction_(Action::Talk); break;
        case kToggle: if (onAction_) onAction_(Action::ToggleAvatar); break;
        case kSettings: if (onAction_) onAction_(Action::Settings); break;
        case kDiffusion: if (onAction_) onAction_(Action::Diffusion); break;
        case kHelp: if (onAction_) onAction_(Action::Help); break;
        case kQuit: if (onAction_) onAction_(Action::Quit); break;
        default: break;
    }
}

LRESULT CALLBACK TrayIcon::WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == WM_NCCREATE)
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(reinterpret_cast<CREATESTRUCTW*>(lp)->lpCreateParams));
    auto* self = reinterpret_cast<TrayIcon*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    if (self && self->hwnd_ == hwnd) return self->Handle(msg, wp, lp);
    return DefWindowProcW(hwnd, msg, wp, lp);
}

LRESULT TrayIcon::Handle(UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == kCallback) {
        // NOTIFYICON_VERSION_4 : LOWORD(lp) = événement, wp = position du clic (coordonnées écran).
        switch (LOWORD(lp)) {
            case NIN_SELECT:
            case NIN_KEYSELECT:
                if (onOpen_) onOpen_();
                break;
            case WM_CONTEXTMENU:
                ShowMenu(POINT{GET_X_LPARAM(wp), GET_Y_LPARAM(wp)});
                break;
            default: break;
        }
        return 0;
    }
    if (msg == taskbarCreated_ && taskbarCreated_) {  // l'Explorateur a redémarré : l'icône avait disparu
        added_ = false;
        AddIcon();
        return 0;
    }
    if (msg == openMessage_ && openMessage_) {  // raccourci relancé alors qu'Omnis tourne déjà
        if (onOpen_) onOpen_();
        return 0;
    }
    return DefWindowProcW(hwnd_, msg, wp, lp);
}

}  // namespace companion
