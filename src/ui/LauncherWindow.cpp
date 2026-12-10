#include "ui/LauncherWindow.hpp"

#include <algorithm>

#include <windowsx.h>

namespace companion {
namespace {
constexpr wchar_t kClass[] = L"CompanionAI.Launcher";
}

bool LauncherWindow::Open(HINSTANCE instance, const std::filesystem::path& fontsDir, ActionFn onAction, StatusFn status) {
    onAction_ = std::move(onAction);
    status_ = std::move(status);
    if (hwnd_) {  // déjà ouverte : au premier plan (et sortie de la barre des tâches si elle était réduite)
        if (IsIconic(hwnd_)) ShowWindow(hwnd_, SW_RESTORE);
        ShowWindow(hwnd_, SW_SHOWNORMAL);
        SetForegroundWindow(hwnd_);
        RefreshNow();
        return true;
    }
    if (!factory_ && FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, __uuidof(ID2D1Factory1), nullptr,
                                              reinterpret_cast<void**>(factory_.GetAddressOf()))))
        return false;
    if (!dwrite_ && FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory),
                                               reinterpret_cast<IUnknown**>(dwrite_.GetAddressOf()))))
        return false;
    if (!viewReady_) {  // polices et ciel chargés une fois pour toutes
        view_.Init(factory_.Get(), dwrite_.Get(), fontsDir);
        viewReady_ = true;
    }
    if (status_) view_.SetStatus(status_());

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = &LauncherWindow::WndProc;
    wc.hInstance = instance;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = static_cast<HBRUSH>(GetStockObject(BLACK_BRUSH));
    wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1));  // icône de l'exe (src/app.rc)
    wc.hIconSm = static_cast<HICON>(LoadImageW(instance, MAKEINTRESOURCEW(1), IMAGE_ICON, GetSystemMetrics(SM_CXSMICON),
                                               GetSystemMetrics(SM_CYSMICON), LR_DEFAULTCOLOR));
    wc.lpszClassName = kClass;
    RegisterClassExW(&wc);  // déjà enregistrée à la 2e ouverture : sans effet

    scale_ = static_cast<float>(GetDpiForSystem()) / 96.f;
    RECT work{};
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
    scale_ = std::min({scale_, static_cast<float>(work.bottom - work.top) * 0.96f / LauncherView::kHeight,
                       static_cast<float>(work.right - work.left) * 0.96f / LauncherView::kWidth});
    const int w = static_cast<int>(LauncherView::kWidth * scale_), h = static_cast<int>(LauncherView::kHeight * scale_);
    hwnd_ = CreateWindowExW(WS_EX_APPWINDOW, kClass, L"Omnis", WS_POPUP | WS_MINIMIZEBOX | WS_SYSMENU,
                            (work.left + work.right - w) / 2, (work.top + work.bottom - h) / 2, w, h, nullptr, nullptr, instance, this);
    if (!hwnd_ || !CreateTarget()) {
        Close();
        return false;
    }
    ShowWindow(hwnd_, SW_SHOWNORMAL);
    SetForegroundWindow(hwnd_);
    return true;
}

bool LauncherWindow::CreateTarget() {
    RECT rc;
    GetClientRect(hwnd_, &rc);
    target_.Reset();
    ctx_.Reset();
    const auto props = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_DEFAULT,
                                                    D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_IGNORE));
    if (FAILED(factory_->CreateHwndRenderTarget(
            props, D2D1::HwndRenderTargetProperties(hwnd_, D2D1::SizeU(static_cast<UINT32>(rc.right), static_cast<UINT32>(rc.bottom))),
            &target_)))
        return false;
    target_->SetDpi(96.f, 96.f);  // l'échelle est gérée par scale_
    return SUCCEEDED(target_.As(&ctx_));
}

void LauncherWindow::Close() {
    if (hwnd_) {
        HWND h = hwnd_;
        hwnd_ = nullptr;
        DestroyWindow(h);
    }
    ctx_.Reset();
    target_.Reset();
    tracking_ = false;
}

void LauncherWindow::RefreshNow() {
    if (!hwnd_) return;
    statusClock_ = 0.f;
    if (status_) view_.SetStatus(status_());
    Paint();
}

