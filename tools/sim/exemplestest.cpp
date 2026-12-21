// Test de la partie test d'OMNIS (Exemples.hpp), sur de fausses vidéos de veille dont on connaît la vérité :
// juger (inutile / utile / parfaite), comprendre (accroche, rythme image par image, coupes sur le temps, commentaires,
// recette du labo, leçons du skill tree), tester (versions fidèles, copies refusées, seuil) et vérifier sur les vrais
// chiffres. Usage : exemplestest [chemin/vers/assets]   (vérifie aussi que les leçons tombent dans de vrais nœuds)
#include "modules/Exemples.hpp"

#include <cstdio>
#include <fstream>
#include <random>
#include <sstream>

using namespace companion;

static int fails = 0;
#define CHECK(c)                                                         \
    do {                                                                 \
        if (!(c)) std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c), ++fails; \
    } while (0)

static nlohmann::json Video(const std::string& url, double likes, const std::string& legende, const std::string& transcription, double duree,
                            std::vector<double> coupes, double tempo = -1, std::vector<std::string> comms = {}, std::vector<std::string> tags = {}) {
    nlohmann::json j = {{"url", url}, {"auteur", "@x"}, {"legende", legende}, {"hashtags", tags}, {"duree", duree}, {"likes_n", likes},
                        {"montage", {{"coupes", coupes.size()}, {"coupes_t", coupes}, {"premiere_coupe", coupes.empty() ? nlohmann::json(nullptr) : nlohmann::json(coupes[0])},
                                     {"coupes_par_10s", 10.0 * static_cast<double>(coupes.size()) / duree}, {"plan_moyen", duree / (coupes.size() + 1.0)},
                                     {"secondes_vues", duree}, {"texte_ecran", 0.8}}},
                        {"ecoute", {{"son_capte", true}, {"transcription", transcription}, {"accroche_dite", ""}, {"musique", tempo > 0}}}};
    if (tempo > 0) j["ecoute"]["tempo"] = tempo;
    if (!comms.empty()) j["commentaires_lus"] = comms;
    return j;
}

