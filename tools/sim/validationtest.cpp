// Tes réponses depuis le launcher d'OMNIS (src/modules/Validations.hpp) : ce qui attend, la réponse écrite dans le pont,
// la page de conversation. Omnis Diffusion lit ces fichiers avec electron/pont.cjs (test : tools/diffusion/test/feux.test.cjs).
// g++ -std=c++20 -I src -I <nlohmann/single_include> tools/sim/validationtest.cpp -o validationtest && ./validationtest
#include "modules/Validations.hpp"

#include <cstdio>
#include <fstream>

namespace fs = std::filesystem;
using namespace companion;

static int fails = 0;
static void check(bool c, const char* m) { std::printf("%s %s\n", c ? "ok   " : "ÉCHEC", m); if (!c) ++fails; }

int main() {
    const fs::path pont = fs::temp_directory_path() / "validationtest-pont";
    fs::remove_all(pont); fs::create_directories(pont);

    check(validations::Lire(pont).empty(), "pas de validations.json : rien n'attend");
    { std::ofstream(pont / "validations.json") << "{ pas du json"; }
    check(validations::Lire(pont).empty(), "validations.json illisible : rien n'attend (pas de plantage)");
    {
        std::ofstream(pont / "validations.json") << R"({"schema":"omnis-pont/1","maj":1,"attente":[
            {"id":"20261210-troll-0201","titre":"Mon ventilateur me déteste","etape":"generation","depuis":100},
            {"id":"../evil","titre":"x","etape":"script","depuis":1},
            {"id":"20261210-troll-0202","titre":"Deux","etape":"inconnue","depuis":1},
            {"id":"20261210-troll-0203","titre":"Trois","etape":"publication","depuis":200}]})";
    }
    auto l = validations::Lire(pont);
    check(l.size() == 2 && l[0].id == "20261210-troll-0201" && l[0].titre == "Mon ventilateur me déteste" && l[1].etape == "publication",
          "Lire : garde les entrées valides, écarte un id dangereux et une étape inconnue");

    check(!validations::Repondre(pont, "../evil", "script", "ok", 1), "Repondre refuse un id dangereux");
    check(!validations::Repondre(pont, "20261210-troll-0201", "visuels2", "ok", 1), "Repondre refuse une étape inconnue");
    check(!validations::Repondre(pont, "20261210-troll-0201", "generation", "peut-etre", 1), "Repondre refuse une réponse inconnue");
    check(!validations::Repondre(pont, "20261210-troll-0203", "publication", "sans", 1), "« sans » refusé pour la publication");
    check(validations::Repondre(pont, "20261210-troll-0201", "generation", "sans", 42), "« sans » accepté pour l'envoi chez Google");

    const auto f = validations::FichierReponse(pont, "20261210-troll-0201", "generation");
    check(f == pont / "reponses" / "20261210-troll-0201__generation.json" && fs::exists(f), "réponse écrite dans pont/reponses/<id>__<etape>.json");
    nlohmann::json j; { std::ifstream in(f); j = nlohmann::json::parse(in, nullptr, false); }
    check(!j.is_discarded() && j.value("schema", "") == "omnis-pont/1" && j.value("id", "") == "20261210-troll-0201" && j.value("etape", "") == "generation"
          && j.value("rep", "") == "sans" && j.value("par", "") == "launcher" && j.value("le", 0) == 42, "contenu de la réponse (schéma du pont)");
    check(!fs::exists(fs::path(f.string() + ".tmp")), "écrite d'un coup (pas de fichier temporaire laissé)");

    l = validations::Lire(pont);
    check(l.size() == 1 && l[0].id == "20261210-troll-0203", "déjà répondu : n'est plus proposé, même avant qu'Omnis Diffusion le lise");

    check(validations::Conversation(pont, "20261210-troll-0201").empty(), "pas encore de conversation : rien à ouvrir");
    fs::create_directories(pont / "conversations");
    { std::ofstream(pont / "conversations" / "20261210-troll-0201.html") << "<!DOCTYPE html>"; }
    check(validations::Conversation(pont, "20261210-troll-0201") == pont / "conversations" / "20261210-troll-0201.html", "conversation trouvée");
    check(validations::Conversation(pont, "../../x").empty(), "conversation : id dangereux refusé");

    check(std::string(validations::Question("publication")).size() > 5 && std::string(validations::Question("generation")).find("Google") != std::string::npos,
          "questions en français pour chaque étape");

    fs::remove_all(pont);
    std::printf(fails ? "validations : %d échec(s)\n" : "validations : tout est bon\n", fails);
    return fails ? 1 : 0;
}