void LauncherWindow::Tick(float dt) {
    if (!hwnd_ || IsIconic(hwnd_)) return;
    statusClock_ += dt;
    if (status_ && statusClock_ > 0.5f) {  // état rafraîchi deux fois par seconde
        statusClock_ = 0.f;
        view_.SetStatus(status_());
    }
    if (view_.Tick(dt)) Paint();
}

void LauncherWindow::Paint() {
    if (!ctx_) return;
    target_->BeginDraw();
    view_.Render(ctx_.Get(), scale_);
    if (target_->EndDraw() == static_cast<HRESULT>(D2DERR_RECREATE_TARGET)) CreateTarget();
}

void LauncherWindow::Act(LauncherView::Action a) {
    if (a == LauncherView::Action::None) return;
    if (a == LauncherView::Action::Close) {
        Close();
        return;
    }
    if (onAction_) onAction_(a);  // peut fermer la fenêtre (Quitter) : hwnd_ revérifié ensuite
    RefreshNow();
}

LRESULT CALLBACK LauncherWindow::WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == WM_NCCREATE)
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(reinterpret_cast<CREATESTRUCTW*>(lp)->lpCreateParams));
    auto* self = reinterpret_cast<LauncherWindow*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    if (self && self->hwnd_ == hwnd) return self->Handle(msg, wp, lp);
    return DefWindowProcW(hwnd, msg, wp, lp);
}

LRESULT LauncherWindow::Handle(UINT msg, WPARAM wp, LPARAM lp) {
    const auto lx = [&](LPARAM l) { return static_cast<float>(GET_X_LPARAM(l)) / scale_; };
    const auto ly = [&](LPARAM l) { return static_cast<float>(GET_Y_LPARAM(l)) / scale_; };
    switch (msg) {
        case WM_NCHITTEST: {
            POINT p{GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
            ScreenToClient(hwnd_, &p);
            return view_.InCaption(static_cast<float>(p.x) / scale_, static_cast<float>(p.y) / scale_) ? HTCAPTION : HTCLIENT;
        }
        case WM_LBUTTONDOWN:
            Act(view_.MouseDown(lx(lp), ly(lp)));
            if (hwnd_) Paint();
            return 0;
        case WM_MOUSEMOVE:
            if (!tracking_) {
                TRACKMOUSEEVENT tme{sizeof(tme), TME_LEAVE, hwnd_, 0};
                tracking_ = TrackMouseEvent(&tme) != FALSE;
            }
            view_.MouseMove(lx(lp), ly(lp));
            if (view_.Tick(0.f)) Paint();
            return 0;
        case WM_MOUSELEAVE:
            tracking_ = false;
            view_.MouseLeave();
            if (view_.Tick(0.f)) Paint();
            return 0;
        case WM_SETCURSOR:
            if (LOWORD(lp) == HTCLIENT) {
                POINT p{};
                GetCursorPos(&p);
                ScreenToClient(hwnd_, &p);
                const float x = static_cast<float>(p.x) / scale_, y = static_cast<float>(p.y) / scale_;
                // Main sur ce qui se clique (tuiles, ×, « lancer avec Windows »).
                const bool clickable = view_.Clickable(x, y);
                SetCursor(LoadCursorW(nullptr, clickable ? IDC_HAND : IDC_ARROW));
                return TRUE;
            }
            return DefWindowProcW(hwnd_, msg, wp, lp);
        case WM_KEYDOWN:
            Act(view_.Key(static_cast<unsigned>(wp)));
            return 0;
        case WM_PAINT: {
            PAINTSTRUCT ps;
            BeginPaint(hwnd_, &ps);
            Paint();
            EndPaint(hwnd_, &ps);
            return 0;
        }
        case WM_ERASEBKGND:
            return 1;
        case WM_CLOSE:  // Alt+F4 ou « Fermer la fenêtre » de la barre des tâches : seulement la fenêtre
            Close();
            return 0;
        default:
            return DefWindowProcW(hwnd_, msg, wp, lp);
    }
}

}  // namespace companion
