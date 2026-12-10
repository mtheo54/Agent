// Test et entraînement de l'arborescence vidéo d'OMNIS (src/core/Arbre.hpp, assets/arbre/video.json).
//   g++ -std=c++20 -I src -I <nlohmann>/single_include tools/sim/arbretest.cpp -o arbretest && ./arbretest [assets/arbre/video.json]
// 1) vérifie le moteur (conditions, faits posés, sauts, trous, greffes refusées ou gardées) ;
// 2) « entraînement » : fait passer des milliers de situations tirées au hasard (format, voix, musique, clé Gemini,
//    bilan, retard…) dans l'arbre et compte les trous par nœud. Un arbre prêt n'en a aucun ; sinon il les liste,
//    exactement comme OMNIS les déposerait dans le pont pour que Claude les comble.
#include "core/Arbre.hpp"

#include <cstdio>
#include <random>

using namespace companion;

static int fails = 0;
#define CHECK(c)                                                    \
    do {                                                            \
        if (!(c)) {                                                 \
            std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c);     \
            ++fails;                                                \
        }                                                           \
    } while (0)

// Boucle avec Omnis Diffusion (utilisée par tools/diffusion/test/arbre.test.cjs) :
//   arbretest trous <arbre.json> <pont>   -> parcourt une situation sans règle et dépose ses trous comme OMNIS
//   arbretest greffes <arbre.json> <pont> -> relit les greffes de Claude, les vérifie, reparcourt : 0 trou attendu
static int Boucle(const std::string& mode, const std::string& chemin, const std::filesystem::path& pont) {
    namespace fs = std::filesystem;
    Arbre a = LoadArbre(chemin);
    if (a.Empty()) return 2;
    const ArbreFaits faits{{"format", "unboxing"}, {"voix", "omnis"}, {"duree", "24"}, {"nb_lignes", "5"}, {"jours_sans_post", "0"}};
    const fs::path tdir = pont / "arbre" / "trous", gdir = pont / "arbre" / "greffes";
    fs::create_directories(tdir);
    if (mode == "trous") {
        const auto p = Parcourir(a, faits);
        for (const auto& t : p.trous) std::ofstream(tdir / (TrouId(t) + ".json")) << TrouJson(t, 1700000000).dump(1);
        std::printf("%zu trou(s) déposé(s)\n", p.trous.size());
        return p.trous.empty() ? 3 : 0;
    }
    nlohmann::json appris{{"greffes", nlohmann::json::array()}};
    for (const auto& e : fs::directory_iterator(gdir)) {
        std::ifstream in(e.path());
        const auto g = nlohmann::json::parse(in, nullptr, false);
        if (g.is_discarded() || g.value("etat", std::string{}) != "proposee") continue;
        ArbreRegle r = RegleDeJson(g.value("regle", nlohmann::json::object()));
        const std::string pb = VerifierGreffe(a, g.value("noeud", std::string{}), r);
        std::printf("greffe %s : %s\n", g.value("id", std::string{}).c_str(), pb.empty() ? "gardée" : pb.c_str());
        if (pb.empty()) appris["greffes"].push_back({{"noeud", g["noeud"]}, {"regle", g["regle"]}});
    }
    const int n = GrefferArbre(a, appris);
    const auto p = Parcourir(a, faits);
    std::printf("%d greffe(s), %zu trou(s) après\n", n, p.trous.size());
    return n > 0 && p.trous.empty() ? 0 : 4;
}

