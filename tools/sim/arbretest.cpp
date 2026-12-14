// Test et entraînement de l'arborescence vidéo d'OMNIS (src/core/Arbre.hpp, assets/arbre/video.json).
//   g++ -std=c++20 -I src -I <nlohmann>/single_include tools/sim/arbretest.cpp -o arbretest && ./arbretest [assets/arbre/video.json]
// 1) vérifie le moteur (conditions, faits posés, sauts, trous, greffes refusées ou gardées) ;
// 2) « entraînement » : fait passer des milliers de situations tirées au hasard (format, voix, musique, clé Gemini,
//    bilan, retard…) dans l'arbre et compte les trous par nœud. Un arbre prêt n'en a aucun ; sinon il les liste,
//    exactement comme OMNIS les déposerait dans le pont pour que Claude les comble.
#include "core/ArbreVivant.hpp"

#include <cstdio>
#include <set>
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
        if (pick(2)) f["visuels_internet"] = "oui";
        if (pick(3)) f["videos_internet"] = "oui";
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

    // --- skill tree vivant (src/core/ArbreVivant.hpp) ---
    const std::filesystem::path dossier = std::filesystem::path(chemin).parent_path();
    Arbre t = LoadArbreDossier(dossier);
    std::printf("skill tree : %zu compétences chargées\n", t.noeuds.size());
    CHECK(t.noeuds.size() >= 40 && t.Noeud("video_ia") && t.Noeud("accroche_art") && t.Noeud("cockpit"));
    for (const auto& n : t.noeuds) {
        if (!n.parent.empty() && !t.Noeud(n.parent)) std::printf("parent inconnu : %s -> %s\n", n.id.c_str(), n.parent.c_str()), ++fails;
        for (const auto& q : n.pour) CHECK(t.Noeud(q) && !t.Noeud(q)->regles.empty());
    }
    CHECK(ArbreNoeudPour(t, "Comment faire un bon hook ?", "x") == "accroche_art");
    CHECK(ArbreNoeudPour(t, "la parallaxe 2.5D", "x") == "parallaxe");
    CHECK(ArbreNoeudPour(t, "rien à voir", "x") == "x");

    // apprendre sur le tas : gardé, rangé, dédoublonné, borné, liens refusés
    nlohmann::json m = ArbreMemoireVide();
    CHECK(ArbreApprendre(m, &t, "accroche_art", "Sur ma chaîne, les accroches qui montrent le résultat font 2 fois plus de vues.", "labo", 1));
    CHECK(!ArbreApprendre(m, &t, "accroche_art", "sur ma chaîne, les accroches qui montrent le résultat font 2 fois plus de vues.", "labo", 2));
    CHECK(!ArbreApprendre(m, &t, "accroche_art", "voir https://exemple.fr pour la suite des idées", "x", 2));
    CHECK(!ArbreApprendre(m, &t, "inconnu", "une leçon assez longue pour passer", "x", 2));
    for (int i = 0; i < 20; ++i) ArbreApprendre(m, &t, "accroche_art", "Leçon numéro " + std::to_string(i) + " apprise en vidéo", "bilan", 10 + i);
    int nAcc = 0;
    for (const auto& x : m["savoirs"]) nAcc += x["noeud"] == "accroche_art";
    CHECK(nAcc == static_cast<int>(kSavoirsParNoeud));
    CHECK(m["savoirs"].back()["texte"] == "Leçon numéro 19 apprise en vidéo");
    auto pv = Parcourir(t, {{"format", "troll"}, {"duree", "15"}, {"nb_lignes", "4"}});
    const std::string sv = ArbreSavoirDuParcours(t, pv, {"accroche"}, 4000);
    CHECK(sv.find("Leçon numéro 19") != std::string::npos && sv.find("Leçon numéro 19") < sv.find("Accroches] L'accroche est vue"));
    CHECK(ArbreSavoirPour(t, "un bon hook", 2000).find("Leçon numéro 19") != std::string::npos);
    {   // savoir des visuels : à tour de rôle, une ligne par compétence, pour que toutes soient lues dans un petit budget
        const std::string sv2 = ArbreSavoirDuParcours(t, pv, {"visuels"}, 1400);
        std::set<std::string> titres;
        for (std::size_t i = sv2.find("- ["); i != std::string::npos; i = sv2.find("- [", i + 1)) titres.insert(sv2.substr(i, sv2.find(']', i) - i));
        std::printf("savoir « visuels » en 1400 caractères : %zu compétences\n", titres.size());
        CHECK(sv2.size() <= 1400 && titres.size() >= 6);
    }

    // la mémoire se recharge à l'identique sur un arbre neuf
    Arbre t2 = LoadArbreDossier(dossier);
    nlohmann::json m2 = m;
    ArbreAppliquer(t2, m2);
    CHECK(t2.Noeud("accroche_art")->savoir.size() == t.Noeud("accroche_art")->savoir.size());

    // stats -> doute : la règle par défaut de « publier » rate 6 fois sur 7 -> ignorée -> trou -> Claude
    const ArbreFaits pubF{{"format", "troll"}, {"duree", "15"}, {"nb_lignes", "4"}};
    pv = Parcourir(t2, pubF);
    std::string siPub = "?";
    for (const auto& e : pv.etapes)
        if (e.noeud == "publier") siPub = e.si;
    CHECK(siPub.empty());  // pas de voix, pas d'images IA : la règle par défaut
    const auto pj = ParcoursJson(pv);
    for (int i = 0; i < 7; ++i) CHECK(ArbreNoterVideo(m2, "v" + std::to_string(i), pj["etapes"], i == 0 ? "moyenne" : "mauvaise"));
    CHECK(!ArbreNoterVideo(m2, "v1", pj["etapes"], "mauvaise"));  // une vidéo ne compte qu'une fois
    auto ch = ArbreAdapter(t2, m2, 100);
    bool douteBilan = false, doutePub = false;
    for (const auto& c : ch) douteBilan |= c.find("Après la sortie") != std::string::npos, doutePub |= c.find("Comment publier") != std::string::npos;
    CHECK(doutePub && douteBilan);
    pv = Parcourir(t2, pubF);
    bool trouPub = false;
    for (const auto& x : pv.trous) trouPub |= x.noeud == "publier";
    CHECK(trouPub);
    CHECK(ArbreAdapter(t2, m2, 101).empty());  // déjà en doute : rien de neuf
    Arbre t3 = LoadArbreDossier(dossier);
    ArbreAppliquer(t3, m2);  // le doute survit au rechargement
    CHECK(!Parcourir(t3, pubF).trous.empty());

    // greffe confirmée après 5 vidéos qui marchent
    nlohmann::json m3 = ArbreMemoireVide();
    m3["greffes"].push_back({{"noeud", "format"}, {"regle", {{"si", "format = unboxing"}, {"alors", "Unboxing : l'objet visible dès l'image 1, 15 à 30 s."}}}});
    Arbre t4 = LoadArbreDossier(dossier);
    ArbreAppliquer(t4, m3);
    const auto pu = ParcoursJson(Parcourir(t4, {{"format", "unboxing"}, {"duree", "20"}, {"nb_lignes", "5"}}));
    for (int i = 0; i < 5; ++i) ArbreNoterVideo(m3, "u" + std::to_string(i), pu["etapes"], i < 3 ? "bonne" : "moyenne");
    bool confirme = false;
    for (const auto& c : ArbreAdapter(t4, m3, 5)) confirme |= c.find("Unboxing") != std::string::npos && c.find("marche") != std::string::npos;
    CHECK(confirme);

    // import d'un arbre écrit ailleurs : compétences vérifiées, enfant après parent, greffe vérifiée
    const nlohmann::json doc = nlohmann::json::parse(R"({"par": "gemini", "noeuds": [
        {"id": "lumiere_led", "parent": "eclairage", "titre": "LED RGB", "savoir": ["Une LED RGB en contre-jour détache le sujet du fond."]},
        {"id": "eclairage", "parent": "art_visuel", "titre": "Éclairage", "mots": ["éclairage"], "pour": ["visuels", "inconnu"], "savoir": ["Une source principale, une de remplissage, un contre-jour."]},
        {"id": "Mauvais ID", "titre": "x", "savoir": ["un savoir suffisant ici"]},
        {"id": "spam", "titre": "Lien", "savoir": ["va voir https://exemple.fr tout de suite"]},
        {"id": "cockpit", "titre": "doublon", "savoir": ["un savoir suffisant ici"]}],
      "greffes": [
        {"noeud": "visuels", "regle": {"si": "format = pov et pas visuels_internet", "alors": "POV sans Internet : photo du créateur + parallaxe légère, texte par-dessus."}},
        {"noeud": "visuels", "regle": {"si": "", "alors": "masque tout le nœud"}}]})");
    Arbre t5 = LoadArbreDossier(dossier);
    nlohmann::json m5 = ArbreMemoireVide();
    std::vector<std::string> refus;
    CHECK(ArbreImporter(t5, m5, doc, "gemini", "test.json", 1, refus) == 3);
    CHECK(refus.size() == 4);
    CHECK(t5.Noeud("lumiere_led") && t5.Noeud("lumiere_led")->parent == "eclairage" && t5.Noeud("eclairage")->pour.size() == 1);
    CHECK(ArbreNoeudPour(t5, "quel éclairage ?", "") == "eclairage");
    Arbre t6 = LoadArbreDossier(dossier);
    ArbreAppliquer(t6, m5);  // l'import est gardé dans la mémoire
    CHECK(t6.Noeud("lumiere_led") && Parcourir(t6, {{"format", "pov"}, {"duree", "12"}, {"nb_lignes", "3"}}).etapes.size() > 5);
    bool greffeGemini = false;
    for (const auto& e : Parcourir(t6, {{"format", "pov"}, {"duree", "12"}, {"nb_lignes", "3"}}).etapes) greffeGemini |= e.par == "gemini";
    CHECK(greffeGemini);

    // OMNIS comble seul un trou, par analogie, puis le trou disparaît
    Arbre t7 = LoadArbreDossier(dossier);
    nlohmann::json m7 = ArbreMemoireVide();
    const ArbreFaits fu{{"format", "unboxing"}, {"duree", "20"}, {"nb_lignes", "5"}};
    auto p7 = Parcourir(t7, fu);
    CHECK(p7.trous.size() == 1);
    CHECK(ArbreCombler(t7, m7, p7.trous[0], 1).empty());
    p7 = Parcourir(t7, fu);
    CHECK(p7.trous.empty());
    bool parOmnis = false;
    for (const auto& e : p7.etapes) parOmnis |= e.par == "omnis" && e.decision.find("par analogie") != std::string::npos;
    CHECK(parOmnis);
    Arbre t8 = LoadArbreDossier(dossier);
    ArbreAppliquer(t8, m7);  // gardé dans sa mémoire
    CHECK(Parcourir(t8, fu).trous.empty());

    // niveaux : une compétence qui sert et apprend monte
    const auto etat = ArbreEtat(t2, m2);
    int nivAcc = -1, nivParallaxe = -1;
    for (const auto& n : etat["noeuds"]) {
        if (n["id"] == "accroche_art") nivAcc = n["niveau"];
        if (n["id"] == "parallaxe") nivParallaxe = n["niveau"];
    }
    std::printf("niveaux : accroches %d, parallaxe %d, moyen %.1f, %d savoirs appris\n", nivAcc, nivParallaxe, etat["niveau_moyen"].get<double>(), etat["appris"].get<int>());
    CHECK(nivAcc > nivParallaxe && nivParallaxe <= 1);

    std::printf(fails ? "%d échec(s)\n" : "arbre : tout est bon\n", fails);
    return fails ? 1 : 0;
}
