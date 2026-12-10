#pragma once
// TrayIcon : l'icône d'Omnis près de l'horloge (zone de notification).
//   - clic gauche : ouvre la fenêtre « Omnis » (le lanceur) ;
//   - clic droit : menu Ouvrir Omnis, Parler, Afficher/masquer, Réglages, Omnis Diffusion, Aide, Quitter.
// Sa fenêtre cachée reçoit aussi l'appel d'une 2e instance (raccourci relancé) : Omnis ouvre alors le lanceur
// au lieu de rester muet. Revient toute seule si l'Explorateur redémarre (message « TaskbarCreated »).

#include "ui/LauncherView.hpp"

#include <windows.h>

#include <functional>
#include <string>

namespace companion {

struct TrayMenuState {
    bool avatarVisible = true;
    bool listening = false;
    bool diffusionFound = false;
};

class TrayIcon {
public:
    using Action = LauncherView::Action;  // mêmes actions que les tuiles du lanceur
    using OpenFn = std::function<void()>;
    using ActionFn = std::function<void(Action)>;
    using StateFn = std::function<TrayMenuState()>;

    ~TrayIcon() { Destroy(); }

    bool Create(HINSTANCE instance, OpenFn onOpen, ActionFn onAction, StateFn state);
    void Destroy();
    void SetTooltip(const std::wstring& tip);  // « Omnis — en ligne », « Omnis — je m'entraîne »…

    // Appelé par une 2e instance : demande à celle qui tourne d'ouvrir son lanceur. Faux si aucune ne répond.
    static bool SignalRunningInstance();

private:
    static LRESULT CALLBACK WndProc(HWND, UINT, WPARAM, LPARAM);
    LRESULT Handle(UINT msg, WPARAM wp, LPARAM lp);
    bool AddIcon();
    void ShowMenu(POINT at);

    HWND hwnd_ = nullptr;
    HICON icon_ = nullptr;
    bool ownsIcon_ = false;
    bool added_ = false;
    std::wstring tip_ = L"Omnis";
    UINT taskbarCreated_ = 0;
    UINT openMessage_ = 0;
    OpenFn onOpen_;
    ActionFn onAction_;
    StateFn state_;
};

}  // namespace companion
