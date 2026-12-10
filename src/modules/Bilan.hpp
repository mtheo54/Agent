// Bilan d'une vidéo publiée : OMNIS la juge à 12 h, puis à 3 jours si elle a bien démarré.
//
//  - À 12 h : bonne, moyenne ou mauvaise. La comparaison se fait avec SES vidéos précédentes, sur le même compte.
//    Pendant les 10 premières vidéos, il n'a pas de repère fiable pour les vues : un nouveau compte fait peu de vues,
//    c'est normal. Il juge alors ce que les gens ont fait de la vidéo : part regardée, j'aime, partages et
//    commentaires rapportés aux vues, avec des repères par défaut.
//  - Si elle est mauvaise, il cherche pourquoi (accroche, longueur, intérêt, sujet, diffusion) et change en
//    conséquence : une règle pour les prochains scripts, le sujet retenté autrement, ou un sujet mis de côté.
//  - Si elle est bonne (ou moyenne), il la revoit à 3 jours. A-t-elle continué de monter comme ses autres vidéos
//    (confirmée), ou s'est-elle arrêtée (calée) ? Une mauvaise qui décolle tard est notée aussi (réveil).
// Logique pure, testée par tools/sim/bilantest.cpp.
#pragma once

#include "modules/ContentPlan.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <map>
#include <string>
#include <vector>

