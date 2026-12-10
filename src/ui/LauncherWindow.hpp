#pragma once
// LauncherWindow : la fenêtre « Omnis » (sans bordure, déplaçable par l'en-tête) qui héberge LauncherView.
// Ouverte au lancement depuis le raccourci, par un clic sur l'icône près de l'horloge, ou en relançant le
// raccourci alors qu'Omnis tourne déjà. La fermer ne quitte pas Omnis. Tourne sur le thread principal.

#include "ui/LauncherView.hpp"

#include <windows.h>
#include <d2d1_1.h>
#include <dwrite.h>
#include <wrl/client.h>

#include <filesystem>
#include <functional>

namespace companion {

class LauncherWindow {
public:
    using ActionFn = std::function<void(LauncherView::Action)>;
    using StatusFn = std::function<LauncherStatus()>;

    ~LauncherWindow() { Close(); }

    bool Open(HINSTANCE instance, const std::filesystem::path& fontsDir, ActionFn onAction, StatusFn status);
    void Close();
    [[nodiscard]] bool IsOpen() const noexcept { return hwnd_ != nullptr; }
    void Tick(float dt);        // état et animation, à appeler depuis la boucle principale
    void RefreshNow();          // après une action : l'état change tout de suite à l'écran

private:
    static LRESULT CALLBACK WndProc(HWND, UINT, WPARAM, LPARAM);
    LRESULT Handle(UINT msg, WPARAM wp, LPARAM lp);
    void Paint();
    bool CreateTarget();
    void Act(LauncherView::Action a);

    HWND hwnd_ = nullptr;
    float scale_ = 1.f;
    bool tracking_ = false;  // TrackMouseEvent armé (pour savoir quand la souris sort)
    Microsoft::WRL::ComPtr<ID2D1Factory1> factory_;
    Microsoft::WRL::ComPtr<IDWriteFactory> dwrite_;
    Microsoft::WRL::ComPtr<ID2D1HwndRenderTarget> target_;
    Microsoft::WRL::ComPtr<ID2D1DeviceContext> ctx_;
    LauncherView view_;
    bool viewReady_ = false;
    ActionFn onAction_;
    StatusFn status_;
    float statusClock_ = 0.f;
};

}  // namespace companion
