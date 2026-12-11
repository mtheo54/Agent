// Test et entraînement du juge d'OMNIS (src/core/Juge.hpp).
//   g++ -std=c++20 -I src -I <nlohmann>/single_include tools/sim/jugetest.cpp -o jugetest && ./jugetest
// 1) un bon script est mieux noté qu'un mauvais, et le mauvais reçoit les bonnes corrections ;
// 2) monde simulé : sur cette chaîne, ce qui compte vraiment n'est pas ce que le juge croit au départ (le concret et la
//    durée comptent beaucoup, l'angle de l'accroche presque pas). Le juge apprend de ses bilans à 12 h : il doit se
//    tromper de moins en moins et découvrir ce qui compte ;
// 3) les autres comptes (veille) déplacent son repère de rythme et l'entraînent aussi.
#include "core/Juge.hpp"

#include <cstdio>
#include <random>

using namespace companion;

static int fails = 0;
#define CHECK(c)                                                \
    do {                                                        \
        if (!(c)) {                                             \
            std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c); \
            ++fails;                                            \
        }                                                       \
    } while (0)

static JugeVideo Video(const std::string& accroche, const std::vector<std::string>& voix, double duree, double cible) {
    JugeVideo v;
    v.format = "tuto-logiciel";
    v.sujet = "compresseur sur la voix";
    v.titre = "Le réglage de compresseur que tout le monde rate";
    v.accroche = accroche;
    v.duree = duree;
    v.cible = cible;
    const double pas = duree / static_cast<double>(voix.size());
    for (std::size_t i = 0; i < voix.size(); ++i) v.lignes.push_back({voix[i], i == 0 ? accroche : voix[i].substr(0, 30), pas * i, pas * (i + 1)});
    return v;
}

