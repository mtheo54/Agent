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
    const double rv = r("vues"), rp = r("regardé"), rl = r("j'aime"), rs = r("partages");
    const double react = rl < 0 && rs < 0 ? -1 : rl < 0 ? rs : rs < 0 ? rl : std::sqrt(rl * rs);
    // Plus longue que d'habitude (≥ 15 %) : si les gens décrochent, la durée est le premier suspect, avant l'accroche.
    const bool plusLongue = f.duree > 0 && static_cast<int>(hd.size()) >= 3 && f.duree >= 1.15 * Median(hd);
    if (rp >= 0 && rp < 0.8) {
        if (!plusLongue && (a.pctVu < 35 || rp < 0.6)) {
            b.cause = "accroche";
            b.pourquoi = "les gens partent tout de suite : " + Nb(a.pctVu) + " % regardés en moyenne, contre " + Nb(rep(hp, c.pctVu)) +
                         " % d'habitude. Les 2 premières secondes ne retiennent pas.";
            b.action = "refaire";
            b.regle = "Accroche : la promesse ou le résultat dans la première seconde, à l'écran ET à voix haute, sans introduction.";
        } else {
            b.cause = "longueur";
            b.pourquoi = "le début tient mais ils décrochent avant la fin (" + Nb(a.pctVu) + " % regardés" +
                         (f.duree > 0 ? " sur " + Nb(f.duree) + " s" : "") + ") : c'est trop long ou le milieu traîne.";
            b.action = "regle";
            b.regle = "Plus court : une idée par phrase, coupe tout ce qui ne sert pas la chute, vise 20 % de durée en moins.";
        }
    } else if (react >= 0 && react < 0.7) {
        if (rv >= 0 && rv < 0.7) {
            b.cause = "sujet";
            b.pourquoi = "peu de vues et ceux qui l'ont vue n'ont presque pas réagi (" + Pct(Taux(a.likes, a.vues)) + " de j'aime) : le sujet "
                         "n'intéresse pas ce public.";
            b.action = "sujet";
            b.regle = "Sujet « " + f.sujet + " » : mis de côté pour un moment, il n'accroche pas ce public.";
        } else {
            b.cause = "interet";
            b.pourquoi = "ils la regardent mais ne réagissent pas (" + Pct(Taux(a.likes, a.vues)) + " de j'aime, " + Pct(Taux(a.partages, a.vues), 2) +
                         " de partages) : pas de chute, rien à partager ni à commenter.";
            b.action = "refaire";
            b.regle = "Chute : finir sur un résultat surprenant, une vanne ou une question qui donne envie de répondre, pas sur un résumé.";
        }
    } else if (rv >= 0 && rv < 0.7 && rp < 0 && plusLongue) {
        // sans « % regardé » (TikTok) : peu montrée mais aimée, et plus longue que d'habitude -> le décrochage la freine
        b.cause = "longueur";
        b.pourquoi = "peu montrée alors que ceux qui l'ont vue ont aimé, et elle dure " + Nb(f.duree) + " s contre " + Nb(Median(hd)) +
                     " s d'habitude : ils décrochent avant la fin, et TikTok arrête de la pousser.";
        b.action = "regle";
        b.regle = "Plus court : une idée par phrase, coupe tout ce qui ne sert pas la chute, vise 20 % de durée en moins.";
    } else if (rv >= 0 && rv < 0.7) {
        b.cause = "diffusion";
        b.pourquoi = "ceux qui l'ont vue ont aimé, mais TikTok l'a peu montrée (" + Nb(a.vues) + " vues contre " + Nb(Median(hv)) +
                     " d'habitude) : légende, hashtags, heure ou mot-clé du sujet.";
        b.action = "refaire";
        b.regle = "Légende et texte à l'écran : le mot-clé que les gens cherchent, dit dans les 3 premières secondes ; hashtags précis.";
    } else if (b.debut) {
        b.cause = "debut";
        b.pourquoi = "les chiffres sont bas, mais c'est un compte qui démarre : rien ne permet encore d'accuser la vidéo.";
        b.action = "rien";
    } else {
        b.cause = "interet";
        b.pourquoi = "tout est un peu en dessous, sans cause nette.";
        b.action = "regle";
        b.regle = "Une seule promesse par vidéo, tenue vite, et une chute nette.";
    }
    return b;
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
