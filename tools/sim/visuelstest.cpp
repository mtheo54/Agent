// Test : OMNIS écrit ses prompts d'images et de clips (src/modules/VisuelsOmnis.hpp), sans Claude.
//   g++ -std=c++20 -O1 -I src -I <nlohmann/single_include> tools/sim/visuelstest.cpp -o visuelstest
//   ./visuelstest [fichier.json]   (écrit les prompts produits, pour les repasser au contrôle de prompts.js)
#include "modules/VisuelsOmnis.hpp"

#include <cstdio>
#include <fstream>

using namespace companion;

static int fails = 0;
#define CHECK(c, ...)                                   \
    do {                                                \
        if (!(c)) {                                     \
            ++fails;                                    \
            std::printf("ÉCHEC %s : ", #c);              \
            std::printf(__VA_ARGS__);                   \
            std::printf("\n");                          \
        }                                               \
    } while (0)

static Script Exemple() {
    Script s;
    s.titre = "Ton PC rame à cause de ça";
    s.visuel = "OMNIS devant un PC qui fume";
    s.lignes = {{"Ton PC rame ? C'est pas la carte graphique.", "LE VRAI COUPABLE", 0, 2.6},
                {"C'est les 43 programmes au démarrage.", "", 2.6, 5.0},
                {"Ouvre le Gestionnaire des tâches avec Ctrl Maj Échap.", "Ctrl+Maj+Échap", 5.0, 8.9},
                {"Onglet Démarrage, et tu désactives tout ce que tu ne connais pas.", "", 8.9, 13.0},
                {"Discord, Steam, Spotify : ils se relancent quand tu veux.", "", 13.0, 16.4},
                {"Redémarre, et regarde la différence.", "", 16.4, 18.6},
                {"Abonne-toi, je t'en montre une pire demain.", "", 18.6, 21.0}};
    return s;
}

static const char* kBonneImage =
    "A small round robot with a mirror-polished chrome head the size of a grapefruit and two glowing cyan oval eyes sits cross-legged on the edge of a cluttered gaming desk, "
    "holding a crumpled sticky note in both tiny hands and staring at it with wide, alarmed eyes, as if it has just read terrible news. Around it, a mechanical keyboard with one "
    "missing keycap, a cold mug of coffee with a skin on top, and a tangle of USB cables spilling off the desk. Vertical 9:16, medium close-up, slightly low angle with a 35mm lens, "
    "the robot placed in the upper two thirds of the frame, the bottom third kept calm on the dark desk surface for subtitles. A cold cyan rim light from the monitor behind traces "
    "the robot's silhouette, while a warm orange desk lamp from the right reflects as a soft highlight across its chrome head. Stylized 3D animated render with soft clay-like "
    "shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and "
    "eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean. No text, no letters, no logos, no watermark, no real person.";

int main(int argc, char** argv) {
    const Script s = Exemple();
    nlohmann::json dump = nlohmann::json::array();

    // 1) le contrôle : l'exemple de référence passe, les défauts classiques sont vus
    CHECK(VerifierPromptVisuel(kBonneImage, "image").empty(), "exemple de référence refusé");
    CHECK(!VerifierPromptVisuel("a robot, 4k, masterpiece", "image").empty(), "prompt flou accepté");
    {
        auto pb = VerifierPromptVisuel(std::string(kBonneImage) + " Epic.", "image");
        CHECK(pb.size() == 1 && pb[0].find("vague") != std::string::npos, "mot vague pas vu");
        std::string fr = "Un petit robot avec la tête chromée est assis sur le bureau dans la chambre et regarde le moniteur pour la nuit et le jour.";
        pb = VerifierPromptVisuel(fr, "image");
        CHECK(std::find(pb.begin(), pb.end(), "pas en anglais") != pb.end(), "français pas vu");
    }

    // 2) le choix des lignes : l'accroche d'abord, jamais deux voisines, le clip sur la plus longue
    {
        const auto c = ChoisirLignesVisuels(s, 2, 1);
        CHECK(c.size() == 3, "3 visuels attendus, %zu", c.size());
        CHECK(!c.empty() && c[0].first == 0, "l'accroche n'est pas illustrée");
        for (std::size_t k = 1; k < c.size(); ++k) CHECK(c[k].first - c[k - 1].first >= 2, "lignes voisines %d et %d", c[k - 1].first, c[k].first);
        int clips = 0;
        for (const auto& [l, t] : c) clips += t == "video";
        CHECK(clips == 1, "un clip attendu, %d", clips);
        CHECK(ChoisirLignesVisuels(s, 0, 0).empty(), "visuels sans en demander");
    }

    // 3) le gabarit de secours passe toujours le contrôle (images, clips de 3 à 10 s)
    for (int l = 0; l < static_cast<int>(s.lignes.size()); ++l) {
        const auto g = GabaritVisuel(s, l, "image", "omnis");
        const auto pb = VerifierPromptVisuel(g.prompt, "image");
        CHECK(pb.empty(), "gabarit image ligne %d : %s", l, pb.empty() ? "" : pb[0].c_str());
        dump.push_back({{"type", "image"}, {"prompt", g.prompt}});
    }
    for (int d = 3; d <= 10; ++d) {
        Script s2 = s;
        s2.lignes[1].t0 = 0, s2.lignes[1].t1 = d;
        const auto g = GabaritVisuel(s2, 1, "video", "omnis");
        const auto pb = VerifierPromptVisuel(g.prompt, "video");
        CHECK(pb.empty() && g.duree == d, "gabarit clip %d s : %s", d, pb.empty() ? "durée" : pb[0].c_str());
        dump.push_back({{"type", "video"}, {"prompt", g.prompt}, {"duree", d}});
    }
    for (const auto& [k, _] : VisuelsStyles()) {
        const auto g = GabaritVisuel(s, 2, "image", k);
        CHECK(StyleDuPromptVisuel(g.prompt) == k, "style %s pas recopié", k.c_str());
    }

    // 4) le circuit complet avec un faux cerveau
    {
        // a) le cerveau écrit juste : ses prompts sont gardés tels quels
        int appels = 0;
        const auto bon = [&](const std::string&, const std::string& u) {
            ++appels;
            CHECK(u.find("MOT POUR MOT") != std::string::npos && u.find("ligne 0") != std::string::npos, "consigne incomplète");
            nlohmann::json j = {{"visuels", nlohmann::json::array()}};
            for (const auto& [l, t] : ChoisirLignesVisuels(s, 2, 0)) j["visuels"].push_back({{"ligne", l}, {"type", t}, {"quoi", "OMNIS lit une note"}, {"prompt", kBonneImage}});
            return j.dump();
        };
        auto v = EcrireVisuels(s, "astuce", 2, 0, "omnis", "", bon);
        CHECK(v.size() == 2 && appels == 1, "cerveau juste : %zu visuels, %d appels", v.size(), appels);
        for (const auto& x : v) CHECK(x.origine == "cerveau", "origine %s", x.origine.c_str());

        // b) premier jet flou, réécrit juste au second appel
        appels = 0;
        const auto reecrit = [&](const std::string&, const std::string& u) -> std::string {
            ++appels;
            if (u.find("ne passe pas le contrôle") != std::string::npos) {
                CHECK(u.find("trop court") != std::string::npos, "les défauts ne sont pas donnés au cerveau");
                return nlohmann::json{{"visuels", {{{"ligne", 0}, {"type", "image"}, {"quoi", "x"}, {"prompt", kBonneImage}}}}}.dump();
            }
            return R"({"visuels": [{"ligne": 0, "type": "image", "quoi": "OMNIS surpris", "prompt": "a robot on a desk, 4k"}]})";
        };
        v = EcrireVisuels(s, "astuce", 1, 0, "omnis", "", reecrit);
        CHECK(v.size() == 1 && v[0].origine == "reecrit" && appels == 2, "réécriture : %zu visuels, %d appels", v.size(), appels);

        // c) cerveau absent ou illisible : le gabarit prend le relais, pour chaque ligne demandée
        v = EcrireVisuels(s, "astuce", 2, 1, "omnis", "", [](const std::string&, const std::string&) { return std::string("je ne sais pas"); });
        CHECK(v.size() == 3, "secours : %zu visuels", v.size());
        for (const auto& x : v) CHECK(x.origine == "gabarit" && VerifierPromptVisuel(x.prompt, x.type).empty(), "secours ligne %d invalide", x.ligne);

        // d) le cerveau répond sur une ligne non demandée : ignorée
        const auto faux = [](const std::string&, const std::string&) {
            return nlohmann::json{{"visuels", {{{"ligne", 5}, {"type", "image"}, {"quoi", "x"}, {"prompt", kBonneImage}}}}}.dump();
        };
        v = EcrireVisuels(s, "astuce", 1, 0, "omnis", "", faux);
        CHECK(v.size() == 1 && v[0].ligne == 0 && v[0].origine == "gabarit", "ligne non demandée acceptée");

        const auto j = VisuelsJson(EcrireVisuels(s, "astuce", 2, 1, "omnis", "", faux));
        CHECK(j.size() == 3 && j[0].value("par", "") == "omnis", "JSON de proposition");
        for (const auto& x : j) CHECK(x.value("type", "") != "video" || x.value("duree", 0) >= 3, "clip sans durée");
        for (const auto& x : j) CHECK(!x.value("recherche", std::string{}).empty() && x.value("source", "") == "genere", "gabarit sans recherche ni source");

        // e) source et mots de recherche : lus, nettoyés (rien d'autre que des mots anglais ne part sur Internet)
        const auto net = [](const std::string&, const std::string&) {
            return R"({"visuels": [{"ligne": 0, "type": "image", "quoi": "un ventilateur qui fume", "source": "internet", "recherche": "Computer FAN smoke!! <script> été http://x.y", "prompt": ")" +
                   std::string(kBonneImage) + R"("}]})";
        };
        v = EcrireVisuels(s, "astuce", 1, 0, "omnis", "", net);
        CHECK(v.size() == 1 && v[0].source == "internet" && v[0].recherche == "computer fan smoke script http", "recherche nettoyée : « %s »", v.empty() ? "" : v[0].recherche.c_str());
        CHECK(NettoyerRecherche("a b c d e f g h") == "", "mots d'une lettre gardés");
        CHECK(!RechercheDuPrompt(kBonneImage).empty(), "pas de recherche tirée du prompt");
        // sans « source » (ancien cerveau) : il génère lui-même, la recherche vient du prompt
        v = EcrireVisuels(s, "astuce", 1, 0, "omnis", "", bon);
        CHECK(v.size() == 1 && v[0].source == "genere" && !v[0].recherche.empty(), "valeurs par défaut");
    }

    if (argc > 1) std::ofstream(argv[1]) << dump.dump(1);
    if (fails) {
        std::printf("visuels : %d échec(s)\n", fails);
        return 1;
    }
    std::printf("visuels : tout est bon (%zu prompts de secours valides)\n", dump.size());
    return 0;
}