int main() {
    nlohmann::json m = JugeMemoireVide();
    JugeContexte cx;
    cx.recents = {"astuce raccourcis FL Studio piano roll"};
    cx.sujetsChauds = {"compresseur"};
    const JugeVideo bon = Video("Ton compresseur écrase ta voix : 3 réglages pour la sauver.",
                                {"Ton compresseur écrase ta voix : 3 réglages pour la sauver.", "D'abord, le ratio : reste à 3 pour 1.",
                                 "Mais le pire, c'est l'attaque : 10 millisecondes, pas moins.", "Et le release : cale-le sur le tempo.",
                                 "Résultat : une voix devant, sans pompage.", "Tu règles ça comment, toi ?"},
                                26, 30);
    const JugeVideo mauvais = Video("Salut tout le monde, aujourd'hui on va parler un peu de compression et de plein de choses intéressantes sur la voix",
                                    {"Salut tout le monde, aujourd'hui on va parler un peu de compression et de plein de choses intéressantes sur la voix",
                                     "En fait la compression c'est vraiment important du coup", "Voilà, en gros il faut bien régler", "Bref, merci d'avoir regardé"},
                                    58, 30);
    const JugeAvis a = Juger(bon, cx, m), b = Juger(mauvais, cx, m);
    std::printf("bon script : %.1f/10 (%s)\n  %s\nmauvais : %.1f/10 (%s)\n  %s\n", a.note, a.verdict.c_str(), a.raisonnement.c_str(), b.note, b.verdict.c_str(),
                b.raisonnement.c_str());
    for (const auto& c : b.corrections) std::printf("  - %s\n", c.c_str());
    CHECK(a.p > 0.62 && a.verdict == "bonne");
    CHECK(b.p < 0.38 && b.verdict == "mauvaise");
    CHECK(b.corrections.size() >= 4);
    bool salut = false, accrocheCourte = false;
    for (const auto& c : b.corrections) salut |= c.find("salut") != std::string::npos, accrocheCourte |= c.find("12 mots") != std::string::npos;
    CHECK(salut && accrocheCourte);
    CHECK(a.valeurs.at("tendance") == 1.0 && a.valeurs.at("nouveaute") > 0.8);

    // Montage : rythme lent -> réglage proposé
    JugeVideo mt = bon;
    mt.planMoyen = 4.4;
    mt.motsSousTitre = 5;
    const JugeAvis am = Juger(mt, cx, m);
    CHECK(am.valeurs.at("rythme_montage") < 0.2 && am.reglages.value("coupe", 0.0) == 2.4 && am.reglages.value("mots", 0) == 3);

    // --- monde simulé : la vérité de CETTE chaîne ---
    // vrai score = 2,2·concret + 1,8·durée + 1,0·fin + 0,6·sans_politesse − 0,1·angle + bruit ; bonne / moyenne / mauvaise.
    std::mt19937 rng(7);
    std::uniform_real_distribution<double> U(0, 1);
    std::normal_distribution<double> bruit(0, 0.35);
    const auto tirer = [&] {
        std::map<std::string, double> v;
        for (const char* k : {"accroche_courte", "accroche_type", "accroche_ecran", "sans_politesse", "relance", "duree_cible", "debit", "ecran_court", "fin",
                              "concret", "sans_remplissage", "nouveaute"})
            v[k] = U(rng) < 0.5 ? U(rng) * 0.5 : 0.5 + U(rng) * 0.5;
        const double vrai = 2.2 * v["concret"] + 1.8 * v["duree_cible"] + 1.0 * v["fin"] + 0.6 * v["sans_politesse"] - 0.1 * v["accroche_type"] + bruit(rng);
        return std::pair{v, vrai};
    };
    std::vector<std::pair<std::map<std::string, double>, double>> test;
    for (int i = 0; i < 300; ++i) test.push_back(tirer());
    // Concordance : sur deux vidéos tirées du jeu de test, le juge met-il au-dessus celle qui marche vraiment mieux ?
    const auto concordance = [&](const nlohmann::json& mem) {
        int ok = 0, tot = 0;
        for (std::size_t i = 0; i < test.size(); ++i)
            for (std::size_t j = i + 1; j < test.size(); j += 7) {
                if (std::abs(test[i].second - test[j].second) < 0.3) continue;
                ++tot;
                ok += (JugeProbabilite(mem, test[i].first) > JugeProbabilite(mem, test[j].first)) == (test[i].second > test[j].second);
            }
        return 100.0 * ok / tot;
    };
    nlohmann::json mm = JugeMemoireVide();
    const double avant = concordance(mm);
    const int N = 120;
    std::vector<std::pair<std::string, std::string>> lecons;
    double apres30 = 0;
    for (int i = 0; i < N; ++i) {
        const auto [v, vrai] = tirer();
        const std::string reel = vrai > 3.6 ? "bonne" : vrai < 2.6 ? "mauvaise" : "moyenne";
        JugeAvis av;
        av.valeurs = v;
        av.p = JugeProbabilite(mm, v);
        av.verdict = av.p >= 0.62 ? "bonne" : av.p < 0.38 ? "mauvaise" : "moyenne";
        const std::string id = "sim" + std::to_string(i);
        JugeNoterPrediction(mm, id, av, i);
        auto r = JugeResultat(mm, id, reel);
        CHECK(r.connu);
        for (auto& l : r.lecons) lecons.push_back(l);
        if (i == 29) apres30 = concordance(mm);
    }
    const double apres = concordance(mm);
    std::printf("monde simulé : le juge classe juste %.0f %% des paires au départ, %.0f %% après 30 vidéos, %.0f %% après %d\n", avant, apres30, apres, N);
    std::printf("poids appris : concret %.2f (départ 0,25), durée %.2f (0,40), angle d'accroche %.2f (0,40)\n", mm["poids"]["concret"].get<double>(),
                mm["poids"]["duree_cible"].get<double>(), mm["poids"]["accroche_type"].get<double>());
    for (const auto& [n, l] : lecons) std::printf("  leçon pour « %s » : %s\n", n.c_str(), l.c_str());
    CHECK(apres > avant + 8 && apres >= 85);
    CHECK(lecons.size() <= 12);  // des conclusions stables, pas un avis qui change à chaque vidéo
    CHECK(mm["poids"]["concret"].get<double>() > 0.5);
    CHECK(mm["poids"]["accroche_type"].get<double>() < 0.25);
    bool leconConcret = false;
    for (const auto& [n, l] : lecons) leconConcret |= n == "ecriture" && l.find("concret") != std::string::npos && l.find("beaucoup plus") != std::string::npos;
    CHECK(leconConcret);
    CHECK(!JugeResultat(mm, "sim3", "bonne").connu);  // une vidéo n'apprend qu'une fois
    CHECK(Juger(bon, cx, mm).raisonnement.find("derniers pronostics") != std::string::npos);

    // --- les autres comptes ---
    nlohmann::json mo = JugeMemoireVide();
    std::vector<JugeExemple> xs;
    for (int i = 0; i < 20; ++i)
        xs.push_back({"tt" + std::to_string(i), i < 10 ? "3 erreurs qui ruinent ton mix" : "salut les amis aujourd'hui petite vidéo tranquille sur mon setup", 20,
                      i < 10 ? 1.6 : 3.8, i < 10 ? 0.9 : 0.2});
    int n = 0;
    JugeApprendreAutres(mo, xs, n);
    std::printf("autres comptes : %d vidéos apprises, repère de rythme %.2f s par plan\n", n, mo["plan_cible"].get<double>());
    CHECK(n == 20 && mo["plan_cible"].get<double>() < 2.3);
    JugeApprendreAutres(mo, xs, n);
    CHECK(n == 0);  // déjà vues
    CHECK(mo["poids"]["sans_politesse"].get<double>() > 0.25);

    // seuil : un juge peu fiable est moins sévère
    nlohmann::json ms = JugeMemoireVide();
    CHECK(JugeSeuil(ms) == 0.45);
    for (int i = 0; i < 8; ++i) ms["justesse"].push_back({{"ok", i < 2}});
    CHECK(JugeSeuil(ms) == 0.35);

    std::printf(fails ? "%d échec(s)\n" : "juge : tout est bon\n", fails);
    return fails ? 1 : 0;
}
