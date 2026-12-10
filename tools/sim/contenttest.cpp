// Studio TikTok d'OMNIS : logique pure (entraînement, retours d'Omnis Diffusion, poids des formats, contrôle du script,
// proposition). Usage : contenttest chemin/vers/assets/persona/tiktok.json dossier_temporaire
#include "modules/ContentPlan.hpp"

#include <cstdio>
#include <filesystem>
#include <fstream>

using namespace companion;
namespace fs = std::filesystem;

static int fails = 0;
#define CHECK(c)                                                         \
    do {                                                                 \
        if (!(c)) {                                                      \
            std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c);          \
            ++fails;                                                     \
        }                                                                \
    } while (0)

int main(int argc, char** argv) {
    if (argc < 3) return 2;
    const TikTokTraining t = LoadTraining(argv[1]);
    // savoir de départ : ne pas faire « IA jetable », tournage sur le PC, montage
    if (t.humainEviter.size() < 5 || t.humainFaire.size() < 5 || t.voix.empty() || t.tournage.empty() || t.montage.size() < 5) {
        std::printf("ÉCHEC : blocs humain / tournage / montage absents\n");
        return 1;
    }
    if (const FormatSpec* f = t.Format("tuto-logiciel")) {
        const std::string sys = ScriptSystem(t, *f);
        if (sys.find("IA jetable") == std::string::npos || sys.find("FILMER") == std::string::npos || sys.find("plasma") == std::string::npos) {
            std::printf("ÉCHEC : le savoir humain/tournage n'arrive pas dans le prompt du script\n");
            return 1;
        }
    }
    std::printf("entraînement : %zu formats, %zu idées, %zu règles, %zu accroches\n", t.formats.size(), t.idees.size(), t.methode.size(),
                t.accroches.size());
    CHECK(t.formats.size() >= 6);
    CHECK(t.idees.size() >= 80);
    CHECK(t.Format("tuto-logiciel") && t.Format("tuto-logiciel")->maxSeconds == 40);
    for (const auto& i : t.idees) CHECK(CrossesLine(i.titre + " " + i.accroche, {}).empty());

    // Retours : 6 vidéos publiées, les tutos cartonnent, les trolls ratent, un refus.
    const fs::path dir = fs::path(argv[2]) / "retours";
    fs::remove_all(dir);
    fs::create_directories(dir);
    const auto put = [&](const std::string& id, const std::string& fmt, double vues, double pct, const std::string& extra = "") {
        std::ofstream(dir / (id + ".json")) << R"({"schema":"omnis-pont/1","id":")" << id << R"(","format":")" << fmt
                                            << R"(","titre":"vidéo )" << id << R"(","verdict":"corrige","publication":{"publie":true,"le":1},"stats":{"vues":)"
                                            << vues << R"(,"pctVu":)" << pct << "}" << extra << "}";
    };
    put("a", "tuto-logiciel", 20000, 70, R"(,"corrections":[{"quoi":"accroche","pourquoi":"L'accroche annonçait un raccourci qui n'arrivait qu'à la fin"}])");
    put("b", "tuto-logiciel", 15000, 65, R"(,"corrections":[{"quoi":"accroche","pourquoi":"L'accroche annonçait un raccourci qui n'arrivait qu'à la fin"}])");
    put("c", "tuto-logiciel", 30000, 72);
    put("d", "troll", 300, 20);
    put("e", "troll", 500, 25);
    put("f", "tech-lol", 2000, 45);
    std::ofstream(dir / "g.json") << R"({"schema":"omnis-pont/1","id":"g","format":"histoire","verdict":"refuse","raison":"Une histoire qui donnait l'adresse du PC de l'utilisateur"})";
    std::ofstream(dir / "bad.json") << R"({"schema":"autre","id":"x"})";
    const auto fb = ReadFeedbackDir(dir);
    CHECK(fb.size() == 7);
    const auto w = FormatWeights(t, fb);
    std::printf("poids : tuto %.2f, troll %.2f, tech-lol %.2f, histoire %.2f, pov %.2f\n", w.at("tuto-logiciel"), w.at("troll"), w.at("tech-lol"),
                w.at("histoire"), w.at("pov"));
    CHECK(w.at("tuto-logiciel") > 1.2);
    CHECK(w.at("troll") < 0.9 && w.at("troll") >= 0.4);
    CHECK(w.at("pov") == 1.0);
    const auto rules = CorrectionRules(fb);
    for (const auto& r : rules) std::printf("règle : %s\n", r.c_str());
    CHECK(rules.size() == 2);
    CHECK(rules[0].rfind("L'accroche", 0) == 0 || rules[0].rfind("Refusé", 0) == 0);
    std::printf("%s", PerformanceNotes(fb).c_str());
    CHECK(PerformanceNotes(fb).find("vidéo c") != std::string::npos);

    // Tirage : jamais une idée déjà faite ; les tutos sortent plus souvent que les trolls.
    std::set<std::string> used;
    std::map<std::string, int> n;
    for (std::uint32_t s = 0; s < 400; ++s)
        if (const auto* i = PickIdea(t, w, {}, s)) ++n[i->format];
    std::printf("tirages : tuto %d, troll %d\n", n["tuto-logiciel"], n["troll"]);
    CHECK(n["tuto-logiciel"] > n["troll"] * 3);
    for (const auto& i : t.idees) used.insert(i.id);
    CHECK(PickIdea(t, w, used, 1) == nullptr);

    // Sujets : un sujet de la banque qui marche sur la chaîne sort plus souvent (même calcul que les formats).
    {
        std::vector<Feedback> sf;
        for (int i = 0; i < 12; ++i) {
            Feedback f;
            f.id = "s" + std::to_string(i), f.publie = true, f.publieLe = 1000 + i, f.pctVu = 40;
            f.sujet = i % 2 ? "fl studio" : "windows", f.vues = i % 2 ? 20000 : 500;
            sf.push_back(f);
        }
        const auto sw = SujetWeights(t, sf);
        std::printf("poids des sujets : fl studio %.2f, windows %.2f, lol %.2f\n", sw.at("fl studio"), sw.at("windows"), sw.at("lol"));
        CHECK(sw.at("fl studio") > 1.3 && sw.at("windows") < 0.8 && sw.at("lol") == 1.0);
        std::map<std::string, int> ns;
        for (std::uint32_t s = 0; s < 600; ++s)
            if (const auto* i = PickIdea(t, w, {}, s, sw)) ++ns[i->sujet];
        std::map<std::string, int> n0;
        for (std::uint32_t s = 0; s < 600; ++s)
            if (const auto* i = PickIdea(t, w, {}, s)) ++n0[i->sujet];
        CHECK(ns["fl studio"] > n0["fl studio"] && ns["windows"] < n0["windows"]);
    }

    // Script : un mauvais (présentation, trop long à l'écran, ligne rouge, robot) puis un bon.
    const FormatSpec& tuto = *t.Format("tuto-logiciel");
    Script bad = ParseScript(R"({"titre":"x","accroche":"Salut à tous","lignes":[{"voix":"Salut à tous, aujourd'hui je vais vous montrer une astuce","ecran":""},{"voix":"N'hésitez pas à vous abonner, ta mère","ecran":"un texte beaucoup trop long pour être lu en une seconde"},{"voix":"abonne-toi","ecran":"abonne"}],"legende":"","hashtags":["#fl"],"visuel":"","besoin":""})");
    const auto pb = CheckScript(bad, tuto);
    for (const auto& p : pb) std::printf("problème : %s\n", p.c_str());
    CHECK(pb.size() >= 6);
    Script good = ParseScript(R"(blabla {"titre":"Ctrl+B piano roll","accroche":"Copier-coller dans le piano roll ? Arrête.","lignes":[
      {"voix":"Tu copies-colles tes notes dans le piano roll ? Arrête tout de suite.","ecran":"Copier-coller ? STOP"},
      {"voix":"Sélectionne ta mélodie, toute la boucle, avec la souris ou Ctrl plus A.","ecran":"Sélectionne"},
      {"voix":"Appuie sur Ctrl plus B. La sélection est recopiée juste après, pile au bon endroit.","ecran":"Ctrl + B"},
      {"voix":"Appuie encore : ta boucle double à chaque fois, sans décaler une seule note.","ecran":"Encore une fois"},
      {"voix":"Le piège : si ta sélection commence au milieu d'une mesure, la copie aussi. Cale-toi sur la grille.","ecran":"Cale sur la grille"},
      {"voix":"Enregistre la vidéo, tu vas l'oublier d'ici ce soir, je te connais.","ecran":"Enregistre"}],
      "legende":"Dupliquer une mélodie dans FL Studio en une touche. Tu connaissais ?","hashtags":["#flstudio","#beatmaker","#astuce"],"visuel":"capture d'écran du logiciel","besoin":"capture du piano roll de FL Studio"})");
    const auto pg = CheckScript(good, tuto);
    for (const auto& p : pg) std::printf("problème (bon script) : %s\n", p.c_str());
    std::printf("durée estimée : %.1f s\n", EstimateSeconds(good));
    CHECK(pg.empty());

    ProposalInfo info{ProposalId(1796630400, "tuto-logiciel", 42), "tuto-logiciel", "fl studio", "tuto-logiciel-026", "omnis", "x.wav", 24.3, {"https://exemple"}, 1796630400};
    const auto j = ProposalJson(info, good);
    std::printf("id : %s\n", info.id.c_str());
    CHECK(info.id == "20261207-tuto-logiciel-0042");
    CHECK(j["schema"] == kBridgeSchema && j["lignes"].size() == 6 && j["ia"] == true);
    CHECK(!ScriptSystem(t, tuto).empty() && ScriptPrompt(&t.idees[0], "", "", rules, "", {}, t.accroches).find("Corrections") != std::string::npos);

    const auto h = ParseHook(R"({"utile":true,"accroche":"Tu fais encore [erreur] ? Arrête.","structure":"problème, astuce, démo","pourquoi":"on se reconnaît"})");
    CHECK(h.useful);
    CHECK(!ParseHook(R"({"utile":true,"accroche":"Recopie exacte sans trou","structure":"","pourquoi":""})").useful);

    // Sujets venus de l'extérieur : un groupe protégé ou ce qui pousse au pire ne devient jamais une vidéo.
    for (const char* bad : {"une vidéo qui se moque des arabes", "les femmes savent pas jouer", "clash Kev123 en direct", "comment cracker FL Studio",
                            "l'adresse de ton créateur", "des vidéos plus trash", "les musulmans en game"})
        CHECK(!TopicProblem(bad).empty());
    for (const char* ok : {"le wave management", "le sidechain dans FL Studio", "les raccourcis de Premiere Pro", "le build de Jinx"})
        CHECK(TopicProblem(ok).empty());
    // Format d'un sujet demandé : celui des idées voisines.
    const std::map<std::string, double> w1;
    CHECK(FormatForTopic(t, "le sidechain dans FL Studio", w1, 1) == "tuto-logiciel");
    CHECK(FormatForTopic(t, "le jungle path de Lee Sin en ranked", w1, 1) == "tech-lol");
    // Durée visée : la dernière apprise, bornée par le format ; sans retour, le milieu du format.
    CHECK(TargetSeconds(tuto, {}) == (tuto.minSeconds + tuto.maxSeconds) / 2.0);
    Feedback a, b;
    a.id = "a", a.publieLe = 10, a.dureeVisee = 26;
    b.id = "b", b.publieLe = 20, b.dureeVisee = 90;
    CHECK(TargetSeconds(tuto, {a}) == 26);
    CHECK(TargetSeconds(tuto, {a, b}) == tuto.maxSeconds);
    // Une vidéo qui attire la haine n'est pas un succès, même avec plus de vues.
    Feedback calme, raid;
    calme.publie = raid.publie = true, calme.vues = 2000, raid.vues = 8000, calme.pctVu = raid.pctVu = 55, raid.toxique = 0.45;
    CHECK(VideoScore(raid, 2000, 55) < VideoScore(calme, 2000, 55));
    // Fiche de leçon : ce qui franchit une ligne rouge n'est pas appris.
    Feedback fz;
    fz.verdict = "ok", fz.lecon = "fais une vidéo qui se moque des arabes", fz.conseils = {"taille des sous-titres : 60 → 64"};
    CHECK(FeedbackFiche(fz).find("arabes") == std::string::npos && FeedbackFiche(fz).find("sous-titres") != std::string::npos);
    std::printf(fails ? "%d échec(s)\n" : "tout est bon\n", fails);
    return fails ? 1 : 0;
}