int main(int argc, char** argv) {
    if (argc == 4 && (std::string(argv[1]) == "trous" || std::string(argv[1]) == "greffes")) return Boucle(argv[1], argv[2], argv[3]);
    // --- moteur ---
    CHECK(Evaluer("", {}));
    CHECK(Evaluer("a = b", {{"a", "b"}}));
    CHECK(!Evaluer("a = b", {{"a", "c"}}));
    CHECK(Evaluer("n >= 2 et x", {{"n", "3"}, {"x", "oui"}}));
    CHECK(!Evaluer("n >= 2 et x", {{"n", "3"}, {"x", "non"}}));
    CHECK(Evaluer("pas x", {}));
    CHECK(!Evaluer("n < 2", {}));  // fait inconnu : faux
    CHECK(Evaluer("n != 2", {{"n", "2.5"}}));
    CHECK(!Evaluer("f > 2", {{"f", "abc"}}));
    CHECK(ConditionValide("format = troll et duree >= 12"));
    CHECK(!ConditionValide("Format = troll"));
    CHECK(!ConditionValide("= troll"));

    const std::string chemin = argc > 1 ? argv[1] : "assets/arbre/video.json";
    Arbre a = LoadArbre(chemin);
    CHECK(!a.Empty());
    if (a.Empty()) {
        std::printf("arbre illisible : %s\n", chemin.c_str());
        return 1;
    }
    // Toutes les règles d'origine sont lisibles, tous les sauts mènent quelque part.
    for (const auto& n : a.noeuds) {
        CHECK(n.suivant.empty() || n.suivant == "fin" || a.Noeud(n.suivant));
        for (const auto& r : n.regles) {
            if (!ConditionValide(r.si)) std::printf("condition illisible dans %s : %s\n", n.id.c_str(), r.si.c_str()), ++fails;
            CHECK(r.aller.empty() || r.aller == "fin" || a.Noeud(r.aller));
        }
    }

    // Parcours typique : tuto, voix d'OMNIS, pas de clé Gemini.
    auto p = Parcourir(a, {{"format", "tuto-logiciel"}, {"voix", "omnis"}, {"duree", "28"}, {"nb_lignes", "6"}, {"jours_sans_post", "0"}});
    CHECK(p.fin);
    CHECK(p.trous.empty());
    CHECK(p.faits["besoin"] == "tournage");
    CHECK(p.faits["etiquette_ia"] == "oui");
    CHECK(p.etapes.size() >= 10);
    // Le Cockpit arrête tout quand 4 vidéos attendent.
    p = Parcourir(a, {{"en_attente", "4"}});
    CHECK(p.fin && p.etapes.size() == 1 && p.faits["verdict"] == "attendre");
    // Format inconnu : un trou au nœud format, et le parcours continue.
    p = Parcourir(a, {{"format", "unboxing"}, {"voix", "omnis"}, {"duree", "20"}, {"nb_lignes", "5"}});
    CHECK(p.trous.size() == 1 && p.trous[0].noeud == "format");
    CHECK(p.trous[0].faits.at("format") == "unboxing");
    CHECK(p.fin);
    const std::string id1 = TrouId(p.trous[0]);
    CHECK(id1 == TrouId(Parcourir(a, {{"format", "unboxing"}, {"voix", "omnis"}, {"duree", "20"}, {"nb_lignes", "5"}}).trous[0]));

    // Greffes : refusées si dangereuses, gardées (et prioritaires) sinon.
    CHECK(!VerifierGreffe(a, "nope", {"x", "assez long texte", "", {}, ""}).empty());
    CHECK(!VerifierGreffe(a, "format", {"", "assez long texte", "", {}, ""}).empty());
    CHECK(!VerifierGreffe(a, "format", {"format = unboxing", "court", "", {}, ""}).empty());
    CHECK(!VerifierGreffe(a, "format", {"format = unboxing", "assez long texte", "format", {}, ""}).empty());
    CHECK(!VerifierGreffe(a, "format", {"format = unboxing", "voir https://x.y pour la suite", "", {}, ""}).empty());
    CHECK(!VerifierGreffe(a, "format", {"format = troll", "déjà une règle pour ça", "", {}, ""}).empty());
    nlohmann::json appris{{"greffes", nlohmann::json::array({
        {{"noeud", "format"}, {"regle", {{"si", "format = unboxing"}, {"alors", "Unboxing : l'objet visible dès l'image 1, 15 à 30 s."}, {"pose", {{"duree_cible", "22"}}}}}},
        {{"noeud", "format"}, {"regle", {{"si", ""}, {"alors", "règle sans condition, refusée"}}}},
    })}};
    CHECK(GrefferArbre(a, appris) == 1);
    p = Parcourir(a, {{"format", "unboxing"}, {"voix", "omnis"}, {"duree", "20"}, {"nb_lignes", "5"}});
    CHECK(p.trous.empty());
    CHECK(p.faits["duree_cible"] == "22");
    bool parClaude = false;
    for (const auto& e : p.etapes) parClaude |= e.par == "claude";
    CHECK(parClaude);

    // --- entraînement : situations au hasard, trous comptés par nœud ---
    a = LoadArbre(chemin);
    const char* formats[] = {"tech-lol", "tuto-logiciel", "troll", "histoire", "serie", "top", "mythe-vrai", "reponse-commentaire", "pov"};
    const char* voix[] = {"omnis", "createur", ""};
    const char* bilans[] = {"bonne", "moyenne", "mauvaise", ""};
    std::mt19937 rng(42);
    std::map<std::string, int> trous;
    std::map<std::string, ArbreTrou> exemple;
    int parcours = 0, finis = 0;
    for (int i = 0; i < 5000; ++i) {
        ArbreFaits f;
        auto pick = [&](int n) { return static_cast<int>(rng() % static_cast<unsigned>(n)); };
        f["format"] = formats[pick(9)];
        if (const char* v = voix[pick(3)]; *v) f["voix"] = v;
        if (const char* b = bilans[pick(4)]; *b) f["dernier_bilan"] = b;
        f["duree"] = std::to_string(5 + pick(70));
        f["nb_lignes"] = std::to_string(1 + pick(12));
        f["jours_sans_post"] = std::to_string(pick(4));
        f["en_attente"] = std::to_string(pick(5));
        f["publiees_aujourdhui"] = std::to_string(pick(3));
        if (pick(2)) f["musique"] = "oui", f["bpm"] = std::to_string(50 + pick(120));
        if (pick(2)) f["cle_gemini"] = "oui";
        if (pick(5) == 0) f["demande_spectateur"] = "oui";
        if (pick(6) == 0) f["serie_en_cours"] = "oui";
        if (pick(3) == 0) f["dernier_format"] = formats[pick(9)];
        const auto r = Parcourir(a, f);
        ++parcours;
        finis += r.fin;
        for (const auto& t : r.trous) {
            ++trous[t.noeud];
            exemple.emplace(t.noeud, t);
        }
    }
    std::printf("entraînement : %d situations, %d arrivées au bout\n", parcours, finis);
    if (trous.empty()) std::printf("aucun trou : chaque situation tirée a une décision à chaque nœud\n");
    for (const auto& [n, c] : trous) {
        std::printf("TROU %-10s %5d fois, ex. faits :", n.c_str(), c);
        for (const auto& [k, v] : exemple[n].faits) std::printf(" %s=%s", k.c_str(), v.c_str());
        std::printf("\n");
    }
    CHECK(finis == parcours);
    CHECK(trous.empty());

    std::printf(fails ? "%d échec(s)\n" : "arbre : tout est bon\n", fails);
    return fails ? 1 : 0;
}
