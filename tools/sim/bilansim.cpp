// Le bilan à 12 h / 3 jours sert-il à quelque chose ? Simulation avec le VRAI code de jugement (Bilan.hpp).
//
// Faux TikTok : chaque vidéo a des qualités cachées que personne ne voit directement.
//   accroche (0..1)   -> part de gens qui restent au début
//   longueur (excès)  -> décrochage avant la fin ; trop court abîme la chute
//   chute (0..1)      -> j'aime, partages, commentaires
//   sujet (attrait)   -> vues ET réactions ; certains sujets n'intéressent pas ce public
//   diffusion (0..1)  -> mot-clé, légende : vues seulement (ceux qui la voient réagissent pareil)
// OMNIS ne voit que les chiffres (avec le bruit d'un vrai compte : petits nombres, vidéos virales, réveils tardifs).
// Toutes les stratégies progressent pareil grâce à l'atelier avec Claude (lente amélioration générale) ;
// le bilan ajoute des corrections ciblées, qui peuvent aussi viser à côté (mauvais diagnostic).
//
// Stratégies comparées sur les mêmes comptes et le même hasard :
//   sans     : OMNIS d'avant (ses sujets suivent les vues, rien d'autre)
//   bilan    : le bilan tel qu'il est codé (10 premières vidéos sans les vues)
//   plusieurs: le bilan avec le diagnostic sur plusieurs vidéos ratées (une leçon seulement si la cause revient)
//   essai    : le bilan, chaque leçon à l'essai (gardée si le chiffre visé monte sur les 5 vidéos suivantes, sinon défaite)
//   pl+essai : les deux
//   hasard   : témoin : agit sur les mêmes vidéos ratées, mais la cause est tirée au sort
//   oracle   : le bilan, mais la vraie cause est connue (plafond de ce qu'un diagnostic parfait apporterait)
// Deux plateformes : YouTube Shorts (% regardé connu) et TikTok (pas de % regardé : l'API ne le donne pas).
// Usage : bilansim tiktok.json [comptes] [videos] [graine] [absolue|relative] [coût d'une fausse leçon, ex. 0.05]
//   vérité absolue : la vraie cause est le plus grand défaut face à un bon créateur (permanent ou accidentel) ;
//   vérité relative : seulement ce qui a rendu la vidéo pire que d'habitude (un défaut permanent ne compte pas).
#include "modules/Bilan.hpp"

#include <cstdio>
#include <map>
#include <random>

using namespace companion;

