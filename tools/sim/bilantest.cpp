// Bilan des vidéos publiées : jugement à 12 h, cause d'un échec, revue à 3 jours. Logique pure.
// Usage : bilantest chemin/vers/assets/persona/tiktok.json
#include "modules/Bilan.hpp"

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

static Feedback V(const std::string& id, double vues, double pct, double likes, double partages, double comm = -1) {
    Feedback f;
    f.id = id, f.titre = "vidéo " + id, f.sujet = "fl studio", f.publie = true;
    f.a12h = {vues, likes, partages, comm, pct};
    f.vues12h = vues;
    return f;
}

int main(int argc, char** argv) {
    const BilanConfig c = argc > 1 ? LoadBilan(argv[1]) : BilanConfig{};
    CHECK(c.debut == 10 && c.bonne > 1 && c.mauvaise < 1);

    // --- compte qui démarre : peu de vues, ce n'est pas une raison pour juger la vidéo mauvaise
    {
        const Bilan12 b = JugerA12h(c, V("a", 120, 52, 8, 1), {});
        CHECK(b.debut && b.verdict != "mauvaise");
        CHECK(std::none_of(b.mesures.begin(), b.mesures.end(), [](const auto& m) { return m.nom == "vues"; }));
        // mais si les gens partent tout de suite, même au début c'est l'accroche
        const Bilan12 a = JugerA12h(c, V("b", 150, 18, 1, 0), {});
        CHECK(a.verdict == "mauvaise" && a.cause == "accroche" && a.action == "refaire" && !a.regle.empty());
        CHECK(Bilan12Texte(V("b", 150, 18, 1, 0), a).find("compte qui démarre") != std::string::npos);
        // sans % regardé (TikTok ne le donne pas) : jugée sur les réactions
        const Bilan12 t = JugerA12h(c, V("t", 400, -1, 30, 3), {});
        CHECK(t.verdict == "bonne");
        // trop peu de vues pour un taux : inconnu plutôt qu'inventé
        CHECK(JugerA12h(c, V("z", 20, -1, 5, 1), {}).verdict == "inconnu");
    }

    // --- après 10 vidéos : les vues comptent, comparées à SES vidéos
    std::vector<Feedback> h;
    for (int i = 0; i < 12; ++i) h.push_back(V("h" + std::to_string(i), 1000 + 50 * i, 50, 50, 4, 3));
    {
        const Bilan12 b = JugerA12h(c, V("x", 3500, 58, 200, 20, 12), h);
        CHECK(!b.debut && b.verdict == "bonne");
        const Bilan12 m = JugerA12h(c, V("y", 1300, 49, 60, 5, 4), h);
        CHECK(m.verdict == "moyenne");
        // vue partout, mais personne ne l'a vue : diffusion
        const Bilan12 d = JugerA12h(c, V("d", 250, 52, 13, 1, 1), h);
        CHECK(d.verdict == "mauvaise" && d.cause == "diffusion" && d.action == "refaire");
        // peu de vues et personne ne réagit : le sujet
        const Bilan12 s = JugerA12h(c, V("s", 300, 48, 3, 0, 0), h);
        CHECK(s.verdict == "mauvaise" && s.cause == "sujet" && s.action == "sujet");
        // vues normales, regardée, mais aucune réaction : la chute
        const Bilan12 i = JugerA12h(c, V("i", 1000, 50, 10, 0, 0), h);
        CHECK(i.verdict == "mauvaise" && i.cause == "interet");
        // décroche avant la fin
        Feedback l = V("l", 350, 37, 15, 1, 1);
        l.duree = 45;
        const Bilan12 L = JugerA12h(c, l, h);
        CHECK(L.verdict == "mauvaise" && L.cause == "longueur" && L.pourquoi.find("45 s") != std::string::npos);
    }

    // --- 3 jours
    {
        Feedback f = V("g", 1000, 50, 50, 4);
        f.a3j.vues = 3000;
        CHECK(JugerA3j(f, "bonne", 2.5).verdict == "confirmee");
        f.a3j.vues = 1150;
        const Bilan3 b = JugerA3j(f, "bonne", 2.5);
        CHECK(b.verdict == "calee" && b.texte.find("arrêtée") != std::string::npos);
        f.a3j.vues = 2000;
        CHECK(JugerA3j(f, "moyenne", 2.5).verdict == "normale");
        f.a3j.vues = 9000;
        CHECK(JugerA3j(f, "mauvaise", 2.5).verdict == "reveil");
        f.a3j.vues = 2000;
        CHECK(JugerA3j(f, "mauvaise", 2.5).verdict.empty());  // une mauvaise qui suit son cours : rien à dire
        f.a3j.vues = -1;
        CHECK(JugerA3j(f, "bonne", 2.5).verdict.empty());
    }

    // --- lecture des retours : chiffres complets à 12 h et 3 jours
    {
        const Feedback f = ParseFeedback(R"({"schema":"omnis-pont/1","id":"r","publication":{"publie":true},"montage":{"duree":31.5},
            "stats12h":{"vues":800,"likes":40,"partages":3,"commentaires":2,"pctVu":47,"ageH":13},"stats3j":{"vues":2600}})");
        CHECK(f.a12h.vues == 800 && f.a12h.likes == 40 && f.a12h.pctVu == 47 && f.a3j.vues == 2600 && f.vues12h == 800 && f.duree == 31.5);
    }

    std::printf(fails ? "bilan : %d ÉCHEC(S)\n" : "bilan : tout est bon\n", fails);
    return fails ? 1 : 0;
}