namespace companion {

struct BilanConfig {
    int debut = 10;              // vidéos jugées sans repère de vues
    int repereTaux = 5;          // vidéos au moins pour prendre SES taux comme repère
    double pctVu = 45;           // repères par défaut : % regardé, j'aime / vue, partages / vue, commentaires / vue
    double likes = 0.05, partages = 0.004, commentaires = 0.003;
    double bonne = 1.25, mauvaise = 0.7;  // score (moyenne géométrique des rapports au repère)
    double croissance = 2.5;     // vues à 3 j / vues à 12 h attendues tant qu'il n'a pas 3 vidéos mesurées
    // prudent : une leçon seulement si la cause revient sur plusieurs vidéos ratées, puis mise à l'essai (retirée si
    // elle n'aide pas). Moins de leçons, moins de fausses. Voir tools/sim/bilansim_rapport.md pour quand ça vaut le coup.
    bool prudent = false;
};

inline BilanConfig LoadBilan(const std::filesystem::path& tiktokJson) {
    BilanConfig c;
    try {
        std::ifstream in(tiktokJson, std::ios::binary);
        const auto j = nlohmann::json::parse(in).value("bilan", nlohmann::json::object());
        c.debut = j.value("debut", c.debut);
        c.repereTaux = j.value("repere_taux", c.repereTaux);
        c.pctVu = j.value("pct_vu", c.pctVu);
        c.likes = j.value("likes", c.likes);
        c.partages = j.value("partages", c.partages);
        c.commentaires = j.value("commentaires", c.commentaires);
        c.bonne = j.value("bonne", c.bonne);
        c.mauvaise = j.value("mauvaise", c.mauvaise);
        c.croissance = j.value("croissance", c.croissance);
        c.prudent = j.value("prudent", c.prudent);
    } catch (const std::exception&) {
    }
    return c;
}

struct Bilan12 {
    std::string verdict;  // bonne, moyenne, mauvaise, inconnu (pas de chiffres)
    bool debut = false;   // jugée sans repère de vues (premières vidéos du compte)
    double score = 0;
    struct Mesure {
        std::string nom;
        double valeur = -1, repere = -1, rapport = 1;
    };
    std::vector<Mesure> mesures;
    std::string cause;    // accroche, longueur, interet, sujet, diffusion, debut (rien à corriger), vide si pas mauvaise
    std::string pourquoi; // ce qu'il en comprend
    std::string action;   // refaire, regle, sujet, rien
    std::string regle;    // la consigne pour les prochains scripts
    // diagnostic sur plusieurs vidéos (JugerA12hPlusieurs)
    std::string causeVideo;  // ce que cette vidéo seule accusait
    bool confirmee = false;  // la cause revient sur les dernières vidéos ratées : la leçon est apprise
    struct Reperes {
        double pct = -1, vues = -1, duree = -1;
    } refs;
};

namespace bilan_detail {
inline double Median(std::vector<double> v) {
    if (v.empty()) return -1;
    std::ranges::sort(v);
    return v.size() % 2 ? v[v.size() / 2] : (v[v.size() / 2 - 1] + v[v.size() / 2]) / 2;
}
inline double Taux(double x, double vues) { return x >= 0 && vues > 0 ? x / vues : -1; }
inline std::string Pct(double x, int dec = 1) {
    char b[32];
    std::snprintf(b, sizeof b, "%.*f %%", dec, x * 100);
    return b;
}
inline std::string Nb(double x) { return std::to_string(static_cast<long long>(std::llround(x))); }
}  // namespace bilan_detail

// Les indices d'une vidéo (ou de plusieurs, moyennés) : rapports au repère, -1 si inconnu.
struct Indices {
    double rv = -1, rp = -1, rl = -1, rs = -1, pct = -1;
    bool plusLongue = false, debut = false;
};

// La cause, lue dans l'ordre où le spectateur vit la vidéo.
inline std::string CauseDe(const Indices& x) {
    const double react = x.rl < 0 && x.rs < 0 ? -1 : x.rl < 0 ? x.rs : x.rs < 0 ? x.rl : std::sqrt(x.rl * x.rs);
    if (x.rp >= 0 && x.rp < 0.8) return !x.plusLongue && ((x.pct >= 0 && x.pct < 35) || x.rp < 0.6) ? "accroche" : "longueur";
    if (react >= 0 && react < 0.7) return x.rv >= 0 && x.rv < 0.7 ? "sujet" : "interet";
    if (x.rv >= 0 && x.rv < 0.7) return x.rp < 0 && x.plusLongue ? "longueur" : "diffusion";
    return x.debut ? "debut" : "flou";
}

// Les textes (pourquoi, action, règle) d'une cause.
inline void Expliquer(Bilan12& b, const std::string& cause, const Feedback& f, const Bilan12::Reperes& rf) {
    using namespace bilan_detail;
    const auto& a = f.a12h;
    b.refs = rf;
    b.cause = cause == "flou" ? "interet" : cause;
    if (cause == "accroche") {
        b.pourquoi = "les gens partent tout de suite : " + Nb(a.pctVu) + " % regardés en moyenne, contre " + Nb(rf.pct) +
                     " % d'habitude. Les 2 premières secondes ne retiennent pas.";
        b.action = "refaire";
        b.regle = "Accroche : la promesse ou le résultat dans la première seconde, à l'écran ET à voix haute, sans introduction.";
    } else if (cause == "longueur") {
        b.pourquoi = a.pctVu >= 0 ? "le début tient mais ils décrochent avant la fin (" + Nb(a.pctVu) + " % regardés" +
                                        (f.duree > 0 ? " sur " + Nb(f.duree) + " s" : "") + ") : c'est trop long ou le milieu traîne."
                                  : "peu montrée alors que ceux qui l'ont vue ont aimé, et elle dure " + Nb(f.duree) + " s contre " + Nb(rf.duree) +
                                        " s d'habitude : ils décrochent avant la fin, et TikTok arrête de la pousser.";
        b.action = "regle";
        b.regle = "Plus court : une idée par phrase, coupe tout ce qui ne sert pas la chute, vise 20 % de durée en moins.";
    } else if (cause == "sujet") {
        b.pourquoi = "peu de vues et ceux qui l'ont vue n'ont presque pas réagi (" + Pct(Taux(a.likes, a.vues)) + " de j'aime) : le sujet "
                     "n'intéresse pas ce public.";
        b.action = "sujet";
        b.regle = "Sujet « " + f.sujet + " » : mis de côté pour un moment, il n'accroche pas ce public.";
    } else if (cause == "interet") {
        b.pourquoi = "ils la regardent mais ne réagissent pas (" + Pct(Taux(a.likes, a.vues)) + " de j'aime, " + Pct(Taux(a.partages, a.vues), 2) +
                     " de partages) : pas de chute, rien à partager ni à commenter.";
        b.action = "refaire";
        b.regle = "Chute : finir sur un résultat surprenant, une vanne ou une question qui donne envie de répondre, pas sur un résumé.";
    } else if (cause == "diffusion") {
        b.pourquoi = "ceux qui l'ont vue ont aimé, mais TikTok l'a peu montrée (" + Nb(a.vues) + " vues contre " + Nb(rf.vues) +
                     " d'habitude) : légende, hashtags, heure ou mot-clé du sujet.";
        b.action = "refaire";
        b.regle = "Légende et texte à l'écran : le mot-clé que les gens cherchent, dit dans les 3 premières secondes ; hashtags précis.";
    } else if (cause == "debut") {
        b.pourquoi = "les chiffres sont bas, mais c'est un compte qui démarre : rien ne permet encore d'accuser la vidéo.";
        b.action = "rien";
        b.regle.clear();
    } else {
        b.pourquoi = "tout est un peu en dessous, sans cause nette.";
        b.action = "regle";
        b.regle = "Une seule promesse par vidéo, tenue vite, et une chute nette.";
    }
}

// avant : les vidéos du même compte publiées avant celle-ci, avec leurs chiffres à 12 h.
inline Bilan12 JugerA12h(const BilanConfig& c, const Feedback& f, const std::vector<Feedback>& avant) {
    using namespace bilan_detail;
    Bilan12 b;
    const auto& a = f.a12h;
    if (a.vues < 0) {
        b.verdict = "inconnu";
        return b;
    }
    std::vector<double> hv, hp, hl, hs, hc, hd;
    for (const auto& x : avant) {
        if (x.a12h.vues < 0 || x.id == f.id) continue;
        hv.push_back(x.a12h.vues);
        if (x.a12h.pctVu >= 0) hp.push_back(x.a12h.pctVu);
        if (x.duree > 0) hd.push_back(x.duree);
        if (const double t = Taux(x.a12h.likes, x.a12h.vues); t >= 0) hl.push_back(t);
        if (const double t = Taux(x.a12h.partages, x.a12h.vues); t >= 0) hs.push_back(t);
        if (const double t = Taux(x.a12h.commentaires, x.a12h.vues); t >= 0) hc.push_back(t);
    }
    b.debut = static_cast<int>(hv.size()) < c.debut;
    const auto rep = [&](const std::vector<double>& h, double defaut) { return static_cast<int>(h.size()) >= c.repereTaux ? Median(h) : defaut; };
    double sw = 0, sl = 0;
    const auto add = [&](const char* nom, double v, double r, double w) {
        if (v < 0 || r <= 0) return;
        const double q = std::clamp(std::max(v, 1e-6) / r, 0.1, 10.0);
        b.mesures.push_back({nom, v, r, q});
        sw += w, sl += w * std::log(q);
    };
    if (!b.debut) add("vues", a.vues, Median(hv), 2);  // avant 10 vidéos, les vues ne disent rien : un nouveau compte part de zéro
    add("regardé", a.pctVu, rep(hp, c.pctVu), 2);
    // Les taux d'un tout petit nombre de vues sont du bruit : 50 vues au moins.
    if (a.vues >= 50) {
        add("j'aime", Taux(a.likes, a.vues), rep(hl, c.likes), 1);
        add("partages", Taux(a.partages, a.vues), rep(hs, c.partages), 1);
        add("commentaires", Taux(a.commentaires, a.vues), rep(hc, c.commentaires), 0.5);
    }
    if (sw == 0) {
        b.verdict = "inconnu";
        return b;
    }
    b.score = std::exp(sl / sw);
    b.verdict = b.score >= c.bonne ? "bonne" : b.score <= c.mauvaise ? "mauvaise" : "moyenne";
    if (b.verdict != "mauvaise") return b;

    // Pourquoi : la mesure qui décroche le plus, lue dans l'ordre où le spectateur vit la vidéo.
    const auto r = [&](const char* nom) {
        for (const auto& m : b.mesures)
            if (m.nom == nom) return m.rapport;
        return -1.0;
    };
    Indices x;
    x.rv = r("vues"), x.rp = r("regardé"), x.rl = r("j'aime"), x.rs = r("partages"), x.pct = a.pctVu, x.debut = b.debut;
    // Plus longue que d'habitude (≥ 15 %) : si les gens décrochent, la durée est le premier suspect, avant l'accroche.
    x.plusLongue = f.duree > 0 && static_cast<int>(hd.size()) >= 3 && f.duree >= 1.15 * Median(hd);
    Expliquer(b, CauseDe(x), f, {rep(hp, c.pctVu), Median(hv), Median(hd)});
    return b;
}

// --- Diagnostic sur plusieurs vidéos ratées -------------------------------------------------------------------
// Une vidéo ratée seule ment souvent : quelques centaines de vues, des taux qui sont surtout du hasard. OMNIS
// n'apprend une leçon que si la cause revient : il relit ses dernières vidéos ratées, moyenne leurs chiffres et les
// compare aux repères de la niche (pas seulement à lui-même : un défaut permanent ne se voit pas en se comparant à
// soi). Sinon il note la cause « à confirmer » et attend la prochaine.
struct Recurrence {
    std::string cause;  // vide : rien qui revient
    int votes = 0, ratees = 0;
    std::string commune;  // la cause des chiffres moyennés
};

// hist : les vidéos du compte dans l'ordre de publication, la vidéo jugée en dernier.
// Ce qui distingue ses vidéos ratées des autres, sur les `fenetre` dernières : pour chaque chiffre, l'écart entre la
// moyenne des ratées et celle des autres, en écarts types. Le chiffre qui sépare le plus est la cause commune.
inline Recurrence CauseRecurrente(const BilanConfig& c, const std::vector<Feedback>& hist, int fenetre = 20, int maxRatees = 6) {
    using namespace bilan_detail;
    Recurrence rc;
    const int n = static_cast<int>(hist.size());
    struct V {
        bool ratee = false;
        std::string cause;
        double vues = -1, pct = -1, react = -1, duree = -1;  // log
    };
    std::vector<V> vs;
    for (int k = std::max(0, n - fenetre); k < n; ++k) {
        const Feedback& f = hist[static_cast<std::size_t>(k)];
        const std::vector<Feedback> avant(hist.begin(), hist.begin() + k);
        const Bilan12 b = JugerA12h(c, f, avant);
        if (b.verdict == "inconnu") continue;
        V v;
        v.ratee = b.verdict == "mauvaise" && b.cause != "debut";
        v.cause = b.cause;
        for (const auto& m : b.mesures)
            if (m.nom == "vues") v.vues = std::log(m.rapport);
        const auto& a = f.a12h;
        if (a.pctVu > 0) v.pct = std::log(a.pctVu);
        const double tl = Taux(a.likes, a.vues), ts = Taux(a.partages, a.vues);
        if (a.vues >= 50 && tl >= 0 && ts >= 0) v.react = 0.5 * (std::log(std::max(tl, 1e-4)) + std::log(std::max(ts, 1e-5)));
        if (f.duree > 0) v.duree = std::log(f.duree);
        vs.push_back(v);
    }
    std::vector<const V*> rat;
    for (const auto& v : vs)
        if (v.ratee) rat.push_back(&v);
    if (static_cast<int>(rat.size()) > maxRatees) rat.erase(rat.begin(), rat.end() - maxRatees);
    rc.ratees = static_cast<int>(rat.size());
    if (rc.ratees < 2) return rc;
    // écart ratées / autres, en écarts types (négatif = plus bas chez les ratées)
    const auto ecart = [&](double V::*champ) -> double {
        double sr = 0, so = 0, nr = 0, no = 0;
        std::vector<double> tout;
        for (const auto& v : vs) {
            const double x = v.*champ;
            if (x == -1) continue;
            tout.push_back(x);
            if (v.ratee) sr += x, ++nr;
            else so += x, ++no;
        }
        if (nr < 2 || no < 3) return 0;
        double m = 0, var = 0;
        for (double x : tout) m += x;
        m /= static_cast<double>(tout.size());
        for (double x : tout) var += (x - m) * (x - m);
        const double sd = std::sqrt(var / static_cast<double>(tout.size()));
        return sd > 1e-9 ? (sr / nr - so / no) / sd : 0;
    };
    const double zp = ecart(&V::pct), zr = ecart(&V::react), zv = ecart(&V::vues), zd = ecart(&V::duree);
    // chaque cause : ce qui la trahit
    const std::pair<double, const char*> s[] = {
        {-zp - std::max(0.0, zd), "accroche"},                                   // regardée moins longtemps, sans être plus longue
        {zd + (zp < 0 ? -0.5 * zp : 0.0), "longueur"},                           // plus longue que les autres (et moins regardée)
        {-zr, "interet"},                                                        // moins de réactions
        {-zv - std::max(0.0, -zr) - std::max(0.0, -zp) - std::max(0.0, zd), "diffusion"},  // moins de vues, rien d'autre
    };
    const auto* best = std::max_element(std::begin(s), std::end(s));
    if (best->first >= 0.8) rc.commune = best->second;
    std::map<std::string, int> votes;
    for (const auto* v : rat)
        if (v->cause != "sujet") votes[v->cause]++;
    if (!rc.commune.empty()) rc.cause = rc.commune, rc.votes = votes[rc.commune];
    return rc;
}

// Le bilan à 12 h avec le diagnostic sur plusieurs vidéos : la cause n'entraîne une leçon que si elle est confirmée.
// avant : les vidéos publiées avant celle-ci (même compte, dans l'ordre).
inline Bilan12 JugerA12hPlusieurs(const BilanConfig& c, const Feedback& f, const std::vector<Feedback>& avant) {
    using namespace bilan_detail;
    Bilan12 b = JugerA12h(c, f, avant);
    if (b.verdict != "mauvaise" || b.cause == "debut") return b;
    b.causeVideo = b.cause;
    std::vector<Feedback> hist = avant;
    hist.push_back(f);
    const Recurrence rc = CauseRecurrente(c, hist);
    if (b.cause == "sujet") {
        // un sujet n'est mis de côté qu'après 2 vidéos ratées dessus (parmi ses 3 dernières)
        int ratesSujet = 0, vus = 0;
        for (auto it = avant.rbegin(); it != avant.rend() && vus < 3; ++it) {
            if (it->sujet != f.sujet) continue;
            ++vus;
            const std::vector<Feedback> av(avant.begin(), it.base() - 1);
            const Bilan12 p = JugerA12h(c, *it, av);
            ratesSujet += p.verdict == "mauvaise";
        }
        b.confirmee = ratesSujet >= 1;
    } else if (!rc.cause.empty()) {
        b.confirmee = true;
        if (rc.cause != b.cause) {
            const std::string ici = b.cause;
            Expliquer(b, rc.cause, f, b.refs);
            b.pourquoi = "sur mes " + std::to_string(rc.ratees) + " dernières vidéos ratées, c'est « " + rc.cause + " » qui revient (" +
                         std::to_string(rc.votes) + " fois) ; celle-ci seule aurait accusé « " + ici + " ». " + b.pourquoi;
        } else
            b.pourquoi = "confirmé sur " + std::to_string(rc.votes) + " de mes " + std::to_string(rc.ratees) + " dernières vidéos ratées : " + b.pourquoi;
    }
    if (!b.confirmee) {
        b.pourquoi = "à confirmer (une seule vidéo ne suffit pas) : " + b.pourquoi;
        b.action = "observer";
        b.regle.clear();
    }
    return b;
}

// --- Leçons à l'essai -----------------------------------------------------------------------------------------
// Un diagnostic se trompe souvent (les chiffres d'une vidéo sont pleins de hasard). Une leçon n'est donc qu'une
// hypothèse : OMNIS l'applique, puis compare les `n` vidéos d'après aux `n` d'avant sur le chiffre qu'elle devait
// améliorer. Comme tout monte avec le temps (il progresse, le compte grandit), il retranche ce qu'a fait un chiffre
// témoin que la leçon ne touche pas : seule la différence compte. Mieux : il la garde. Sinon il la retire.
struct EssaiLecon {
    std::string verdict;  // gardee, retiree, attente
    double gain = 0;      // progrès du chiffre visé, moins celui du témoin (log)
    std::string chiffre, temoin;
};

namespace bilan_detail {
// log d'un chiffre d'une vidéo : pct (% regardé), react (j'aime et partages par vue), vues ; NaN si inconnu.
inline double Chiffre(const std::string& quoi, const Feedback& f) {
    const auto& a = f.a12h;
    const double nan = std::nan("");
    if (a.vues < 0) return nan;
    if (quoi == "pct") return a.pctVu > 0 ? std::log(a.pctVu) : nan;
    if (quoi == "react") {
        const double tl = Taux(a.likes, a.vues), ts = Taux(a.partages, a.vues);
        return a.vues >= 50 && tl >= 0 && ts >= 0 ? 0.5 * (std::log(std::max(tl, 1e-4)) + std::log(std::max(ts, 1e-5))) : nan;
    }
    return std::log(std::max(1.0, a.vues));
}
}  // namespace bilan_detail

// hist : toutes les vidéos dans l'ordre ; depuis : index de la première vidéo faite AVEC la leçon.
inline EssaiLecon EvaluerLecon(const std::string& cause, const std::vector<Feedback>& hist, std::size_t depuis, int n = 5) {
    using namespace bilan_detail;
    EssaiLecon e;
    const std::size_t N = static_cast<std::size_t>(n);
    if (hist.size() < depuis + N || depuis < N) {
        e.verdict = hist.size() < depuis + N ? "attente" : "gardee";  // pas d'avant : on ne peut pas juger, on garde
        return e;
    }
    const auto moy = [&](const std::string& quoi, std::size_t a, std::size_t b, int& k) {
        double s = 0;
        k = 0;
        for (std::size_t i = a; i < b; ++i)
            if (const double x = Chiffre(quoi, hist[i]); !std::isnan(x)) s += x, ++k;
        return k ? s / k : 0.0;
    };
    const auto delta = [&](const std::string& quoi, bool& ok) {
        int ka = 0, kb = 0;
        const double av = moy(quoi, depuis - N, depuis, ka), ap = moy(quoi, depuis, depuis + N, kb);
        ok = ka >= 2 && kb >= 2;
        return ap - av;
    };
    bool okP = false, okR = false, okV = false;
    const double dP = delta("pct", okP), dR = delta("react", okR), dV = delta("vues", okV);
    double vise = 0, temoin = 0;
    bool okVise = false, okTemoin = false;
    if ((cause == "accroche" || cause == "longueur") && okP) vise = dP, okVise = true, e.chiffre = "% regardé", temoin = dR, okTemoin = okR, e.temoin = "réactions";
    else if (cause == "interet") vise = dR, okVise = okR, e.chiffre = "réactions", temoin = okP ? dP : dV, okTemoin = okP || okV, e.temoin = okP ? "% regardé" : "vues";
    else vise = dV, okVise = okV, e.chiffre = "vues", temoin = dR, okTemoin = okR, e.temoin = "réactions";
    if (!okVise) {
        e.verdict = "gardee";  // rien pour juger : la leçon reste (elle reste une simple consigne)
        return e;
    }
    e.gain = vise - (okTemoin ? temoin : 0.1);  // sans témoin, il faut au moins +10 %
    e.verdict = e.gain > 0 ? "gardee" : "retiree";
    return e;
}

struct Bilan3 {
    std::string verdict;  // confirmee, normale, calee, reveil, vide (rien à dire)
    double croissance = -1, attendu = -1;
    std::string texte;
};

// attendu : la croissance 12 h → 3 j habituelle de la chaîne (RatioTroisJours sans cette vidéo).
inline Bilan3 JugerA3j(const Feedback& f, const std::string& verdict12, double attendu) {
    using namespace bilan_detail;
    Bilan3 b;
    if (f.a12h.vues <= 0 || f.a3j.vues < 0) return b;
    b.croissance = f.a3j.vues / f.a12h.vues, b.attendu = attendu;
    char g[64];
    std::snprintf(g, sizeof g, "×%.1f en 3 jours (d'habitude ×%.1f)", b.croissance, attendu);
    if (verdict12 == "mauvaise") {
        if (b.croissance >= 2 * attendu) {
            b.verdict = "reveil";
            b.texte = "Elle a démarré tard : " + Nb(f.a3j.vues) + " vues, " + g + ". Une vidéo ne se juge pas définitivement à 12 h.";
        }
        return b;
    }
    if (b.croissance >= 0.9 * attendu) {
        b.verdict = "confirmee";
        b.texte = "Confirmée : " + Nb(f.a3j.vues) + " vues, " + g + ". Ce qui a marché ici est à refaire.";
    } else if (b.croissance < std::max(1.3, 0.5 * attendu)) {
        b.verdict = "calee";
        b.texte = "Elle a bien démarré puis s'est arrêtée : " + Nb(f.a3j.vues) + " vues, " + g +
                  ". TikTok l'a testée puis ne l'a plus poussée : la fin ne retient pas ou rien ne donne envie de la partager.";
    } else {
        b.verdict = "normale";
        b.texte = Nb(f.a3j.vues) + " vues, " + g + ".";
    }
    return b;
}

// Texte court pour toi et pour ses leçons.
inline std::string Bilan12Texte(const Feedback& f, const Bilan12& b) {
    using namespace bilan_detail;
    if (b.verdict == "inconnu") return {};
    std::string s = "« " + f.titre + " » à 12 h : " + Nb(f.a12h.vues) + " vues";
    for (const auto& m : b.mesures)
        if (m.nom == "regardé") s += ", " + Nb(m.valeur) + " % regardés";
    s += b.verdict == "bonne" ? " — bonne" : b.verdict == "moyenne" ? " — moyenne" : " — mauvaise";
    if (b.debut) s += " (compte qui démarre : jugée sur les réactions, pas sur les vues)";
    s += ".";
    if (b.verdict != "mauvaise") s += " Je la revois dans 3 jours.";
    else if (!b.pourquoi.empty()) s += " Pourquoi : " + b.pourquoi;
    return s;
}

}  // namespace companion