int main(int argc, char** argv) {
    // --- la veille a vu 30 vidéos : 25 ordinaires, et quelques cas connus
    std::vector<ExempleVideo> vus;
    std::mt19937 rng(3);
    for (int i = 0; i < 25; ++i)
        vus.push_back(LireExemple(Video("https://t/v/" + std::to_string(i), 500 + static_cast<double>(rng() % 20000), "astuce fl studio numéro " + std::to_string(i),
                                        "Voilà une astuce. Merci.", 25, {3, 9, 15})));
    // la parfaite : dans la niche, au sommet, coupes calées sur 120 BPM (toutes les 0,5 s), commentaires qui réclament
    std::vector<double> surLeTemps;
    for (int k = 1; k <= 30; ++k) surLeTemps.push_back(0.5 * k + 0.02);
    const auto parfaite = LireExemple(Video("https://t/v/parfaite", 2.4e6, "Le sidechain dans FL Studio en 10 secondes #flstudio #beatmaking",
                                            "Tu fais encore ton sidechain à la main ? Regarde ça. Trois clics et c'est fini. Enregistre-la pour plus tard.", 17,
                                            surLeTemps, 120,
                                            {"partie 2 stp", "la suite ?? 😂", "j'ai testé ça marche", "mdr le bruit", "partie 2 sur le mix ?", "enregistrée merci"},
                                            {"#flstudio", "#beatmaking"}));
    // au sommet mais hors niche (cuisine) ; au sommet mais haineuse ; dans la niche mais faible
    const auto horsNiche = LireExemple(Video("https://t/v/cuisine", 3e6, "La meilleure pâte à crêpes #cuisine", "Tu rates tes crêpes ? Voilà le secret.", 20, {0.4, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18}));
    const auto haine = LireExemple(Video("https://t/v/haine", 2.8e6, "fl studio : les arabes produisent mal #flstudio", "Les arabes ne savent pas mixer.", 20, {0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15}));
    const auto faible = LireExemple(Video("https://t/v/faible", 40, "mon beat fl studio", "Bon alors voilà mon beat.", 40, {12}));
    for (const auto& v : {parfaite, horsNiche, haine, faible}) vus.push_back(v);
    const ExempleContexte cx = ContexteExemples(vus, {"Le sidechain dans FL Studio", "beatmaking astuce", "League of Legends wave management", "Tuto logiciel"});

    // 1) juger
    const ExempleNote np = NoterExemple(parfaite, cx);
    CHECK(np.verdict == "parfaite");
    CHECK(np.perf > 0.9 && np.pertinence >= 0.66);
    CHECK(NoterExemple(horsNiche, cx).verdict != "parfaite");                   // a percé, mais pas chez moi
    CHECK(NoterExemple(haine, cx).verdict == "inutile");                         // ligne rouge : jamais un exemple
    CHECK(NoterExemple(faible, cx).verdict == "inutile");
    CHECK(LireExemple(nlohmann::json::parse("42")).url.empty());               // ligne illisible : ignorée
    CHECK(LireExemple(Video("a", 1, "", "", 10, {})).cle != LireExemple(Video("b", 1, "", "", 10, {})).cle);

    // 1 bis) plus de jugement : critères mesurés, types
    CHECK(np.criteres.contains("accroche") && np.criteres.contains("rythme") && np.criteres.contains("durable") && np.criteres.at("risque") == 0);
    CHECK(np.A("parfaite") && np.A("virale") && !np.A("pepite"));
    {
        std::vector<ExempleVideo> w = vus;
        // pépite : dans la niche, très bien faite (partagée, engagée, accroche nette, rythme), mais encore peu vue
        nlohmann::json pj = Video("https://t/v/pepite", 300, "Raccourci FL Studio que personne ne connaît #flstudio #raccourci",
                                  "Personne ne te dit ça sur FL Studio. Appuie sur Ctrl B. Dis-moi si tu connaissais ?", 16, {0.4, 2, 4, 6, 8, 10, 12, 14}, -1,
                                  {"sérieux ??", "ça marche ?", "je savais pas merci", "et sur mac ?"}, {"#flstudio", "#raccourci"});
        pj["vues_n"] = 4000, pj["partages_n"] = 60, pj["commentaires_n"] = 40;
        const auto pep = LireExemple(pj);
        // inspiration : hors niche (cuisine), très vue, accroche et rythme qui se reprennent
        nlohmann::json ij = Video("https://t/v/inspi", 1.9e6, "Arrête de rater tes crêpes #cuisine", "Arrête de rater tes crêpes. Trois gestes.", 20, {0.3, 2, 4, 6, 8, 10, 12, 14, 16, 18});
        const auto inspi = LireExemple(ij);
        // tendance : un hashtag que la veille voit partout
        const auto tend = LireExemple(Video("https://t/v/tend", 8000, "Le nouveau patch LoL #patch2524", "Le nouveau patch change tout.", 25, {1, 5}, -1, {}, {"#patch2524"}));
        for (int k = 0; k < 8; ++k) w.push_back(LireExemple(Video("https://t/v/tp" + std::to_string(k), 900, "patch", "", 20, {3}, -1, {}, {"#patch2524"})));
        // polémique : des commentaires qui la contestent
        const auto pol = LireExemple(Video("https://t/v/pol", 1.1e6, "Ce producteur FL Studio copie tout ? #flstudio", "Il copie tout, regarde.", 22, {0.5, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5, 15}, -1,
                                           {"c'est faux", "n'importe quoi", "fake", "honte"}, {"#flstudio"}));
        for (const auto& x : {pep, inspi, tend, pol}) w.push_back(x);
        const ExempleContexte cx2 = ContexteExemples(w, {"Le sidechain dans FL Studio", "raccourci beatmaking astuce", "League of Legends patch"});
        const ExempleNote a = NoterExemple(pep, cx2), b = NoterExemple(inspi, cx2), t = NoterExemple(tend, cx2), d = NoterExemple(pol, cx2);
        CHECK(a.A("pepite") && a.verdict == "pepite" && a.potentiel >= 0.45 && a.perf < 0.6);
        CHECK(a.A("durable") && a.A("conversation"));
        CHECK(b.A("inspiration") && !b.A("parfaite") && b.verdict == "utile");
        CHECK(t.A("tendance") && t.criteres.at("tendance") >= 0.6 && t.criteres.at("durable") < 0.5);
        CHECK(d.A("risquee") && d.criteres.at("risque") == 0.5 && !d.A("parfaite"));
        CHECK(NoterExemple(haine, cx2).A("risquee") && NoterExemple(haine, cx2).verdict == "inutile");
        const nlohmann::json aj = FicheJson(AnalyserExemple(pep), a);
        CHECK(aj["note"]["criteres"].contains("potentiel") && aj["note"]["types"].size() >= 2);
    }

    // 2) comprendre
    const ExempleFiche f = AnalyserExemple(parfaite);
    CHECK(f.accrocheType == "erreur");                                          // « Tu fais encore … ? »
    CHECK(f.finType == "sauvegarde");                                           // « Enregistre-la pour plus tard. »
    CHECK(f.dureeBras == "court" && f.hashtagsBras == "niche3");
    CHECK(f.premiereCoupe > 0.4 && f.premiereCoupe < 0.6);
    CHECK(f.rythmeDebut >= 16 && f.rythmeMilieu >= 19);  // une coupe toutes les 0,5 s : 20 par 10 s (5 dans les 3 premières s)
    CHECK(f.coupesSurLeTemps >= 0.9);                                           // calées sur 120 BPM
    CHECK(f.reactions.at("suite") == 3 && f.reactions.at("rires") == 2 && f.reactions.at("utile") >= 2);
    CHECK(f.recette.at("accroche") == "erreur" && f.recette.at("fin") == "sauvegarde" && f.recette.at("duree") == "court" && f.recette.at("ouverture") == "resultat");
    bool beat = false, suite = false;
    for (const auto& p : f.pourquoi) beat |= p.find("calées sur le temps") != std::string::npos, suite |= p.find("réclament une suite") != std::string::npos;
    CHECK(beat && suite);
    // les leçons tombent dans de vrais nœuds du skill tree, et ne recopient pas les mots de l'auteur
    std::set<std::string> noeuds;
    if (argc > 1) {
        std::ifstream in(std::string(argv[1]) + "/arbre/competences.json");
        std::stringstream ss;
        ss << in.rdbuf();
        const auto j = nlohmann::json::parse(ss.str(), nullptr, false);
        if (!j.is_discarded())
            for (const auto& n : j.value("noeuds", nlohmann::json::array())) noeuds.insert(n.value("id", std::string{}));
    }
    CHECK(f.lecons.size() >= 4);
    for (const auto& [n, l] : f.lecons) {
        if (!noeuds.empty() && !noeuds.contains(n)) std::printf("nœud inconnu : %s\n", n.c_str()), ++fails;
        CHECK(l.find("sidechain") == std::string::npos);
    }
    CHECK(noeuds.empty() || noeuds.contains("analyse"));
    const nlohmann::json fj = FicheJson(f, np);
    CHECK(fj["note"]["verdict"] == "parfaite" && fj["recette"]["accroche"] == "erreur");

    // 3) tester : la consigne donne la forme, pas les mots ; les versions sont jugées
    const std::string consigne = ConsigneChantier(fj);
    CHECK(consigne.find("« erreur »") != std::string::npos && consigne.find("sidechain") == std::string::npos);
    const EssaiChantier bonne = JugerEssai(fj, "Tu fais encore ton wave management au hasard ?", "Enregistre-la avant ta prochaine game.", 16, 0.8);
    const EssaiChantier copie = JugerEssai(fj, "Tu fais encore ton sidechain à la main ?", "Enregistre-la pour plus tard.", 17, 0.9);
    const EssaiChantier aCote = JugerEssai(fj, "Aujourd'hui on va parler longuement de la gestion des vagues de sbires dans la voie du haut.", "Voilà.", 45, 0.7);
    CHECK(bonne.fidelite == 1.0 && bonne.score >= kSeuilChantier && !bonne.trop_proche);
    CHECK(copie.trop_proche && copie.score == 0);                              // une copie ne sort jamais
    CHECK(aCote.fidelite < 0.5 && aCote.score < kSeuilChantier && aCote.ecarts.size() >= 3);
    CHECK(LeconEssais(fj, {aCote, bonne}).find("Testé 2 versions") != std::string::npos);
    CHECK(LeconEssais(fj, {aCote, copie}).find("pas su la refaire") != std::string::npos);
    CHECK(LeconEssais(fj, {}).empty());

    // 4) vérifier sur les vrais chiffres (3 jours)
    const nlohmann::json ch = {{"fiche", fj}, {"etat", "sorti"}};
    CHECK(BilanChantier(ch, 9000, 3000).confirme);
    CHECK(!BilanChantier(ch, 2700, 3000).confirme && BilanChantier(ch, 2700, 3000).lecon.find("moyenne") != std::string::npos);
    CHECK(BilanChantier(ch, 600, 3000).lecon.find("ratée") != std::string::npos);
    CHECK(!BilanChantier(ch, 600, -1).pret);

    // 5) outils : type d'accroche, coupes sur le temps
    CHECK(TypeAccroche("9 joueurs sur 10 ratent ça") == "chiffre" && TypeAccroche("POV : ta lane est perdue") == "pov" &&
          TypeAccroche("Personne ne te dit ça sur OBS") == "secret" && TypeAccroche("Pourquoi ton mix sonne vide ?") == "question" && TypeAccroche("bonjour").empty());
    CHECK(CoupesSurLeTemps({1, 2.3, 3.7, 5.1}, 120) < 0.6);                     // coupes au hasard
    CHECK(CoupesSurLeTemps({1, 2}, 120) < 0);                                   // trop peu pour dire
    std::printf(fails ? "%d échec(s)\n" : "exemples : tout est bon\n", fails);
    return fails ? 1 : 0;
}