namespace {

struct Monde {
    std::vector<double> attrait;  // par sujet
    double accroche = 0.42, chute = 0.42, motcle = 0.42, exces = 0.35;  // le point de départ de CE compte (forces et faiblesses)
};
bool gVeriteAbsolue = true;
double gCoutFaux = 0;  // une fausse leçon fait négliger le vrai problème (0 : elle ne coûte rien)

struct Etat {
    double accroche = 0.42, chute = 0.42, motcle = 0.42, exces = 0.35;  // compétences moyennes d'OMNIS au départ
    double abonnes = 0;
    std::map<std::string, int> regles;            // cause -> fois
    std::map<int, int> sujetFaible;                // sujet -> vidéo jusqu'à laquelle il est mis de côté
    std::vector<int> aRefaire;                     // sujets à retenter
    std::set<std::string> refaits;
    std::vector<Feedback> fb;
    std::map<int, std::pair<double, int>> parSujet;  // vues (log) par sujet, pour le choix des sujets
    struct Essai {
        std::string cause;
        std::size_t depuis;
        double da, dc, dm, de;  // ce que la leçon a changé (défait si elle est retirée)
        bool juste;
    };
    std::vector<Essai> essais;
};

struct Stats {
    double n = 0, logv = 0, total = 0, c100k = 0, c10k = 0, abonnes = 0;
    std::vector<double> fin;  // vues à 3 j des 30 dernières vidéos
    double mauv = 0, diagOk = 0, actions = 0, actionsJustes = 0, actionsDebutFausses = 0;
    double gardees = 0, gardeesJustes = 0, retirees = 0, retireesJustes = 0;
    double bonnes = 0, confirmees = 0, mauvaises3 = 0, reveils = 0, calees = 0, bonnesFaibles = 0;
    std::map<std::string, double> causes, vraies;
};

double Clamp(double x, double a, double b) { return std::max(a, std::min(b, x)); }

// La vraie cause d'une vidéo ratée : ce qui l'a rendue PIRE QUE D'HABITUDE (écart à ses compétences du moment, en
// nombre d'écarts types). Un défaut permanent ne se voit pas en se comparant à soi-même : il n'est pas compté ici.
std::string VraieCause(const Etat& e, double h, double ex, double p, double appeal, double k) {
    if (gVeriteAbsolue) {
        // absolue : le plus grand défaut par rapport à un bon créateur (accroche, chute, mot-clé à 0,8 ; pas trop long),
        // qu'il soit permanent (faiblesse du compte) ou accidentel (cette vidéo)
        const std::pair<double, const char*> za[] = {{(0.8 - h) / 0.2, "accroche"}, {ex / 0.2, "longueur"}, {(0.8 - p) / 0.2, "interet"},
                                                     {-std::log(appeal) / 0.55, "sujet"}, {(0.8 - k) / 0.2, "diffusion"}};
        return std::max_element(std::begin(za), std::end(za))->second;
    }
    const std::pair<double, const char*> z[] = {{(e.accroche - h) / 0.15, "accroche"}, {(ex - e.exces) / 0.12, "longueur"}, {(e.chute - p) / 0.15, "interet"},
                                                {-std::log(appeal) / 0.55, "sujet"},      {(e.motcle - k) / 0.15, "diffusion"}};
    return std::max_element(std::begin(z), std::end(z))->second;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    BilanConfig base = LoadBilan(argv[1]);
    const int comptes = argc > 2 ? std::atoi(argv[2]) : 300, nv = argc > 3 ? std::atoi(argv[3]) : 120;
    const unsigned graine = argc > 4 ? static_cast<unsigned>(std::atoi(argv[4])) : 7;
    gVeriteAbsolue = !(argc > 5 && std::string(argv[5]) == "relative");
    gCoutFaux = argc > 6 ? std::atof(argv[6]) : 0;
    const int nSujets = 12;
    const char* strat[] = {"sans", "hasard", "bilan", "plusieurs", "essai", "pl+essai", "oracle"};

    for (const bool yt : {true, false}) {
        std::map<std::string, Stats> S;
        for (int c = 0; c < comptes; ++c) {
            std::mt19937 wr(graine * 7919u + static_cast<unsigned>(c));
            Monde m;
            std::lognormal_distribution<double> ap(0, 0.55);
            for (int i = 0; i < nSujets; ++i) m.attrait.push_back(ap(wr));
            std::normal_distribution<double> Nw(0, 1);
            m.accroche = Clamp(0.42 + 0.12 * Nw(wr), 0.1, 0.8), m.chute = Clamp(0.42 + 0.12 * Nw(wr), 0.1, 0.8);
            m.motcle = Clamp(0.42 + 0.12 * Nw(wr), 0.1, 0.8), m.exces = 0.35 + 0.12 * Nw(wr);
            for (const char* sn : strat) {
                const std::string s = sn;
                BilanConfig cfg = base;
                if (s == "bilan0") cfg.debut = 0;
                Etat e;
                e.accroche = m.accroche, e.chute = m.chute, e.motcle = m.motcle, e.exces = m.exces;
                Stats& st = S[s];
                std::set<std::string> fait3;
                std::map<std::string, std::string> verdict12;
                std::map<std::string, std::string> vraie;
                for (int v = 0; v < nv; ++v) {
                    // le hasard de CETTE vidéo est le même pour toutes les stratégies (comparaison à armes égales)
                    std::mt19937 r(graine * 104729u + static_cast<unsigned>(c) * 1009u + static_cast<unsigned>(v));
                    std::normal_distribution<double> N(0, 1);
                    std::uniform_real_distribution<double> U(0, 1);
                    // --- choix du sujet : retenté, sinon tirage pondéré par les vues passées (comme OMNIS d'avant), sujets faibles ÷3
                    int sujet = -1;
                    bool retente = false;
                    if (s != "sans" && !e.aRefaire.empty() && U(r) < 0.5) {
                        sujet = e.aRefaire.front();
                        e.aRefaire.erase(e.aRefaire.begin());
                        retente = true;
                    } else {
                        double moy = 0;
                        int k = 0;
                        for (const auto& [i, x] : e.parSujet) moy += x.first / x.second, ++k;
                        moy = k ? moy / k : 0;
                        std::vector<double> w(nSujets, 1.0);
                        for (int i = 0; i < nSujets; ++i) {
                            if (const auto it = e.parSujet.find(i); it != e.parSujet.end()) {
                                const double trust = std::min(1.0, it->second.second / 4.0), d = it->second.first / it->second.second - moy;
                                w[i] = Clamp(1.0 + d * 0.6 * trust, 0.4, 2.5);
                            }
                            if (const auto it = e.sujetFaible.find(i); it != e.sujetFaible.end() && v < it->second) w[i] /= 3;
                        }
                        sujet = std::discrete_distribution<int>(w.begin(), w.end())(r);
                    }
                    // --- la vidéo : compétences + hasard
                    const double h = Clamp(e.accroche + 0.15 * N(r), 0.02, 0.98), ex = e.exces + 0.12 * N(r), k = Clamp(e.motcle + 0.15 * N(r), 0.02, 0.98);
                    double p = Clamp(e.chute + 0.15 * N(r), 0.02, 0.98);
                    if (ex < -0.15) p = Clamp(p - 2 * (-0.15 - ex), 0.02, 0.98);  // trop court : la chute n'a pas la place
                    const double appeal = m.attrait[static_cast<std::size_t>(sujet)];
                    const double pct = 100 * Clamp(0.12 + 0.6 * h - 0.4 * std::max(0.0, ex) + 0.05 * N(r), 0.04, 0.95);
                    const double likeR = 0.06 * p * std::sqrt(appeal) * std::exp(0.25 * N(r)), shareR = 0.007 * p * p * std::sqrt(appeal) * std::exp(0.4 * N(r)),
                                 commR = 0.004 * p * std::exp(0.4 * N(r));
                    const double baseVues = 120 + 0.25 * e.abonnes;
                    double v12 = baseVues * appeal * std::pow(0.4 + k, 1.6) * std::exp(2.4 * (pct / 100 - 0.4)) * (1 + 60 * shareR) * std::exp(0.75 * N(r));
                    v12 = std::max(5.0, std::round(v12));
                    double g = 1.05 + 2.6 * (pct / 100) * (1 + 80 * shareR) * std::exp(0.5 * N(r));  // certaines s'arrêtent net après 12 h
                    if (U(r) < 0.04) g *= 4;  // réveil : TikTok la repousse plus tard
                    const double v3 = std::round(v12 * g);
                    const auto pois = [&](double lam) { return static_cast<double>(std::poisson_distribution<long long>(std::max(0.0, lam))(r)); };
                    Feedback f;
                    f.id = s + std::to_string(v);
                    f.titre = "vidéo " + std::to_string(v);
                    f.sujet = "s" + std::to_string(sujet);
                    f.publie = true, f.publieLe = v;
                    f.duree = 30 * (1 + ex);
                    f.a12h = {v12, pois(v12 * likeR), pois(v12 * shareR), pois(v12 * commR), yt ? pct : -1.0};
                    f.vues12h = v12;
                    // --- bilan à 12 h (vrai code), puis ce qu'OMNIS change
                    const std::string vc = VraieCause(e, h, ex, p, appeal, k);
                    vraie[f.id] = vc;
                    if (s != "sans") {
                        Bilan12 b = s == "plusieurs" || s == "pl+essai" ? JugerA12hPlusieurs(cfg, f, e.fb) : JugerA12h(cfg, f, e.fb);
                        verdict12[f.id] = b.verdict;
                        if (b.verdict == "mauvaise") {
                            ++st.mauv;
                            st.vraies[vc]++;
                            if (s == "hasard" && b.cause != "debut") {  // témoin : agit aussi souvent, mais cause tirée au sort
                                static const char* cs[] = {"accroche", "longueur", "interet", "sujet", "diffusion"};
                                b.cause = cs[std::uniform_int_distribution<int>(0, 4)(r)];
                                b.action = b.cause == "longueur" ? "regle" : b.cause == "sujet" ? "sujet" : "refaire";
                            }
                            if (s == "oracle") {
                                b.cause = vc;
                                b.action = vc == "longueur" ? "regle" : vc == "sujet" ? "sujet" : "refaire";
                            }
                            st.causes[b.cause]++;
                            if (b.cause == vc) ++st.diagOk;
                            if (b.cause != "debut" && b.action != "observer") {
                                ++st.actions;
                                if (v < 10 && b.cause != vc) ++st.actionsDebutFausses;
                                // Un bon diagnostic apprend vraiment quelque chose (pas : 15 % de ce qui reste à gagner la 1re fois,
                                // 5 % ensuite) ; un faux diagnostic ne donne qu'un conseil général (1 %). « Plus court » raccourcit
                                // quoi qu'il arrive, et trop court abîme la chute.
                                const bool juste = b.cause == vc;
                                const Etat avantLecon = e;
                                st.actionsJustes += juste;
                                const double pas = juste ? (e.regles[b.cause]++ ? 0.05 : 0.15) : 0.01;
                                if (b.cause == "accroche") e.accroche += pas * (0.9 - e.accroche);
                                if (b.cause == "interet") e.chute += pas * (0.9 - e.chute);
                                if (b.cause == "diffusion") e.motcle += pas * (0.9 - e.motcle);
                                if (b.cause == "longueur") e.exces -= juste ? 0.6 * pas + 0.03 : 0.04;
                                if (!juste && gCoutFaux > 0) {  // on corrige ailleurs : le vrai défaut se creuse un peu
                                    if (vc == "accroche") e.accroche -= gCoutFaux * e.accroche;
                                    if (vc == "interet") e.chute -= gCoutFaux * e.chute;
                                    if (vc == "diffusion") e.motcle -= gCoutFaux * e.motcle;
                                    if (vc == "longueur") e.exces += gCoutFaux;
                                }
                                if (s == "essai" || s == "pl+essai")  // la leçon est à l'essai : elle s'applique dès la vidéo suivante
                                    if (b.cause != "sujet")
                                        e.essais.push_back({b.cause, e.fb.size() + 1, e.accroche - avantLecon.accroche, e.chute - avantLecon.chute,
                                                            e.motcle - avantLecon.motcle, e.exces - avantLecon.exces, juste});
                                if (b.action == "sujet") e.sujetFaible[sujet] = v + 20;
                                if (b.action == "refaire" && !retente && e.aRefaire.size() < 6) e.aRefaire.push_back(sujet);
                            }
                        } else verdict12[f.id] = b.verdict;
                    }
                    // l'atelier avec Claude fait progresser tout le monde pareil (1,5 % de l'écart à 0,8 par vidéo)
                    e.accroche += 0.015 * (0.8 - e.accroche), e.chute += 0.015 * (0.8 - e.chute), e.motcle += 0.015 * (0.8 - e.motcle), e.exces *= 0.985;
                    f.a3j.vues = v3;
                    f.vues3j = v3;
                    e.fb.push_back(f);
                    // leçons à l'essai : gardées si le chiffre visé a monté sur les 5 vidéos suivantes, sinon défaites
                    for (auto it = e.essais.begin(); it != e.essais.end();) {
                        const EssaiLecon r = EvaluerLecon(it->cause, e.fb, it->depuis);
                        if (r.verdict == "attente") {
                            ++it;
                            continue;
                        }
                        if (r.verdict == "retiree") {
                            e.accroche -= it->da, e.chute -= it->dc, e.motcle -= it->dm, e.exces -= it->de;
                            st.retirees++, st.retireesJustes += it->juste;
                        } else st.gardees++, st.gardeesJustes += it->juste;
                        it = e.essais.erase(it);
                    }
                    e.abonnes += 0.012 * v3;
                    auto& ps = e.parSujet[sujet];
                    ps.first += std::log1p(v3), ps.second++;
                    // --- bilan à 3 jours : est-il juste ? (il ne change rien mécaniquement : il écrit des leçons)
                    if (s != "sans") {
                        const Bilan3 b3 = JugerA3j(f, verdict12[f.id], RatioTroisJours(e.fb));
                        if (verdict12[f.id] == "bonne") {
                            ++st.bonnes;
                            st.confirmees += b3.verdict == "confirmee";
                            st.calees += b3.verdict == "calee";
                        }
                        if (verdict12[f.id] == "mauvaise") ++st.mauvaises3, st.reveils += b3.verdict == "reveil";
                    }
                    // --- résultats
                    st.n++, st.logv += std::log10(std::max(1.0, v3)), st.total += v3, st.c100k += v3 >= 1e5, st.c10k += v3 >= 1e4;
                    if (v >= nv - 30) st.fin.push_back(v3);
                }
                st.abonnes += e.abonnes;
            }
        }
        std::printf("\n=== %s ===\n", yt ? "YouTube Shorts (% regardé connu)" : "TikTok (pas de % regardé)");
        std::printf("%-8s %10s %12s %10s %10s %10s %10s %10s %12s\n", "strat", "méd.fin", "vues/compte", "≥10k", "≥100k", "abonnés", "mauvaises", "diag.ok", "fausses<10");
        for (const char* sn : strat) {
            Stats& st = S[sn];
            std::sort(st.fin.begin(), st.fin.end());
            const double med = st.fin.empty() ? 0 : st.fin[st.fin.size() / 2];
            std::printf("%-8s %10.0f %12.0f %10.2f %10.3f %10.0f %10.1f %9.0f%% %12.2f\n", sn, med, st.total / comptes, st.c10k / comptes, st.c100k / comptes,
                        st.abonnes / comptes, st.mauv / comptes, st.mauv ? 100 * st.diagOk / st.mauv : 0.0, st.actionsDebutFausses / comptes);
        }
        for (const char* sn : {"hasard", "bilan", "plusieurs", "essai", "pl+essai"}) {
            Stats& st = S[sn];
            std::printf("%s : leçons appliquées %.1f par compte, dont justes %.0f%%", sn, st.actions / comptes, 100 * st.actionsJustes / std::max(1.0, st.actions));
            if (st.gardees + st.retirees > 0)
                std::printf(" ; à l'essai : gardées %.0f%% (justes parmi elles %.0f%%), retirées %.0f%% (justes parmi elles %.0f%%)", 100 * st.gardees / (st.gardees + st.retirees),
                            100 * st.gardeesJustes / std::max(1.0, st.gardees), 100 * st.retirees / (st.gardees + st.retirees), 100 * st.retireesJustes / std::max(1.0, st.retirees));
            std::printf("\n");
            std::printf("%s : causes trouvées", sn);
            for (auto& [k, x] : st.causes) std::printf(" %s %.0f%%", k.c_str(), 100 * x / std::max(1.0, st.mauv));
            std::printf(" | vraies causes");
            for (auto& [k, x] : st.vraies) std::printf(" %s %.0f%%", k.c_str(), 100 * x / std::max(1.0, st.mauv));
            std::printf("\n  3 jours : bonnes à 12 h confirmées %.0f%%, calées %.0f%% ; mauvaises qui se réveillent %.1f%%\n",
                        100 * st.confirmees / std::max(1.0, st.bonnes), 100 * st.calees / std::max(1.0, st.bonnes), 100 * st.reveils / std::max(1.0, st.mauvaises3));
        }
    }
    return 0;
}
