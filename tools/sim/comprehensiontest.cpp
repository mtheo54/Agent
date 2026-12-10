// Test de src/audio/Comprehension.hpp : intonation, décalage mots / voix, contexte d'écoute.
// Construire : g++ -std=c++20 -I src tools/sim/comprehensiontest.cpp src/audio/VoiceEmotion.cpp -o comprehensiontest
#include "audio/Comprehension.hpp"

#include <cstdio>

using namespace companion;
using namespace companion::comprehension;

static int fails = 0;
#define CHECK(c)                                                    \
    do {                                                            \
        if (!(c)) {                                                 \
            std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c);   \
            ++fails;                                                \
        }                                                           \
    } while (0)

static ProsodyFeatures Voix(float pente, float duree = 1.4f) {
    ProsodyFeatures f;
    f.valid = true;
    f.durationSec = duree;
    f.voicedRatio = 0.6f;
    f.pitchSlopeSt = pente;
    return f;
}

int main() {
    // Intonation : « t'as fini » dit en montant devient une question ; à plat ou en descendant, rien ne change.
    bool q = false;
    CHECK(AvecIntonation("T'as fini le beat.", Voix(11.f), &q) == "T'as fini le beat ?" && q);
    CHECK(AvecIntonation("T'as fini le beat.", Voix(1.f), &q) == "T'as fini le beat." && !q);
    CHECK(AvecIntonation("T'as fini le beat.", Voix(-6.f), &q) == "T'as fini le beat." && !q);
    CHECK(AvecIntonation("T'as fini ?", Voix(12.f), &q) == "T'as fini ?" && !q);  // déjà une question
    CHECK(AvecIntonation("Trop bien !", Voix(12.f), &q) == "Trop bien !" && !q);   // exclamation : on n'y touche pas
    CHECK(AvecIntonation("Quoi.", Voix(12.f), &q) == "Quoi." && !q);               // un mot : trop court pour juger
    CHECK(AvecIntonation("On lance la game", Voix(9.f, 0.3f), &q) == "On lance la game" && !q);  // trop bref
    ProsodyFeatures sans;  // pas d'analyse de la voix (émotion coupée) : rien ne change
    CHECK(AvecIntonation("On lance la game", sans, &q) == "On lance la game" && !q);
    CHECK(AvecIntonation("Tu viens ce soir", Voix(8.f)) == "Tu viens ce soir ?");
    CHECK(AvecIntonation("Attends...", Voix(12.f, 1.f)) == "Attends...");  // un mot, points de suspension gardés

    // Décalage mots / voix : sur la voix SEULE, avant la fusion qui laisse les mots trancher.
    EmotionEstimate tendue;
    tendue.features = Voix(0.f);
    tendue.label = VoiceEmotion::Angry;
    tendue.arousal = 0.6f;
    tendue.confidence = 0.6f;
    const float positif = TextSentiment("trop bien, génial, merci");
    CHECK(positif >= 0.4f);
    CHECK(DecalageMotsVoix(tendue, positif) == Decalage::MotsPositifsVoixTendue);
    CHECK(IndiceDecalage(Decalage::MotsPositifsVoixTendue).find("ironique") != std::string::npos);
    // FuseWithText, seul, en aurait fait de la joie : c'est exactement ce que le décalage corrige.
    CHECK(FuseWithText(tendue, "trop bien, génial, merci").label == VoiceEmotion::Joyful);
    EmotionEstimate rire;
    rire.features = Voix(0.f);
    rire.label = VoiceEmotion::Joyful;
    rire.valence = 0.5f;
    rire.arousal = 0.5f;
    rire.confidence = 0.6f;
    CHECK(DecalageMotsVoix(rire, TextSentiment("t'es nul, j'ai perdu")) == Decalage::MotsNegatifsVoixJoyeuse);
    CHECK(IndiceDecalage(Decalage::MotsNegatifsVoixJoyeuse).find("vanne") != std::string::npos);
    // Voix et mots d'accord, ou voix incertaine : aucun indice.
    CHECK(DecalageMotsVoix(rire, positif) == Decalage::Aucun);
    CHECK(DecalageMotsVoix(tendue, TextSentiment("ça me saoule")) == Decalage::Aucun);
    EmotionEstimate floue = tendue;
    floue.confidence = 0.3f;
    CHECK(DecalageMotsVoix(floue, positif) == Decalage::Aucun);
    CHECK(IndiceDecalage(Decalage::Aucun).empty());

    // Contexte d'écoute : fin de sa réplique, puis ta phrase ; jamais coupé au milieu d'un mot ou d'un caractère.
    CHECK(ContexteEcoute("Tu veux que je lance FL Studio ?", "Ouvre mon projet") == "Tu veux que je lance FL Studio ? Ouvre mon projet");
    CHECK(ContexteEcoute("", "Ouvre mon projet") == "Ouvre mon projet");
    CHECK(ContexteEcoute("Salut", "") == "Salut");
    const std::string longue(40, 'x');
    std::string r;
    for (int i = 0; i < 8; ++i) r += "mélodie " + std::to_string(i) + " ";
    r += "Tu préfères le kick ou la snare ?";
    const std::string c = ContexteEcoute(r, "");
    CHECK(c.size() <= 110 && c.find("Tu préfères le kick ou la snare ?") != std::string::npos);
    CHECK((static_cast<unsigned char>(c[0]) & 0xC0) != 0x80 && c[0] != ' ');
    CHECK(ContexteEcoute(longue + longue + longue, "").size() <= 110);

    CHECK(std::string(ConsigneOral()).find("mal entendu") != std::string::npos);

    std::printf(fails ? "comprehension : %d ÉCHEC(S)\n" : "comprehension : tout est bon\n", fails);
    return fails ? 1 : 0;
}
