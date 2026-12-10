// Reprise de la vidéo en cours d'OMNIS après une coupure (src/modules/StudioReprise.hpp).
// g++ -std=c++20 -I src -I <nlohmann/single_include> tools/sim/reprisetest.cpp -o reprisetest && ./reprisetest
#include "modules/StudioReprise.hpp"

#include <cstdio>

namespace fs = std::filesystem;
using namespace companion;
static int fails = 0;
static void check(bool c, const char* m) { std::printf("%s %s\n", c ? "ok   " : "ÉCHEC", m); if (!c) ++fails; }

int main() {
    const fs::path f = fs::temp_directory_path() / "reprisetest.json";
    fs::remove(f);
    const long long t0 = 1'800'000'000;
    check(!studio::Lire(f, t0).ok, "pas de fichier : rien à reprendre");

    studio::Reprise r;
    r.source = "banque"; r.ideeId = "fl-tip-12"; r.format = "tuto"; r.recherche = "FL Studio 2025 : le Mixer…"; r.cible = 32;
    r.choix = {{"accroche", "question"}, {"duree", "court"}}; r.debut = t0;
    check(studio::Ecrire(f, r) && !fs::exists(fs::path(f.string() + ".tmp")), "point de reprise écrit d'un coup");
    auto a = studio::Lire(f, t0 + 600);
    check(a.ok && a.ideeId == "fl-tip-12" && a.format == "tuto" && a.recherche == r.recherche && a.choix["duree"] == "court" && a.cible == 32,
          "idée, format, faits vérifiés et expérience du labo retrouvés");
    check(a.scriptBrut.empty() && a.reprises == 1, "pas encore de script ; 1re reprise");

    a.scriptBrut = R"({"titre":"Le mixer en 30 s","lignes":[]})"; a.problemes = {"Accroche trop longue"};
    studio::Ecrire(f, a);
    auto b = studio::Lire(f, t0 + 1200);
    check(b.ok && b.scriptBrut == a.scriptBrut && b.problemes.size() == 1 && b.reprises == 2, "le meilleur script et ce qui reste à corriger sont gardés");
    studio::Ecrire(f, b);
    auto c = studio::Lire(f, t0 + 1300);
    check(c.ok && c.reprises == 3, "3e reprise encore permise");
    studio::Ecrire(f, c);
    check(!studio::Lire(f, t0 + 1400).ok, "après 3 reprises sans finir : abandonnée");

    r.debut = t0; studio::Ecrire(f, r);
    check(!studio::Lire(f, t0 + 49 * 3600).ok, "plus de 48 h : abandonnée");
    { std::ofstream(f) << "{ pas du json"; }
    check(!studio::Lire(f, t0).ok, "fichier abîmé : ignoré");
    studio::Reprise vide; vide.debut = t0; vide.format = "tuto"; studio::Ecrire(f, vide);
    check(!studio::Lire(f, t0).ok, "ni idée ni sujet : ignorée");
    studio::Effacer(f);
    check(!fs::exists(f), "effacée quand la vidéo est partie");
    std::printf(fails ? "reprise : %d échec(s)\n" : "reprise : tout est bon\n", fails);
    return fails ? 1 : 0;
}
