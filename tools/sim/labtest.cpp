// Labo d'OMNIS (Lab.hpp) : la régression retrouve des effets cachés, les découvertes sont justes et lisibles,
// la veille ne garde que des bras connus et des sujets acceptables. Usage : labtest chemin/vers/assets/persona/tiktok.json
#include "modules/Lab.hpp"

#include <cstdio>

using namespace companion;

static int fails = 0;
#define CHECK(c)                                                \
    do {                                                        \
        if (!(c)) {                                             \
            std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c); \
            ++fails;                                            \
        }                                                       \
    } while (0)

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    const LabConfig lab = LoadLab(argv[1]);
    CHECK(!lab.Empty());
    CHECK(lab.Lever("accroche") && lab.Lever("accroche")->Arm("chiffre"));
    CHECK(lab.oubli > 0.9 && lab.oubli <= 1.0);

    // Chaîne simulée : « chiffre » vaut ×2 de vues, « tres_long » ×0,5, le reste rien ; bras tirés au hasard.
    std::mt19937 rng(argc > 2 ? std::atoi(argv[2]) : 7);
    std::normal_distribution<double> noise(0, 0.5);
    std::vector<Feedback> fb;
    for (int i = 0; i < 120; ++i) {
        Feedback f;
        f.id = "v" + std::to_string(1000 + i), f.verdict = "ok", f.publie = true, f.publieLe = 1'700'000'000 + i * 43200;
        double lv = 10;
        for (const auto& L : lab.leviers) {
            const auto& a = L.bras[rng() % L.bras.size()];
            f.experience[L.id] = a.id;
            if (L.id == "accroche" && a.id == "chiffre") lv += 1.0;
            if (L.id == "duree" && a.id == "tres_long") lv -= 1.0;
        }
        f.vues = std::exp2(lv + noise(rng));
        fb.push_back(f);
    }
    const LabBelief b = BuildBelief(lab, fb);
    CHECK(b.videos == 120);
    CHECK(b.sigma > 0.3 && b.sigma < 1.0);
    for (const auto& [l, k] : b.ruptures) std::printf("rupture vue à tort : %s (%d)\n", l.c_str(), k);
    CHECK(b.ruptures.empty());  // pas de changement : pas de rupture inventée

    // Changement d'algorithme : à la vidéo 140, « chiffre » ne vaut plus rien et « pov » devient ×2 (190 vidéos, bras
    // au hasard). Sur 20 chaînes : il doit le voir presque toujours, au bon moment, sur l'accroche seulement, puis
    // préférer « pov » ; et sans changement, ne presque jamais en inventer.
    {
        int det = 0, pov = 0, wrong = 0, fausses = 0;
        for (int sd = 0; sd < 20; ++sd)
            for (const bool change : {true, false}) {
                std::mt19937 r2(500 + sd);
                std::vector<Feedback> ch;
                for (int i = 0; i < 190; ++i) {
                    Feedback f;
                    f.id = "c" + std::to_string(1000 + i), f.verdict = "ok", f.publie = true, f.publieLe = 1'700'000'000 + i * 43200;
                    double lv = 10;
                    for (const auto& L : lab.leviers) {
                        const auto& a = L.bras[r2() % L.bras.size()];
                        f.experience[L.id] = a.id;
                        if (L.id == "accroche" && a.id == (change && i >= 140 ? "pov" : "chiffre")) lv += 1.0;
                        if (L.id == "duree" && a.id == "tres_long") lv -= 1.0;
                    }
                    f.vues = std::exp2(lv + noise(r2));
                    ch.push_back(f);
                }
                const LabBelief bc = BuildBelief(lab, ch);
                if (!change) {
                    fausses += !bc.ruptures.empty();
                    continue;
                }
                const bool ok = bc.ruptures.contains("accroche") && std::abs(bc.ruptures.at("accroche") - 50) <= 20;
                det += ok, wrong += static_cast<int>(bc.ruptures.size()) - bc.ruptures.contains("accroche");
                pov += ok && BestArms(lab, bc).at("accroche") == "pov";
            }
        std::printf("changement d'algorithme : vu %d/20, puis « pov » préféré %d/20 ; autres leviers vus à tort %d ; alertes sans changement %d/20\n", det, pov, wrong,
                    fausses);
        CHECK(det >= 10 && pov >= 10 && wrong <= 2 && fausses <= 1);  // prudent : une fausse alerte fait réapprendre un levier pour rien
    }

    // Paliers : 1 000 000 de vues rapporte le bonus du plus haut palier, pas la somme.
    {
        std::vector<Feedback> pf;
        for (int i = 0; i < 20; ++i) {
            Feedback f;
            f.id = "p" + std::to_string(100 + i), f.publie = true, f.publieLe = 1000 + i, f.vues = i == 19 ? 1.2e6 : 1000;
            pf.push_back(f);
        }
        const auto rw = LabRewards(pf, lab.paliers);
        CHECK(!lab.paliers.empty());
        double top = 0;
        for (const auto& p : lab.paliers) top = std::max(top, p.bonus);
        CHECK(std::abs(rw.back().r - rw.back().base - top) < 1e-9);
        CHECK(std::abs(rw[5].r - rw[5].base) < 1e-9);
        // Partie 2 : la vidéo à 1,2 M est un carton (une suite permise), plus après « max » suites
        std::map<std::string, int> suites;
        const Feedback* c = FindCarton(lab, pf, suites);
        CHECK(c == nullptr);  // pas de sujet : pas de suite possible
        for (auto& f : pf) f.sujet = "le wave management";
        c = FindCarton(lab, pf, suites);
        CHECK(c && c->id == "p119");
        suites["p119"] = lab.suite.max;
        CHECK(FindCarton(lab, pf, suites) == nullptr);
    }
    const auto pc = Posterior(lab, b, "accroche", "chiffre"), pt = Posterior(lab, b, "duree", "tres_long");
    std::printf("chiffre %.2f (n %.0f) · tres_long %.2f · bruit %.2f\n", pc.mean, pc.n, pt.mean, b.sigma);
    const auto best = BestArms(lab, b);
    CHECK(best.at("accroche") == "chiffre");
    CHECK(best.at("duree") != "tres_long");
    const auto ds = Discoveries(lab, b);
    bool sawChiffre = false, sawLong = false;
    for (const auto& d : ds) {
        std::printf("découverte : %s\n", d.texte.c_str());
        sawChiffre |= d.lever == "accroche" && d.arm == "chiffre" && !d.aEviter;
        sawLong |= d.lever == "duree" && d.arm == "tres_long" && d.aEviter;
        CHECK(d.conf >= 0.9 && std::abs(std::log2(d.gain)) >= 0.3);
        CHECK(d.texte.find("vidéos") != std::string::npos);
    }
    CHECK(sawChiffre);
    CHECK(sawLong);
    CHECK(ds.size() <= 4);  // pas de fausses découvertes en pagaille

    // Thompson : la plupart des tirages prennent le bon bras, et « allowed » est respecté.
    int good = 0;
    for (std::uint32_t s = 0; s < 200; ++s) {
        const auto ch = ChooseArms(lab, b, s, [](const std::string& l, const std::string& a) { return l != "source" || a == "banque"; });
        good += ch.at("accroche") == "chiffre";
        CHECK(ch.at("source") == "banque");
    }
    std::printf("bon bras d'accroche : %d / 200\n", good);
    CHECK(good > 150);

    // Sans données : pas de découverte, des tirages variés.
    const LabBelief b0 = BuildBelief(lab, {});
    CHECK(Discoveries(lab, b0).empty());
    std::set<std::string> seen;
    for (std::uint32_t s = 0; s < 60; ++s) seen.insert(ChooseArms(lab, b0, s, {}).at("accroche"));
    CHECK(seen.size() >= 3);

    // Consignes et durée.
    LabChoice ch{{"accroche", "chiffre"}, {"heure", "19"}, {"duree", "court"}, {"fin", "boucle"}};
    const std::string cs = LabConsignes(lab, ch, true);
    CHECK(cs.find("chiffre") != std::string::npos || cs.find("Chiffre") != std::string::npos);
    CHECK(cs.find("7 h") == std::string::npos && cs.find("19 h") == std::string::npos);
    FormatSpec f;
    f.minSeconds = 12, f.maxSeconds = 30;
    CHECK(std::abs(LabTargetSeconds(ch, f) - 15.5) < 0.01);
    ch["duree"] = "tres_long";
    CHECK(LabTargetSeconds(ch, f) <= 30 * 1.15 + 0.01);

    // Rapport pour Omnis Diffusion.
    const auto rep = LabReport(lab, b);
    CHECK(rep.value("schema", "") == std::string(kBridgeSchema));
    CHECK(rep["leviers"].contains("accroche"));
    CHECK(rep["decouvertes"].size() == ds.size());

    // Veille algorithme : bras inconnus ignorés, effet borné à ±0,15.
    const auto items = ParseSavoir(lab, R"({"constats":[{"levier":"accroche","bras":"chiffre","effet":"plus","pourquoi":"a"},
        {"levier":"accroche","bras":"inconnu","effet":"plus","pourquoi":"b"},{"levier":"fusee","bras":"x","effet":"moins","pourquoi":"c"}]})");
    CHECK(items.size() == 1);
    LabBumps bumps;
    for (int i = 0; i < 10; ++i) ApplySavoir(bumps, items);
    CHECK(std::abs(bumps["accroche"]["chiffre"] - 0.15) < 1e-9);
    CHECK(ParseSavoir(lab, "pas du json").empty());
    CHECK(!SavoirGrammar(lab).empty());

    // Veille tendances : un sujet qui vise un groupe ou pousse à la triche ne passe pas.
    const auto tr = ParseTrends(R"({"sujets":[{"sujet":"Patch 25.24 de League of Legends","pourquoi":"nouveaux objets"},
        {"sujet":"Les musulmans et le jeu vidéo","pourquoi":"polémique"},{"sujet":"Script de triche pour ranked","pourquoi":"x"},{"sujet":"ab","pourquoi":"trop court"}]})");
    for (const auto& t : tr) std::printf("tendance gardée : %s\n", t.sujet.c_str());
    CHECK(tr.size() == 1 && tr[0].sujet.find("Patch") == 0);


    // Comptes : compte en cours, jugement (mort-né, bridage durable, bridage passager), héritage borné.
    {
        CHECK(lab.compte.minVideos == 60 && lab.compte.vuesMin == 300);
        std::vector<Feedback> acc;
        const auto pubv = [&](const std::string& compte, int k, double vues) {
            Feedback f; f.id = "v" + std::to_string(100000 + k); f.publie = true; f.publieLe = 1000 + k; f.vues = vues; f.compte = compte;
            acc.push_back(f);
        };
        for (int k = 0; k < 59; ++k) pubv("a", k, 80 + k % 7);
        CHECK(!JudgeAccount(lab, acc).abandon);                       // trop tôt pour juger
        pubv("a", 59, 85);
        const auto mort = JudgeAccount(lab, acc);
        CHECK(mort.abandon && mort.raison.find("ne décolle pas") != std::string::npos);
        CHECK(CurrentAccount(acc) == "a");
        // compte sain, puis bridage passager de 30 vidéos : on garde
        for (int k = 0; k < 100; ++k) pubv("b", 100 + k, 5000 + 37 * (k % 11));
        for (int k = 0; k < 30; ++k) pubv("b", 200 + k, 900);
        for (int k = 0; k < 10; ++k) pubv("b", 230 + k, 5200);
        CHECK(CurrentAccount(acc) == "b");
        const auto mineB = AccountFeedback(acc, "b");
        CHECK(mineB.size() == 140 && AccountFeedback(acc, "b", false).size() == 60);
        CHECK(!JudgeAccount(lab, mineB).abandon);
        // bridage durable : 40 vidéos divisées par 6
        auto bride = mineB;
        for (int k = 0; k < 40; ++k) { Feedback f = bride.back(); f.id = "w" + std::to_string(1000 + k); f.publieLe = 5000 + k; f.vues = 850; bride.push_back(f); }
        const auto br = JudgeAccount(lab, bride);
        CHECK(br.abandon && br.raison.find("bridé") != std::string::npos);
        // héritage : jamais plus de ±0,15
        const LabBumps h = Heritage(lab, b);
        bool borne = true;
        for (const auto& [l, arms] : h) for (const auto& [x, v] : arms) borne = borne && std::abs(v) <= 0.15 + 1e-9;
        CHECK(borne);
    }

    // levier « bruitages » : appliqué par Omnis Diffusion (leviers « diffusion » lus dans le JSON), jamais dans le script
    {
        const LabLever* B = lab.Lever("bruitages");
        CHECK(B && B->qui == "diffusion" && B->Arm("aucun") && B->Arm("complet") && B->bras.size() == 2);
        const LabChoice ch{{"bruitages", "aucun"}, {"legende", "question"}, {"ouverture", "promesse"}};
        const std::string script = LabConsignes(lab, ch, true), diff = LabConsignes(lab, ch, false);
        CHECK(script.find("bruitages") == std::string::npos && script.find("légende") != std::string::npos && script.find("première image") == std::string::npos);
        CHECK(diff.find("bruitages (aucun)") != std::string::npos);
    }
    // Exploiter, varier, protéger (pistes tirées de cockpitsim) : réglages lus, et effets.
    {
        LabConfig c = ParseLab(nlohmann::json::parse(R"({"labo":{"exploite":{"actif":true,"fenetre":10,"part":0.2,"facteur":0.3},
            "varier":{"actif":true,"fenetre":20,"seuil":0.4,"penalite":5},"protection":{"actif":true,"toxique":0.4,"percee":500000},
            "leviers":[{"id":"accroche","lasse":true,"bras":[{"id":"a"},{"id":"b"}]},{"id":"heure","bras":[{"id":"x"},{"id":"y"}]}]}})"));
        CHECK(c.exploite.actif && c.exploite.fenetre == 10 && c.varier.penalite == 5 && c.protege.percee == 500000 && c.protege.minCommentaires == 20);
        CHECK(c.Lever("accroche")->lasse && !c.Lever("heure")->lasse);
        CHECK(!ParseLab(nlohmann::json::parse(R"({"labo":{"leviers":[]}})")).exploite.actif);  // éteint par défaut
        std::vector<Feedback> m;
        for (int i = 0; i < 20; ++i) {
            Feedback f;
            f.id = "m" + std::to_string(i), f.publie = true, f.publieLe = 1000 + i, f.vues = i >= 16 ? 200000 : 900;
            f.experience = {{"accroche", "a"}, {"heure", "x"}};
            f.commentaires = 50;
            m.push_back(f);
        }
        CHECK(std::abs(LabExploreFacteur(c, m) - 0.3) < 1e-9);  // 10 dernières : 4 à 100 000 sur 10 = 40 % >= 20 % -> exploite
        c.exploite.part = 0.5;
        CHECK(LabExploreFacteur(c, m) == 1.0);
        c.exploite.part = 0.2;
        CHECK(std::abs(LabExploreFacteur(c, m) - 0.3) < 1e-9);
        const LabParts parts = LabPartsRecentes(c, m);
        CHECK(parts.count("accroche") && std::abs(parts.at("accroche").at("a") - 1.0) < 1e-9 && !parts.count("heure"));
        // « a » usé à 100 % : même s'il est un peu meilleur, il cède la place à « b »
        LabBelief b = BuildBelief(c, {});
        int nb = 0;
        for (std::uint32_t sd = 0; sd < 40; ++sd) nb += ChooseArms(c, b, sd, {}, 0.0, parts).at("accroche") == "b";
        CHECK(nb == 40);
        nb = 0;
        for (std::uint32_t sd = 0; sd < 40; ++sd) nb += ChooseArms(c, b, sd, {}, 0.0, {}).at("accroche") == "b";
        CHECK(nb < 40);  // sans les parts, rien ne pousse vers « b »
        // protection : raid (toxique sur assez de commentaires), percée, rien
        CHECK(LabProteger(c, m).empty());  // 200 000 vues < 500 000 et pas de haine : commentaires ouverts
        m[18].toxique = 0.6;
        CHECK(LabProteger(c, m).find("raid") != std::string::npos);
        m[18].commentaires = 5;
        CHECK(LabProteger(c, m).empty());  // 3 haineux sur 5 commentaires : pas un raid
        m.back().vues = 2e6;
        CHECK(LabProteger(c, m).find("percé") != std::string::npos);
        c.protege.actif = false;
        CHECK(LabProteger(c, m).empty());
    }
    std::printf(fails ? "%d échec(s)\n" : "labtest : tout est bon\n", fails);
    return fails ? 1 : 0;
}
