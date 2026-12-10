#include "ui/LauncherView.hpp"

#include <algorithm>
#include <cmath>
#include <cwctype>

#include <windows.h>  // VK_ESCAPE

namespace companion {
namespace {

constexpr float kL = 32.f;                   // marge gauche
constexpr float kW = LauncherView::kWidth - 2 * kL;  // largeur utile
constexpr float kTilesTop = 562.f, kTileH = 66.f, kGap = 14.f;
constexpr float kFeuTop = 434.f, kFeuBottom = 548.f;

struct Tile {
    const wchar_t* label;
    const wchar_t* hint;
};

}  // namespace

void LauncherView::Init(ID2D1Factory1* factory, IDWriteFactory* dwrite, const std::filesystem::path& fontsDir) {
    p_.Init(factory, dwrite, fontsDir, kWidth, kHeight);
}

void LauncherView::SetStatus(const LauncherStatus& s) {
    if (s == status_) return;
    if (s.feuTitre != status_.feuTitre || s.feuQuestion != status_.feuQuestion) confirmNon_ = false;
    status_ = s;
    dirty_ = true;
}

bool LauncherView::Tick(float dt) {
    clock_ += dt;
    // Pendant l'écoute, la pastille pulse : une image toutes les 1/20 s environ, sinon rien n'est redessiné.
    const bool animate = status_.listening || status_.speaking;
    const bool d = dirty_ || animate;
    dirty_ = false;
    return d;
}

D2D1_RECT_F LauncherView::TileRect(int i) const {
    const float w = (kW - kGap) / 2.f;
    const float x = kL + static_cast<float>(i % 2) * (w + kGap);
    const float y = kTilesTop + static_cast<float>(i / 2) * (kTileH + kGap);
    return {x, y, x + w, y + kTileH};
}

D2D1_RECT_F LauncherView::FeuRect(int hit) const {
    const auto& s = status_;
    if (!s.feuN) return {0, 0, 0, 0};
    const float y0 = kFeuBottom - 38.f, y1 = kFeuBottom - 12.f, x0 = kL + 22.f;
    const float wOui = 80.f, wSans = 140.f, wNon = 110.f, wConv = 136.f, g = 10.f;
    if (hit == kFeuOui) return {x0, y0, x0 + wOui, y1};
    if (hit == kFeuSans) return s.feuSans ? D2D1_RECT_F{x0 + wOui + g, y0, x0 + wOui + g + wSans, y1} : D2D1_RECT_F{0, 0, 0, 0};
    const float xn = x0 + wOui + g + (s.feuSans ? wSans + g : 0.f);
    if (hit == kFeuNon) return {xn, y0, xn + wNon, y1};
    if (hit == kConversation) return {kL + kW - 22.f - wConv, y0, kL + kW - 22.f, y1};
    return {0, 0, 0, 0};
}

int LauncherView::HitTest(float x, float y) const {
    const auto in = [&](const D2D1_RECT_F& r) { return r.right > r.left && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
    if (in(CloseRect())) return kClose;
    for (int h : {kFeuOui, kFeuSans, kFeuNon, kConversation})
        if (in(FeuRect(h))) return h;
    for (int i = 0; i < 6; ++i)
        if (in(TileRect(i))) return kTile0 + i;
    if (in(AutostartRect())) return kAutostart;
    return kNone;
}

bool LauncherView::InCaption(float x, float y) const { return y < 64.f && HitTest(x, y) == kNone; }

void LauncherView::MouseMove(float x, float y) {
    const int h = HitTest(x, y);
    if (h != hover_) {
        hover_ = h;
        dirty_ = true;
    }
}

void LauncherView::MouseLeave() {
    if (hover_ != kNone) dirty_ = true;
    hover_ = kNone;
}

LauncherView::Action LauncherView::MouseDown(float x, float y) {
    dirty_ = true;
    const int h = HitTest(x, y);
    if (h == kFeuNon) {
        if (!confirmNon_) {  // premier clic : « sûr ? »
            confirmNon_ = true;
            return Action::None;
        }
        confirmNon_ = false;
        return Action::FeuNon;
    }
    confirmNon_ = false;
    switch (h) {
        case kFeuOui: return Action::FeuOui;
        case kFeuSans: return Action::FeuSans;
        case kConversation: return status_.feuConversation ? Action::Conversation : Action::None;
        case kClose: return Action::Close;
        case kTile0 + 0: return Action::Talk;
        case kTile0 + 1: return Action::ToggleAvatar;
        case kTile0 + 2: return Action::Settings;
        case kTile0 + 3: return Action::Diffusion;
        case kTile0 + 4: return Action::Help;
        case kTile0 + 5: return Action::Quit;
        case kAutostart: return Action::Autostart;
        default: return Action::None;
    }
}

LauncherView::Action LauncherView::Key(unsigned vk) {
    if (vk == VK_ESCAPE) return Action::Close;
    return Action::None;
}

std::wstring LauncherView::Sentence(const char** color) const {
    const auto& s = status_;
    *color = "green";
    if (s.listening) {
        *color = "white";
        return L"Je t'écoute. Re-clique sur ENVOYER quand t'as fini.";
    }
    if (s.speaking) return L"Je te parle…";
    if (s.downloading) {
        *color = "amber";
        return L"Je télécharge ce qui me manque. Joue en attendant.";
    }
    if (!s.brainReady) {
        *color = "red";
        return L"Mon cerveau manque : relance-moi pour le télécharger.";
    }
    if (s.training) {
        *color = "amber";
        return L"Je m'entraîne pendant que le PC est libre.";
    }
    switch (s.mode) {
        case 1: return L"Mode jeu : je me fais discret, je laisse la place au jeu.";
        case 2: return L"Mode studio : j'écoute ta prod.";
        case 3: return L"Le PC dort. Moi aussi, un peu.";
        case 4: return L"Mode montage : petit cerveau, la carte est à toi.";
        default: return s.voiceActivity ? L"En ligne. Parle, je t'écoute en continu." : L"En ligne. Clique sur PARLER, ou Ctrl+Alt+C.";
    }
}

void LauncherView::Render(ID2D1DeviceContext* ctx, float scale) {
    ctx_ = ctx;
    p_.Begin(ctx);
    ctx->SetTransform(D2D1::Matrix3x2F::Scale(scale, scale));
    p_.Background();
    Header();
    State();
    Feu();
    Tiles();
    Footer();
    ctx_ = nullptr;
}

void LauncherView::Header() {
    p_.OutlineText(L"abrasion", "mono22", kL, 18, "title", 0.9f);
    const std::wstring badge = L"LANCEUR";
    const float bw = p_.TextWidth(badge, "mono11", 2.5f) + 34.f;
    const D2D1_RECT_F r{kWidth - 80 - bw, 20, kWidth - 80, 46};
    ctx_->DrawRectangle(r, p_.Brush("line"), 1.f);
    ctx_->FillRectangle({r.left + 12, r.top + 10, r.left + 18, r.top + 16}, p_.Brush("amber"));
    p_.Text(badge, "mono11", r.left + 26, r.top + 6, "soft", 2.5f);
    p_.Text(L"×", "sans24", kWidth - 50, 14, hover_ == kClose ? "white" : "dim");
    ctx_->DrawLine({kL, 64}, {kWidth - kL, 64}, p_.Brush("line"), 1.f);

    // Le nom, en lettres creuses, et la phrase d'état précédée d'une pastille.
    ctx_->DrawRectangle({kL, 90, kL + 6, 96}, p_.Brush("soft"), 1.f);
    p_.Text(L"COMPAGNON · LANCEUR", "mono11", kL + 18, 85, "dim", 3.f);
    std::wstring name = status_.name.empty() ? L"compagnon" : status_.name;
    for (auto& c : name) c = static_cast<wchar_t>(std::towlower(c));
    p_.OutlineText(name, "mono64b", kL - 2, 100, "title", 1.3f);

    const char* dot = "green";
    const std::wstring sentence = Sentence(&dot);
    const float pulse = status_.listening ? 0.55f + 0.45f * std::sin(clock_ * 6.f) : 1.f;
    const float cy = 196.f;
    if (status_.listening) ctx_->DrawEllipse(D2D1::Ellipse({kL + 5, cy}, 5.f + 5.f * pulse, 5.f + 5.f * pulse), p_.Brush("white", 0.35f * pulse), 1.f);
    ctx_->FillEllipse(D2D1::Ellipse({kL + 5, cy}, 4.5f, 4.5f), p_.Brush(dot, pulse));
    p_.Text(sentence, "sans17", kL + 22, cy - 12, "soft", 0.f, kW - 22);
}

void LauncherView::State() {
    const auto& s = status_;
    const D2D1_RECT_F box{kL, 230, kL + kW, 420};
    p_.Box(box, L"ÉTAT");
    const float x = box.left + 22, w = kW - 44;
    float y = box.top + 48;
    const auto row = [&](const wchar_t* label, const std::wstring& value, const char* color) {
        p_.Leader(x, y, w, label, value, color);
        y += 22.f;
    };
    if (s.brainReady) row(L"cerveau", L"prêt", "green");
    else row(L"cerveau", s.downloading ? L"téléchargement…" : L"manquant", s.downloading ? "amber" : "red");
    if (s.stt) row(L"oreilles", L"prêtes", "green");
    else row(L"oreilles", s.downloading ? L"téléchargement…" : L"absentes", s.downloading ? "amber" : "red");
    row(L"voix", s.neural ? L"neuronale" : s.tts ? L"légère (piper)" : L"muette", s.neural ? "green" : s.tts ? "soft" : "red");
    row(L"claude", s.claudeKey ? L"connecté" : L"pas de clé (réglages)", s.claudeKey ? "green" : "dim");
    row(L"écoute", s.voiceActivity ? L"en continu" : L"au bouton · ctrl+alt+c", s.voiceActivity ? "green" : "soft");
    row(L"vidéos tiktok", s.videos.empty() ? L"studio coupé" : s.videos, s.videos.empty() ? "dim" : "text");
}

void LauncherView::Feu() {
    const auto& s = status_;
    const D2D1_RECT_F box{kL, kFeuTop, kL + kW, kFeuBottom};
    p_.Box(box, s.feuN > 1 ? (L"TON FEU VERT · " + std::to_wstring(s.feuN) + L" EN ATTENTE") : std::wstring(L"TON FEU VERT"), s.feuN > 0);
    const float x = box.left + 22;
    if (!s.feuN) {
        p_.Text(L"Rien n'attend ta réponse.", "sans17", x, box.top + 46, "dim", 0.f, kW - 44);
        return;
    }
    p_.Text(L"« " + s.feuTitre + L" »", "sans17", x, box.top + 34, "text", 0.f, kW - 44);
    p_.Text(s.feuQuestion, "mono11", x, box.top + 58, "amber", 1.f, kW - 44);
    const auto bouton = [&](int hit, const std::wstring& label, const char* survol, bool actif = true) {
        const D2D1_RECT_F r = FeuRect(hit);
        if (r.right <= r.left) return;
        const bool h = hover_ == hit && actif;
        ctx_->DrawRectangle(r, p_.Brush(h ? survol : actif ? "line" : "muted"), 1.f);
        p_.Text(label, "mono11", r.left + 12, r.top + 6, !actif ? "muted" : h ? survol : "text", 1.5f);
    };
    bouton(kFeuOui, s.feuQuestion.find(L"Publier") == 0 ? L"PUBLIER" : L"OUI", "green");
    bouton(kFeuSans, L"SANS VISUELS", "white");
    bouton(kFeuNon, confirmNon_ ? L"SÛR ? NON" : L"NON", "red");
    bouton(kConversation, L"CONVERSATION", "white", s.feuConversation);
}

void LauncherView::Tiles() {
    const auto& s = status_;
    const Tile tiles[6] = {
        {s.listening ? L"ENVOYER" : L"PARLER", s.listening ? L"je t'écoute…" : L"ctrl + alt + c"},
        {s.avatarVisible ? L"MASQUER" : L"AFFICHER", L"ctrl + alt + h"},
        {L"RÉGLAGES", L"ctrl + alt + o"},
        {L"OMNIS DIFFUSION", s.diffusionFound ? L"montage et publication" : L"pas trouvé sur ce PC"},
        {L"AIDE", L"tout ce qu'il sait faire"},
        {L"QUITTER", L"ctrl + alt + q"},
    };
    for (int i = 0; i < 6; ++i) {
        const D2D1_RECT_F r = TileRect(i);
        const bool hover = hover_ == kTile0 + i;
        const bool off = i == 3 && !s.diffusionFound;
        if (i == 0) {
            // Bouton principal : blanc plein à coins coupés (ambre pendant l'écoute), texte noir.
            const char* fill = s.listening ? "amber" : hover ? "white" : "soft";
            p_.CutButton(r, fill, 9.f);
            p_.Text(std::wstring(L"> ") + tiles[i].label, "mono15b", r.left + 20, r.top + 13, "black", 2.f);
            p_.Text(tiles[i].hint, "mono11", r.left + 20, r.top + 38, "black", 1.f);
            continue;
        }
        p_.Box(r, L"", hover && !off);
        const char* labelColor = off ? "muted" : hover ? (i == 5 ? "red" : "white") : "text";
        p_.Text(tiles[i].label, "mono15b", r.left + 20, r.top + 13, labelColor, 2.f);
        p_.Text(tiles[i].hint, "mono11", r.left + 20, r.top + 38, off ? "muted" : "dim", 1.f, r.right - r.left - 30);
        if (hover && !off) p_.Text(L"→", "mono15b", r.right - 34, r.top + 22, i == 5 ? "red" : "white");
    }
}

void LauncherView::Footer() {
    const auto& s = status_;
    const D2D1_RECT_F r = AutostartRect();
    const bool hover = hover_ == kAutostart;
    const D2D1_RECT_F box{r.left, r.top + 5, r.left + 14, r.top + 19};
    ctx_->DrawRectangle(box, p_.Brush(hover ? "white" : "dash"), 1.f);
    if (s.autostart) ctx_->FillRectangle({box.left + 3, box.top + 3, box.right - 3, box.bottom - 3}, p_.Brush("green"));
    p_.Text(L"LANCER AVEC WINDOWS", "mono11", r.left + 26, r.top + 4, hover ? "white" : "soft", 2.f);
    p_.Text(s.autostart ? L"discret, près de l'horloge" : L"coupé", "mono11", r.left + 230, r.top + 4, s.autostart ? "dim" : "muted", 1.f);
    ctx_->DrawLine({kL, 838}, {kWidth - kL, 838}, p_.Brush("line"), 1.f);
    p_.Text(L"Fermer cette fenêtre ne quitte pas Omnis : il reste près de l'horloge.", "mono11", kL, 848, "muted", 0.5f, kW);
}

}  // namespace companion
