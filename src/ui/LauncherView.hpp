#pragma once
// LauncherView : le contenu de la fenêtre « Omnis » (le lanceur), au style abrasion.
//   - en-tête « abrasion » déplaçable, le nom en lettres creuses et une phrase d'état ;
//   - encadré ÉTAT : cerveau, oreilles, voix, Claude, écoute, vidéos TikTok ;
//   - encadré TON FEU VERT : la vidéo d'OMNIS qui attend ta réponse (oui, sans visuels, non, conversation) ;
//   - six grosses tuiles : PARLER, AFFICHER/MASQUER, RÉGLAGES, OMNIS DIFFUSION, AIDE, QUITTER ;
//   - « lancer avec Windows ».
// Aucune fenêtre ici : LauncherWindow l'héberge, et l'aperçu tools/sim/launcherdemo.cpp le rend dans une image.

#include "ui/AbrasionPaint.hpp"

#include <array>
#include <string>

namespace companion {

struct LauncherStatus {
    std::wstring name = L"Omnis";
    bool brainReady = false, downloading = false;
    bool stt = false, tts = false, neural = false, claudeKey = false;
    bool listening = false, speaking = false, voiceActivity = false;
    bool training = false, avatarVisible = true;
    bool autostart = false, diffusionFound = false;
    int mode = 0;         // 0 normal, 1 jeu, 2 studio, 3 PC inactif, 4 montage
    std::wstring videos;  // « 3 proposées · 1 publiée » ; vide = studio TikTok coupé
    // la plus ancienne vidéo qui attend ta réponse (feuN = 0 : rien n'attend)
    int feuN = 0;
    std::wstring feuTitre, feuQuestion;
    bool feuSans = false, feuConversation = false;

    bool operator==(const LauncherStatus&) const = default;
};

class LauncherView {
public:
    static constexpr float kWidth = 600.f;
    static constexpr float kHeight = 874.f;

    enum class Action { None, Close, Talk, ToggleAvatar, Settings, Diffusion, Help, Quit, Autostart, FeuOui, FeuSans, FeuNon, Conversation };

    void Init(ID2D1Factory1* factory, IDWriteFactory* dwrite, const std::filesystem::path& fontsDir);
    void SetStatus(const LauncherStatus& s);
    [[nodiscard]] const LauncherStatus& Status() const noexcept { return status_; }
    bool Tick(float dt);  // vrai s'il faut redessiner (pastille qui pulse pendant l'écoute, changement d'état)
    void Render(ID2D1DeviceContext* ctx, float scale);

    Action MouseDown(float x, float y);
    void MouseMove(float x, float y);
    void MouseLeave();
    Action Key(unsigned vk);
    [[nodiscard]] bool InCaption(float x, float y) const;
    [[nodiscard]] bool Clickable(float x, float y) const { return HitTest(x, y) != kNone; }

private:
    enum Hit : int { kNone = -1, kClose = 0, kTile0 = 1, kAutostart = 7, kFeuOui = 8, kFeuSans = 9, kFeuNon = 10, kConversation = 11 };  // tuiles : 1 à 6
    [[nodiscard]] int HitTest(float x, float y) const;
    [[nodiscard]] D2D1_RECT_F TileRect(int i) const;
    [[nodiscard]] D2D1_RECT_F CloseRect() const { return {kWidth - 58.f, 14.f, kWidth - 22.f, 50.f}; }
    [[nodiscard]] D2D1_RECT_F AutostartRect() const { return {32.f, 802.f, 400.f, 826.f}; }
    [[nodiscard]] D2D1_RECT_F FeuRect(int hit) const;  // boutons de l'encadré TON FEU VERT ; vide s'il n'est pas affiché
    void Header();
    void State();
    void Feu();
    void Tiles();
    void Footer();
    [[nodiscard]] std::wstring Sentence(const char** color) const;

    AbrasionPaint p_;
    ID2D1DeviceContext* ctx_ = nullptr;  // pendant Render seulement
    LauncherStatus status_;
    int hover_ = kNone, pressed_ = kNone;
    float clock_ = 0.f;
    bool dirty_ = true;
    bool confirmNon_ = false;  // « non » demande un second clic (la vidéo est abandonnée)
};

}  // namespace companion
