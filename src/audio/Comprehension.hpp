#pragma once
// Comprendre l'oral : ce que la VOIX et la CONVERSATION ajoutent aux mots transcrits.
//
// Un modèle de langue comprend une phrase d'après son contexte. À l'oral, il lui manque deux choses que la
// transcription efface : l'intonation (« t'as fini » dit en montant, c'est une question) et le décalage entre les
// mots et le ton (« trop bien » dit d'une voix tendue, c'est de l'ironie ; « t'es nul » en riant, c'est une vanne).
// Ce module les remet, avec prudence : ce sont des INDICES, jamais des certitudes, et rien n'est dit à voix haute.
//
//   - QuestionAIntonation : fin de phrase qui monte nettement -> on remet le « ? » que la transcription a oublié ;
//   - DecalageMotsVoix : la voix (avant fusion avec les mots) contredit les mots -> indice pour le modèle ;
//   - ContexteEcoute : la reconnaissance vocale reçoit la dernière réplique d'OMNIS et ta dernière phrase (la phrase
//     suivante est presque toujours dans le même sujet, et souvent une réponse à ce qu'il vient de dire) ;
//   - ConsigneOral : le modèle sait que la phrase vient de l'oral et peut contenir un mot mal entendu.
//
// Logique pure, testée par tools/sim/comprehensiontest.cpp.

#include <algorithm>
#include <cctype>
#include <string>

#include "audio/VoiceEmotion.hpp"

namespace companion::comprehension {

inline int NombreDeMots(const std::string& t) {
    int n = 0;
    bool dans = false;
    for (unsigned char c : t) {
        const bool lettre = std::isalnum(c) || c >= 0x80 || c == '\'';
        if (lettre && !dans) ++n;
        dans = lettre;
    }
    return n;
}

// Montée nette de la voix sur le dernier tiers de la phrase. Seuil prudent : une phrase affirmative finit en
// général à plat ou en descendant ; une question « intonative » (sans « est-ce que ») monte de plusieurs demi-tons.
inline constexpr float kPenteQuestion = 7.f;  // demi-tons par seconde sur le dernier tiers

inline bool QuestionAIntonation(const ProsodyFeatures& f, const std::string& texte) {
    if (!f.valid || f.durationSec < 0.5f || f.voicedRatio < 0.25f) return false;
    if (NombreDeMots(texte) < 2) return false;  // « ouais ? » / « quoi ? » : trop court pour en juger
    return f.pitchSlopeSt >= kPenteQuestion;
}

// Remet le « ? » d'une question dite en montant (remplace le point final de la transcription). Inchangé sinon.
inline std::string AvecIntonation(std::string texte, const ProsodyFeatures& f, bool* change = nullptr) {
    if (change) *change = false;
    while (!texte.empty() && (texte.back() == ' ' || texte.back() == '\n')) texte.pop_back();
    if (texte.empty() || texte.back() == '?' || texte.back() == '!') return texte;
    if (!QuestionAIntonation(f, texte)) return texte;
    if (texte.back() == '.' && !(texte.size() >= 3 && texte.compare(texte.size() - 3, 3, "...") == 0)) texte.pop_back();
    while (!texte.empty() && texte.back() == ' ') texte.pop_back();
    texte += " ?";
    if (change) *change = true;
    return texte;
}

enum class Decalage { Aucun, MotsPositifsVoixTendue, MotsNegatifsVoixJoyeuse };

// voix : l'estimation de la VOIX SEULE (avant FuseWithText, qui laisse les mots trancher et effacerait le décalage).
inline Decalage DecalageMotsVoix(const EmotionEstimate& voix, float sentimentMots) {
    if (!voix.features.valid || voix.confidence < 0.45f) return Decalage::Aucun;
    const bool tendue = (voix.label == VoiceEmotion::Angry || voix.label == VoiceEmotion::Stressed) && voix.arousal > 0.3f;
    const bool joyeuse = voix.label == VoiceEmotion::Joyful && voix.valence > 0.2f;
    if (tendue && sentimentMots >= 0.4f) return Decalage::MotsPositifsVoixTendue;
    if (joyeuse && sentimentMots <= -0.4f) return Decalage::MotsNegatifsVoixJoyeuse;
    return Decalage::Aucun;
}

// Indice pour le modèle (jamais prononcé). Vide s'il n'y a pas de décalage.
inline std::string IndiceDecalage(Decalage d) {
    switch (d) {
        case Decalage::MotsPositifsVoixTendue:
            return "[Ton de voix, indice incertain] Ses mots sont positifs mais sa voix est tendue : il est peut-être "
                   "ironique ou agacé. Ne prends pas ses mots au pied de la lettre, sans le lui faire remarquer.\n";
        case Decalage::MotsNegatifsVoixJoyeuse:
            return "[Ton de voix, indice incertain] Ses mots sont négatifs mais il a l'air de rire : c'est sans doute une "
                   "vanne ou de l'autodérision. Réponds sur le même ton, ne le console pas.\n";
        default:
            return {};
    }
}

// Ce que la reconnaissance vocale reçoit en plus des mots attendus : la fin de la dernière réplique d'OMNIS (on lui
// répond souvent), puis ta dernière phrase. Court : un contexte trop long fait recopier au lieu de transcrire.
inline std::string ContexteEcoute(const std::string& derniereReplique, const std::string& tonDernier) {
    const auto fin = [](const std::string& s, size_t n) {
        if (s.size() <= n) return s;
        size_t i = s.size() - n;
        while (i < s.size() && (static_cast<unsigned char>(s[i]) & 0xC0) == 0x80) ++i;  // pas au milieu d'un caractère
        const size_t esp = s.find(' ', i);
        return s.substr(esp != std::string::npos && esp + 1 < s.size() ? esp + 1 : i);
    };
    std::string c;
    if (!derniereReplique.empty()) c += fin(derniereReplique, 110);
    if (!tonDernier.empty()) c += (c.empty() ? "" : " ") + fin(tonDernier, 160);
    return c;
}

// Pour le modèle de langue : la phrase vient de l'oral.
inline const char* ConsigneOral() {
    return "[Écoute] Sa phrase est transcrite de l'oral : un mot peut avoir été mal entendu. Comprends ce qu'il veut dire "
           "d'après la conversation (ce que tu viens de dire, ce qu'il a dit avant), pas mot à mot. Si le sens reste "
           "vraiment ambigu, demande-lui en une phrase courte au lieu de deviner.\n";
}

}  // namespace companion::comprehension
