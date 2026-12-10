#pragma once
// AbrasionPaint : la boîte à outils de dessin au style du site abrasion (fond noir étoilé, Space Grotesk /
// Space Mono, titres en lettres creuses, encadrés pointillés à coins « + », lignes « > élément ..... statut »,
// bouton blanc à coins coupés). Utilisée par le lanceur (LauncherView) ; ne crée aucune fenêtre.
//
// Coordonnées logiques : l'appelant pose la transformation d'échelle avant de dessiner.

#include <d2d1_1.h>
#include <dwrite_1.h>
#include <wrl/client.h>

#include <filesystem>
#include <map>
#include <string>
#include <vector>

namespace companion {

class AbrasionPaint {
public:
    // Polices du site (assets/fonts), sinon Consolas / Segoe UI. Champ d'étoiles fixe sur w x h.
    bool Init(ID2D1Factory1* factory, IDWriteFactory* dwrite, const std::filesystem::path& fontsDir, float w, float h);
    void Begin(ID2D1DeviceContext* ctx);  // à appeler au début de chaque image

    static D2D1_COLOR_F Color(const char* name);
    ID2D1SolidColorBrush* Brush(const char* name, float alpha = 1.f);
    IDWriteTextFormat* Format(const std::string& key);  // "mono13", "mono15b", "sans17", "mono64b"…

    void Background();  // noir + étoiles
    void Text(const std::wstring& s, const char* fmt, float x, float y, const char* color, float spacing = 0.f, float maxW = 1000.f);
    float TextWidth(const std::wstring& s, const char* fmt, float spacing = 0.f);
    void OutlineText(const std::wstring& s, const char* fmt, float x, float y, const char* color, float stroke);
    void Box(D2D1_RECT_F r, const std::wstring& label, bool hover = false);  // encadré pointillé à coins « + »
    void CutButton(D2D1_RECT_F r, const char* color, float cut = 7.f);   // forme pleine à coins coupés
    void Leader(float x, float y, float w, const std::wstring& label, const std::wstring& status, const char* statusColor,
                bool hover = false);  // « > élément ......... statut »

private:
    ID2D1Factory1* factory_ = nullptr;
    IDWriteFactory* dwrite_ = nullptr;
    ID2D1DeviceContext* ctx_ = nullptr;
    Microsoft::WRL::ComPtr<IDWriteFontCollection> fonts_;
    std::wstring mono_ = L"Space Mono", sans_ = L"Space Grotesk";
    std::map<std::string, Microsoft::WRL::ComPtr<IDWriteTextFormat>> formats_;
    std::map<std::string, Microsoft::WRL::ComPtr<ID2D1SolidColorBrush>> brushes_;
    ID2D1DeviceContext* brushCtx_ = nullptr;
    Microsoft::WRL::ComPtr<ID2D1StrokeStyle> dashed_;
    std::vector<D2D1_POINT_2F> stars_;
    std::vector<float> starAlpha_;
};

}  // namespace companion
