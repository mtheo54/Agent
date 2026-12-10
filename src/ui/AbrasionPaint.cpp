#include "ui/AbrasionPaint.hpp"

#include <dwrite_3.h>

#include <algorithm>
#include <string_view>

using Microsoft::WRL::ComPtr;

namespace companion {
namespace {

// Lettres creuses : chaque glyphe est dessiné par son contour (signature des titres du site).
class OutlineRenderer final : public IDWriteTextRenderer {
public:
    OutlineRenderer(ID2D1Factory1* f, ID2D1DeviceContext* ctx, ID2D1Brush* brush, float stroke)
        : f_(f), ctx_(ctx), brush_(brush), stroke_(stroke) {}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (riid == __uuidof(IUnknown) || riid == __uuidof(IDWritePixelSnapping) || riid == __uuidof(IDWriteTextRenderer)) {
            *ppv = this;
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return 1; }  // objet sur la pile
    ULONG STDMETHODCALLTYPE Release() override { return 1; }
    HRESULT STDMETHODCALLTYPE IsPixelSnappingDisabled(void*, BOOL* disabled) override {
        *disabled = TRUE;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetCurrentTransform(void*, DWRITE_MATRIX* m) override {
        *m = DWRITE_MATRIX{1, 0, 0, 1, 0, 0};
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetPixelsPerDip(void*, FLOAT* p) override {
        *p = 1.f;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE DrawGlyphRun(void*, FLOAT x, FLOAT y, DWRITE_MEASURING_MODE, const DWRITE_GLYPH_RUN* run,
                                           const DWRITE_GLYPH_RUN_DESCRIPTION*, IUnknown*) override {
        ComPtr<ID2D1PathGeometry> path;
        ComPtr<ID2D1GeometrySink> sink;
        if (FAILED(f_->CreatePathGeometry(&path)) || FAILED(path->Open(&sink))) return E_FAIL;
        run->fontFace->GetGlyphRunOutline(run->fontEmSize, run->glyphIndices, run->glyphAdvances, run->glyphOffsets,
                                          run->glyphCount, run->isSideways, run->bidiLevel % 2, sink.Get());
        sink->Close();
        ComPtr<ID2D1TransformedGeometry> placed;
        f_->CreateTransformedGeometry(path.Get(), D2D1::Matrix3x2F::Translation(x, y), &placed);
        if (placed) ctx_->DrawGeometry(placed.Get(), brush_, stroke_);
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE DrawUnderline(void*, FLOAT, FLOAT, const DWRITE_UNDERLINE*, IUnknown*) override { return S_OK; }
    HRESULT STDMETHODCALLTYPE DrawStrikethrough(void*, FLOAT, FLOAT, const DWRITE_STRIKETHROUGH*, IUnknown*) override { return S_OK; }
    HRESULT STDMETHODCALLTYPE DrawInlineObject(void*, FLOAT, FLOAT, IDWriteInlineObject*, BOOL, BOOL, IUnknown*) override { return S_OK; }

private:
    ID2D1Factory1* f_;
    ID2D1DeviceContext* ctx_;
    ID2D1Brush* brush_;
    float stroke_;
};

}  // namespace

D2D1_COLOR_F AbrasionPaint::Color(const char* name) {
    struct Entry {
        const char* n;
        unsigned rgb;
    };
    static constexpr Entry kColors[] = {
        {"bg", 0x000000},   {"text", 0xF2F2F2}, {"soft", 0xC9CDD8},  {"dim", 0x8C8F99},   {"muted", 0x55585F},
        {"line", 0x3D3D3D}, {"dash", 0x6E7180}, {"amber", 0xFFD27A}, {"green", 0x9FE3B0}, {"white", 0xFFFFFF},
        {"title", 0xA9ADB8}, {"black", 0x05060A}, {"panel", 0x0B0C10}, {"red", 0xFF8A80},
    };
    for (const auto& e : kColors)
        if (std::string_view(e.n) == name)
            return D2D1::ColorF(((e.rgb >> 16) & 255) / 255.f, ((e.rgb >> 8) & 255) / 255.f, (e.rgb & 255) / 255.f, 1.f);
    return D2D1::ColorF(1, 0, 1, 1);
}

bool AbrasionPaint::Init(ID2D1Factory1* factory, IDWriteFactory* dwrite, const std::filesystem::path& fontsDir, float w, float h) {
    factory_ = factory;
    dwrite_ = dwrite;
    ComPtr<IDWriteFactory5> f5;
    if (dwrite && SUCCEEDED(dwrite->QueryInterface(IID_PPV_ARGS(&f5)))) {
        ComPtr<IDWriteFontSetBuilder1> builder;
        if (SUCCEEDED(f5->CreateFontSetBuilder(&builder))) {
            int added = 0;
            std::error_code ec;
            for (const auto& e : std::filesystem::directory_iterator(fontsDir, ec)) {
                if (e.path().extension() != L".ttf") continue;
                ComPtr<IDWriteFontFile> file;
                if (SUCCEEDED(f5->CreateFontFileReference(e.path().c_str(), nullptr, &file)) && SUCCEEDED(builder->AddFontFile(file.Get())))
                    ++added;
            }
            ComPtr<IDWriteFontSet> set;
            ComPtr<IDWriteFontCollection1> collection;
            if (added > 0 && SUCCEEDED(builder->CreateFontSet(&set)) && SUCCEEDED(f5->CreateFontCollectionFromFontSet(set.Get(), &collection)))
                fonts_ = collection;
        }
    }
    if (!fonts_) {
        mono_ = L"Consolas";
        sans_ = L"Segoe UI";
    }
    // Ciel fixe (graine constante) : le même à chaque ouverture.
    unsigned seed = 0x0C0FFEEu;
    const int n = static_cast<int>(w * h / 2600.f);
    for (int i = 0; i < n; ++i) {
        seed = seed * 1664525u + 1013904223u;
        const float x = static_cast<float>((seed >> 8) % static_cast<unsigned>(w * 10)) / 10.f;
        seed = seed * 1664525u + 1013904223u;
        const float y = static_cast<float>((seed >> 8) % static_cast<unsigned>(h * 10)) / 10.f;
        seed = seed * 1664525u + 1013904223u;
        stars_.push_back({x, y});
        starAlpha_.push_back(0.12f + static_cast<float>((seed >> 8) % 100) / 220.f);
    }
    return true;
}

void AbrasionPaint::Begin(ID2D1DeviceContext* ctx) {
    ctx_ = ctx;
    if (!dashed_) {
        const float dashes[] = {3.f, 3.f};
        factory_->CreateStrokeStyle(D2D1::StrokeStyleProperties(D2D1_CAP_STYLE_FLAT, D2D1_CAP_STYLE_FLAT, D2D1_CAP_STYLE_FLAT,
                                                                D2D1_LINE_JOIN_MITER, 10.f, D2D1_DASH_STYLE_CUSTOM, 0.f),
                                    dashes, 2, &dashed_);
    }
}

ID2D1SolidColorBrush* AbrasionPaint::Brush(const char* name, float alpha) {
    if (brushCtx_ != ctx_) {  // nouvelle cible de rendu : les pinceaux de l'ancienne ne valent plus rien
        brushes_.clear();
        brushCtx_ = ctx_;
    }
    auto& b = brushes_[name];
    if (!b) ctx_->CreateSolidColorBrush(Color(name), &b);
    b->SetOpacity(alpha);
    return b.Get();
}

IDWriteTextFormat* AbrasionPaint::Format(const std::string& key) {
    auto& f = formats_[key];
    if (f) return f.Get();
    const bool mono = key.rfind("mono", 0) == 0;
    const bool bold = key.back() == 'b';
    const float size = std::stof(key.substr(4, key.size() - 4 - (bold ? 1 : 0)));
    dwrite_->CreateTextFormat((mono ? mono_ : sans_).c_str(), fonts_.Get(), bold ? DWRITE_FONT_WEIGHT_BOLD : DWRITE_FONT_WEIGHT_NORMAL,
                              DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, size, L"fr-fr", &f);
    if (f) f->SetWordWrapping(DWRITE_WORD_WRAPPING_WRAP);
    return f.Get();
}

void AbrasionPaint::Background() {
    ctx_->Clear(Color("bg"));
    for (size_t i = 0; i < stars_.size(); ++i) ctx_->FillEllipse(D2D1::Ellipse(stars_[i], 0.8f, 0.8f), Brush("white", starAlpha_[i]));
}

float AbrasionPaint::TextWidth(const std::wstring& s, const char* fmt, float spacing) {
    ComPtr<IDWriteTextLayout> layout;
    if (FAILED(dwrite_->CreateTextLayout(s.c_str(), static_cast<UINT32>(s.size()), Format(fmt), 2000.f, 200.f, &layout))) return 0.f;
    ComPtr<IDWriteTextLayout1> l1;
    if (spacing != 0.f && SUCCEEDED(layout.As(&l1)))
        l1->SetCharacterSpacing(0.f, spacing, 0.f, DWRITE_TEXT_RANGE{0, static_cast<UINT32>(s.size())});
    DWRITE_TEXT_METRICS m{};
    layout->GetMetrics(&m);
    return m.widthIncludingTrailingWhitespace;
}

void AbrasionPaint::Text(const std::wstring& s, const char* fmt, float x, float y, const char* color, float spacing, float maxW) {
    ComPtr<IDWriteTextLayout> layout;
    if (FAILED(dwrite_->CreateTextLayout(s.c_str(), static_cast<UINT32>(s.size()), Format(fmt), maxW, 400.f, &layout))) return;
    ComPtr<IDWriteTextLayout1> l1;
    if (spacing != 0.f && SUCCEEDED(layout.As(&l1)))
        l1->SetCharacterSpacing(0.f, spacing, 0.f, DWRITE_TEXT_RANGE{0, static_cast<UINT32>(s.size())});
    ctx_->DrawTextLayout({x, y}, layout.Get(), Brush(color));
}

void AbrasionPaint::OutlineText(const std::wstring& s, const char* fmt, float x, float y, const char* color, float stroke) {
    ComPtr<IDWriteTextLayout> layout;
    if (FAILED(dwrite_->CreateTextLayout(s.c_str(), static_cast<UINT32>(s.size()), Format(fmt), 1000.f, 300.f, &layout))) return;
    ComPtr<IDWriteTextLayout1> l1;
    if (SUCCEEDED(layout.As(&l1))) l1->SetCharacterSpacing(0.f, 6.f, 0.f, DWRITE_TEXT_RANGE{0, static_cast<UINT32>(s.size())});
    OutlineRenderer renderer(factory_, ctx_, Brush(color), stroke);
    layout->Draw(nullptr, &renderer, x, y);
}

void AbrasionPaint::Box(D2D1_RECT_F r, const std::wstring& label, bool hover) {
    ctx_->FillRectangle(r, Brush("panel", hover ? 0.85f : 0.55f));
    if (hover) ctx_->DrawRectangle(r, Brush("soft"), 1.f);
    else ctx_->DrawRectangle(r, Brush("dash"), 1.f, dashed_.Get());
    for (const D2D1_POINT_2F c : {D2D1_POINT_2F{r.left, r.top}, {r.right, r.top}, {r.left, r.bottom}, {r.right, r.bottom}}) {
        ctx_->DrawLine({c.x - 4, c.y}, {c.x + 4, c.y}, Brush(hover ? "white" : "soft"), 1.2f);  // « + » aux coins
        ctx_->DrawLine({c.x, c.y - 4}, {c.x, c.y + 4}, Brush(hover ? "white" : "soft"), 1.2f);
    }
    if (!label.empty()) Text(label, "mono11b", r.left + 22, r.top + 16, "dim", 3.f);
}

void AbrasionPaint::CutButton(D2D1_RECT_F r, const char* color, float c) {
    ComPtr<ID2D1PathGeometry> btn;
    ComPtr<ID2D1GeometrySink> sink;
    if (FAILED(factory_->CreatePathGeometry(&btn)) || FAILED(btn->Open(&sink))) return;
    sink->BeginFigure({r.left + c, r.top}, D2D1_FIGURE_BEGIN_FILLED);
    const D2D1_POINT_2F pts[] = {{r.right - c, r.top}, {r.right, r.top + c}, {r.right, r.bottom - c}, {r.right - c, r.bottom},
                                 {r.left + c, r.bottom}, {r.left, r.bottom - c}, {r.left, r.top + c}};
    sink->AddLines(pts, 7);
    sink->EndFigure(D2D1_FIGURE_END_CLOSED);
    sink->Close();
    ctx_->FillGeometry(btn.Get(), Brush(color));
}

void AbrasionPaint::Leader(float x, float y, float w, const std::wstring& label, const std::wstring& status, const char* statusColor, bool hover) {
    const std::wstring lead = L"> " + label + L" ";
    const float lw = TextWidth(lead, "mono13"), sw = TextWidth(L" " + status, "mono13");
    const float dotW = std::max(1.f, TextWidth(L"..........", "mono13") / 10.f);
    const int dots = std::max(2, static_cast<int>((w - lw - sw) / dotW));
    Text(lead, "mono13", x, y, hover ? "white" : "soft");
    Text(std::wstring(static_cast<size_t>(dots), L'.'), "mono13", x + lw, y, "muted");
    Text(L" " + status, "mono13", x + w - sw, y, statusColor);
}

}  // namespace companion
