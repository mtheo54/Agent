#pragma once
// Le labo d'OMNIS : il découvre LUI-MÊME ce qui fait percer SA chaîne TikTok.
//
// Chaque vidéo est une expérience : un bras par levier (type d'accroche, de fin, durée, heure, légende, hashtags,
// première image, origine du sujet ; voir « labo » dans assets/persona/tiktok.json). Quand les chiffres reviennent,
// la vidéo reçoit une récompense RELATIVE à sa chaîne (vues en doublements par rapport aux 15 vidéos précédentes,
// rétention, taux de partage ; la haine est une pénalité, jamais un succès). Chaque bras accumule ces récompenses,
// les plus anciennes comptant de moins en moins (l'algorithme change). Pour la vidéo suivante, il tire chaque levier
// par échantillonnage de Thompson : il exploite ce qui marche et continue d'essayer ce qui est encore incertain.
// Les leviers sont tirés indépendamment (plan factoriel) : chaque vidéo renseigne tous les leviers à la fois.
//
// Ce qu'il lit sur le web (fonctionnement de l'algorithme) ne donne qu'un petit avantage de départ (±0,15), vite
// remplacé par ses propres chiffres. Une découverte n'est annoncée que si elle est sûre à 85 % au moins.
// Logique pure : testée sous Linux (tools/sim/labtest.cpp, tools/sim/tiktoksim.mjs).

#include "modules/ContentPlan.hpp"

#include <cmath>
#include <functional>
#include <map>
#include <random>
#include <string>
#include <vector>

namespace companion {

struct LabArm {
    std::string id, nom, consigne;
    double prior = 0;  // en log2 des vues
};
struct LabLever {
    std::string id, nom, qui;  // qui : « omnis » (script) ou « diffusion » (montage, publication)
    std::vector<LabArm> bras;
    bool lasse = false;  // une formule répétée lasse le public (accroche, fin, première image) : voir VarierRule
    [[nodiscard]] const LabArm* Arm(const std::string& a) const {
        for (const auto& x : bras)
            if (x.id == a) return &x;
        return nullptr;
    }
};
// Quand abandonner un compte : jamais avant minVideos ; « ne décolle pas » = vidéo médiane des `fenetre` dernières sous
// vuesMin, sans progrès, et même les meilleures plafonnent ; « effondrement » = vues divisées par 4 depuis `chute`
// vidéos sans remonter (un bridage passager de 2 semaines ne suffit pas).
struct AccountRule {
    int minVideos = 60, fenetre = 30, chute = 40;
    double vuesMin = 300;
    double quantile = 0.5;  // 0,5 : la vidéo médiane ; 0,8 : ses meilleures (un compte mort ne perce jamais, un compte normal parfois)
};
// Changements d'algorithme : à chaque séance, il cherche si un levier ne se comporte plus comme avant (test de
// rupture sur les `fenetreMax` dernières vidéos, par pas de `pas`). Si oui, les vidéos d'avant ne comptent plus pour
// ce levier : il le réapprend à partir de zéro, sans oublier les autres.
struct RuptureRule {
    bool actif = true;
    int fenetreMax = 200, pas = 10, minApres = 15;
    double seuil = 3;  // -log10 de la probabilité que le changement vu soit du hasard (3 : une chance sur 1 000)
};
// Paliers : une vidéo qui passe 100 000 ou 1 000 000 de vues reçoit un bonus de récompense (le plus haut palier atteint).
struct LabPalier {
    double vues = 0, bonus = 0;
};
// « Partie 2 » : une vidéo récente qui a fait `facteur` fois la médiane de la chaîne (et au moins vuesMin) peut avoir
// une suite, `max` fois au plus. Le labo mesure si ça paie (bras « suite » de l'origine du sujet).
struct SuiteRule {
    bool actif = true;
    double facteur = 4, vuesMin = 20000;
    int max = 2, recentes = 12;
};
// Exploiter quand ça marche : si au moins `part` des `fenetre` dernières vidéos du compte ont passé le premier palier
// (100 000 vues), l'exploration est multipliée par `facteur` (le ré-essai aussi). Quand ça retombe (changement
// d'algorithme, lassitude), elle revient d'elle-même. Simulation : à talent élevé, OMNIS explorait trop (cockpitsim).
struct ExploitRule {
    bool actif = false;
    int fenetre = 20;
    double part = 0.15, facteur = 0.5;
};
// Varier : une formule (bras d'un levier « lasse ») utilisée sur plus de `seuil` des `fenetre` dernières vidéos du
// compte perd `penalite` × l'excès dans le choix. Il alterne alors ses meilleures formules, comme le fait un
// planificateur à règles (« varie tes accroches »), au lieu d'user la meilleure jusqu'à la corde.
struct VarierRule {
    bool actif = false;
    int fenetre = 30;
    double seuil = 0.45, penalite = 1.0;
};
// Protéger le compte : après une vidéo envahie par la haine (part toxique >= `toxique` sur l'une des `recentes`
// dernières), ou juste après une percée (>= `percee` vues : les raids suivent la visibilité), la vidéo suivante sort
// commentaires fermés (TikTok : disable_comment). Moins de prise pour un raid et ses signalements en masse.
struct ProtectRule {
    bool actif = false;
    double toxique = 0.45, percee = 0;  // percee 0 : pas de fermeture préventive
    int recentes = 2, minCommentaires = 20;  // sur peu de commentaires, un ou deux haineux ne font pas un raid
};
inline constexpr double kLabExplore = 0.4;  // ampleur des tirages de Thompson (1 = pur)
inline constexpr double kLabRetest = 0.1;   // part des vidéos où un levier reprend son bras le moins mesuré (voir ChooseArms)
struct LabConfig {
    double oubli = 0.985, explore = kLabExplore, retest = kLabRetest;
    double retention = 0.02;  // poids d'un point de rétention (% regardé) dans la récompense : moins bruité que les vues
    double heritage = 0.5;    // poids des vidéos des anciens comptes (même algorithme, public un peu différent) ; 0 : petit avantage de départ seulement
    AccountRule compte;
    RuptureRule ruptures;
    std::vector<LabPalier> paliers;
    SuiteRule suite;
    ExploitRule exploite;
    VarierRule varier;
    ProtectRule protege;
    bool sujets = true;  // les idées de la banque sortent selon ce que leur sujet fait sur la chaîne
    std::vector<LabLever> leviers;
    [[nodiscard]] const LabLever* Lever(const std::string& l) const {
        for (const auto& x : leviers)
            if (x.id == l) return &x;
        return nullptr;
    }
    [[nodiscard]] bool Empty() const { return leviers.empty(); }
};

inline LabConfig ParseLab(const nlohmann::json& root) {
    LabConfig c;
    try {
        const auto& l = root.value("labo", nlohmann::json::object());
        c.oubli = std::clamp(l.value("oubli", 0.985), 0.8, 1.0);
        c.explore = std::clamp(l.value("explore", kLabExplore), 0.0, 2.0);
        c.retest = std::clamp(l.value("retest", kLabRetest), 0.0, 0.5);
        c.sujets = l.value("sujets", true);
        c.retention = std::clamp(l.value("retention", 0.02), 0.0, 0.5);
        c.heritage = std::clamp(l.value("heritage", 0.5), 0.0, 1.0);
        if (const auto& r = l.value("ruptures", nlohmann::json::object()); r.is_object()) {
            c.ruptures.actif = r.value("actif", true);
            c.ruptures.fenetreMax = std::clamp(r.value("fenetre_max", 200), 30, 600);
            c.ruptures.pas = std::clamp(r.value("pas", 10), 2, 50);
            c.ruptures.minApres = std::clamp(r.value("min_apres", 15), 8, 100);
            c.ruptures.seuil = std::clamp(r.value("seuil", 3.0), 1.0, 30.0);
        }
        for (const auto& x : l.value("paliers", nlohmann::json::array()))
            if (x.is_object() && x.value("vues", 0.0) > 0) c.paliers.push_back({x.value("vues", 0.0), std::clamp(x.value("bonus", 0.0), 0.0, 3.0)});
        if (const auto& x = l.value("suite", nlohmann::json::object()); x.is_object()) {
            c.suite.actif = x.value("actif", true);
            c.suite.facteur = std::clamp(x.value("facteur", 4.0), 1.5, 100.0);
            c.suite.vuesMin = std::clamp(x.value("vues_min", 20000.0), 0.0, 1e8);
            c.suite.max = std::clamp(x.value("max", 2), 0, 10);
            c.suite.recentes = std::clamp(x.value("recentes", 12), 1, 100);
        }
        if (const auto& a = l.value("abandon", nlohmann::json::object()); a.is_object()) {
            c.compte.minVideos = std::clamp(a.value("min_videos", 60), 30, 500);
            c.compte.fenetre = std::clamp(a.value("fenetre", 30), 10, 100);
            c.compte.chute = std::clamp(a.value("chute", 40), 20, 200);
            c.compte.vuesMin = std::clamp(a.value("vues_min", 300.0), 10.0, 1e6);
            c.compte.quantile = std::clamp(a.value("quantile", 0.5), 0.1, 0.95);
        }
        if (const auto& x = l.value("exploite", nlohmann::json::object()); x.is_object()) {
            c.exploite.actif = x.value("actif", false);
            c.exploite.fenetre = std::clamp(x.value("fenetre", 20), 5, 200);
            c.exploite.part = std::clamp(x.value("part", 0.15), 0.01, 1.0);
            c.exploite.facteur = std::clamp(x.value("facteur", 0.5), 0.0, 1.0);
        }
        if (const auto& x = l.value("varier", nlohmann::json::object()); x.is_object()) {
            c.varier.actif = x.value("actif", false);
            c.varier.fenetre = std::clamp(x.value("fenetre", 30), 5, 200);
            c.varier.seuil = std::clamp(x.value("seuil", 0.45), 0.1, 1.0);
            c.varier.penalite = std::clamp(x.value("penalite", 1.0), 0.0, 10.0);
        }
        if (const auto& x = l.value("protection", nlohmann::json::object()); x.is_object()) {
            c.protege.actif = x.value("actif", false);
            c.protege.toxique = std::clamp(x.value("toxique", 0.45), 0.01, 1.0);
            c.protege.minCommentaires = std::clamp(x.value("min_commentaires", 20), 0, 10000);
            c.protege.percee = std::clamp(x.value("percee", 0.0), 0.0, 1e9);
            c.protege.recentes = std::clamp(x.value("recentes", 2), 1, 10);
        }
        for (const auto& lv : l.value("leviers", nlohmann::json::array())) {
            LabLever L{lv.value("id", std::string{}), lv.value("nom", std::string{}), lv.value("qui", std::string{"omnis"}), {}};
            L.lasse = lv.value("lasse", false);
            for (const auto& a : lv.value("bras", nlohmann::json::array()))
                L.bras.push_back({a.value("id", std::string{}), a.value("nom", std::string{}), a.value("consigne", std::string{}),
                                  std::clamp(a.value("a_priori", 0.0), -0.3, 0.3)});
            if (!L.id.empty() && L.bras.size() >= 2) c.leviers.push_back(std::move(L));
        }
    } catch (const std::exception&) {
        return {};
    }
    return c;
}
inline LabConfig LoadLab(const std::filesystem::path& file) {
    std::ifstream in(file, std::ios::binary);
    if (!in) return {};
    try {
        return ParseLab(nlohmann::json::parse(std::string((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>())));
    } catch (const std::exception&) {
        return {};
    }
}

// ---------------------------------------------------------------------------
// Récompense d'une vidéo, relative à la chaîne au moment où elle est sortie.
struct LabReward {
    const Feedback* f = nullptr;
    double r = 0, base = 0;  // base : sans le bonus des paliers (sert à repérer les changements d'algorithme)
};
inline std::vector<LabReward> LabRewards(const std::vector<Feedback>& fb, const std::vector<LabPalier>& paliers = {}, double retention = 0.02) {
    std::vector<const Feedback*> pub;
    for (const auto& f : fb)
        if (f.publie && f.vues >= 0) pub.push_back(&f);
    std::ranges::sort(pub, [](auto* a, auto* b) { return a->publieLe != b->publieLe ? a->publieLe < b->publieLe : a->id < b->id; });
    std::vector<LabReward> out;
    for (std::size_t i = 0; i < pub.size(); ++i) {
        std::vector<const Feedback*> ref;
        for (std::size_t k = i >= 15 ? i - 15 : 0; k < i; ++k) ref.push_back(pub[k]);
        if (ref.size() < 3)  // début de chaîne : les premières vidéos servent de référence entre elles
            for (std::size_t k = 0; k < pub.size() && ref.size() < 5; ++k)
                if (k != i && std::ranges::find(ref, pub[k]) == ref.end()) ref.push_back(pub[k]);
        if (ref.empty()) {
            out.push_back({pub[i], 0, 0});
            continue;
        }
        double lv = 0, sp = 0, sr = 0;
        int np = 0, nr = 0;
        for (auto* x : ref) {
            lv += std::log2(std::max(1.0, x->vues));
            if (x->pctVu >= 0) sp += x->pctVu, ++np;
            if (x->partages >= 0 && x->vues > 0) sr += x->partages / x->vues, ++nr;
        }
        const Feedback& f = *pub[i];
        // borné à ×2,8 : une virale (×20) ou un raid (×4) ne doit pas faire croire qu'un choix est miraculeux
        double r = std::clamp(std::log2(std::max(1.0, f.vues)) - lv / ref.size(), -1.5, 1.5);
        if (f.pctVu >= 0 && np) r += retention * (f.pctVu - sp / np);  // 0,02 : 10 points de rétention en plus = +0,2
        if (f.partages >= 0 && f.vues > 0 && nr) r += std::clamp(0.3 * std::log2((f.partages / f.vues + 1e-4) / (sr / nr + 1e-4)), -0.5, 0.5);
        if (f.toxique > 0.1) r -= 2.0 * f.toxique;  // la polémique ne paie pas
        double bonus = 0;  // un carton (100 000, 1 000 000 de vues) compte plus qu'une bonne vidéo
        for (const auto& p : paliers)
            if (f.vues >= p.vues) bonus = std::max(bonus, p.bonus);
        out.push_back({&f, r + (f.toxique > 0.1 ? 0 : bonus), r});
    }
    return out;
}

// ---------------------------------------------------------------------------
// Croyances : régression bayésienne (ridge) de la récompense sur TOUS les bras à la fois (un indicateur par bras).
// Chaque coefficient = ce que ce bras ajoute, les autres leviers étant pris en compte : le bruit dû aux autres choix
// est retiré, et un bras souvent tiré avec un bon bras d'un autre levier n'en prend pas le mérite. Les vidéos anciennes
// comptent moins (oubli). Le savoir de départ (a priori + web) vaut kLabPriorWeight vidéos par bras.
struct ArmStat {
    double n = 0, sum = 0;
};
using LabBumps = std::map<std::string, std::map<std::string, double>>;  // ce qu'il a lu sur le web (avantage de départ)
inline constexpr double kLabPriorWeight = 2.0;
struct LabBelief {
    std::map<std::string, std::map<std::string, ArmStat>> s;  // comptes (pondérés) par bras, pour l'affichage et les seuils
    std::vector<std::pair<std::string, std::string>> index;    // bras -> colonne
    std::vector<double> mean;                                  // coefficients a posteriori
    std::vector<std::vector<double>> cov;                      // covariance a posteriori (σ² A⁻¹)
    double sigma = 0.8;  // bruit d'une vidéo à l'autre (log2), estimé sur les résidus
    int videos = 0;      // vidéos qui comptent (publiées, avec chiffres et expérience)
    LabBumps savoir;
    std::map<std::string, int> ruptures;  // levier -> il y a combien de vidéos son effet a changé (réappris depuis)
    [[nodiscard]] int Col(const std::string& l, const std::string& a) const {
        for (std::size_t i = 0; i < index.size(); ++i)
            if (index[i].first == l && index[i].second == a) return static_cast<int>(i);
        return -1;
    }
};
namespace lab_detail {
// Cholesky (A = L Lᵀ, A symétrique définie positive) ; faux si A n'est pas définie positive.
inline bool Cholesky(const std::vector<std::vector<double>>& A, std::vector<std::vector<double>>& L) {
    const std::size_t n = A.size();
    L.assign(n, std::vector<double>(n, 0));
    for (std::size_t i = 0; i < n; ++i)
        for (std::size_t j = 0; j <= i; ++j) {
            double x = A[i][j];
            for (std::size_t k = 0; k < j; ++k) x -= L[i][k] * L[j][k];
            if (i == j) {
                if (x <= 1e-12) return false;
                L[i][i] = std::sqrt(x);
            } else
                L[i][j] = x / L[j][j];
        }
    return true;
}
inline std::vector<std::vector<double>> Inverse(const std::vector<std::vector<double>>& A) {
    const std::size_t n = A.size();
    std::vector<std::vector<double>> L, inv(n, std::vector<double>(n, 0));
    if (!Cholesky(A, L)) return inv;
    for (std::size_t c = 0; c < n; ++c) {  // résout A x = e_c
        std::vector<double> y(n, 0), x(n, 0);
        for (std::size_t i = 0; i < n; ++i) {
            double v = i == c ? 1 : 0;
            for (std::size_t k = 0; k < i; ++k) v -= L[i][k] * y[k];
            y[i] = v / L[i][i];
        }
        for (std::size_t i = n; i-- > 0;) {
            double v = y[i];
            for (std::size_t k = i + 1; k < n; ++k) v -= L[k][i] * x[k];
            x[i] = v / L[i][i];
        }
        for (std::size_t i = 0; i < n; ++i) inv[i][c] = x[i];
    }
    return inv;
}
}  // namespace lab_detail

inline double ArmPrior(const LabConfig& c, const LabBumps& savoir, const std::string& lever, const std::string& arm) {
    const LabLever* L = c.Lever(lever);
    const LabArm* A = L ? L->Arm(arm) : nullptr;
    double prior = A ? A->prior : 0;
    if (const auto it = savoir.find(lever); it != savoir.end())
        if (const auto jt = it->second.find(arm); jt != it->second.end()) prior += std::clamp(jt->second, -0.3, 0.3);  // web (±0,15) + héritage d'un ancien compte (±0,15)
    return prior;
}
namespace lab_detail {
struct Row {
    std::vector<int> cols;
    double r = 0, w = 1;
};
struct RidgeFit {
    std::vector<double> mean;
    std::vector<std::vector<double>> inv;
    double rss = 0, ws = 0;
};
// Régression ridge pondérée : A = λI + Σ w x xᵀ, v = λ μ0 + Σ w r x.
inline RidgeFit Ridge(const std::vector<double>& prior, const std::vector<Row>& rows) {
    const std::size_t p = prior.size();
    std::vector<std::vector<double>> A(p, std::vector<double>(p, 0));
    std::vector<double> v(p, 0);
    for (std::size_t i = 0; i < p; ++i) A[i][i] = kLabPriorWeight, v[i] = kLabPriorWeight * prior[i];
    for (const auto& x : rows)
        for (int i : x.cols) {
            v[i] += x.w * x.r;
            for (int j : x.cols) A[i][j] += x.w;
        }
    RidgeFit f;
    f.inv = Inverse(A);
    f.mean.assign(p, 0);
    for (std::size_t i = 0; i < p; ++i)
        for (std::size_t j = 0; j < p; ++j) f.mean[i] += f.inv[i][j] * v[j];
    for (const auto& x : rows) {
        double pred = 0;
        for (int i : x.cols) pred += f.mean[i];
        f.rss += x.w * (x.r - pred) * (x.r - pred), f.ws += x.w;
    }
    return f;
}
}  // namespace lab_detail

// others : les vidéos des anciens comptes. Elles comptent avec le poids c.heritage (récompenses calculées compte par
// compte) : l'algorithme est le même pour tous les comptes, il n'a pas à tout réapprendre en changeant de compte.
inline LabBelief BuildBelief(const LabConfig& c, const std::vector<Feedback>& fb, const LabBumps& savoir = {}, const std::vector<Feedback>& others = {}) {
    LabBelief b;
    b.savoir = savoir;
    for (const auto& L : c.leviers)
        for (const auto& a : L.bras) b.index.emplace_back(L.id, a.id);
    const std::size_t p = b.index.size();
    std::vector<LabReward> rs;
    std::set<const Feedback*> ancien;
    for (const auto& x : LabRewards(fb, c.paliers, c.retention))
        if (!x.f->experience.empty()) rs.push_back(x);
    b.videos = static_cast<int>(rs.size());
    std::map<std::string, std::vector<Feedback>> groups;  // gardés en vie : les récompenses pointent dessus
    if (c.heritage > 0)
        for (const auto& f : others) groups[f.compte].push_back(f);
    for (const auto& [_, g] : groups)
        for (const auto& x : LabRewards(g, c.paliers, c.retention))
            if (!x.f->experience.empty()) rs.push_back(x), ancien.insert(x.f);
    std::ranges::stable_sort(rs, [](const LabReward& a, const LabReward& b) { return a.f->publieLe != b.f->publieLe ? a.f->publieLe < b.f->publieLe : a.f->id < b.f->id; });
    const std::size_t n = rs.size();
    std::vector<double> prior(p);
    for (std::size_t i = 0; i < p; ++i) prior[i] = ArmPrior(c, savoir, b.index[i].first, b.index[i].second);
    // Colonnes de chaque vidéo, levier par levier (-1 : levier absent).
    std::vector<std::vector<int>> colOf(n, std::vector<int>(c.leviers.size(), -1));
    for (std::size_t k = 0; k < n; ++k)
        for (std::size_t li = 0; li < c.leviers.size(); ++li)
            if (const auto it = rs[k].f->experience.find(c.leviers[li].id); it != rs[k].f->experience.end()) colOf[k][li] = b.Col(c.leviers[li].id, it->second);
    std::vector<double> w(n);
    for (std::size_t k = 0; k < n; ++k) w[k] = std::pow(c.oubli, static_cast<double>(n - 1 - k)) * (ancien.contains(rs[k].f) ? c.heritage : 1.0);
    // Lignes de la régression. split[li] = première vidéo du régime actuel du levier li : avant, ses bras passent dans
    // des colonnes « ancien régime » (à part), qui expliquent le passé sans peser sur ce qu'il croit aujourd'hui.
    // Pour le test de rupture : récompenses écrêtées à médiane ± 3 écarts robustes (une virale, un raid ou un saut de
    // palier ne doit pas passer pour un changement d'algorithme).
    std::vector<double> clipped(n);
    {
        std::vector<double> x;
        for (const auto& v : rs) x.push_back(v.base);
        std::ranges::sort(x);
        const double med = x.empty() ? 0 : x[x.size() / 2];
        std::vector<double> dev;
        for (double v : x) dev.push_back(std::abs(v - med));
        std::ranges::sort(dev);
        const double mad = std::max(0.1, 1.4826 * (dev.empty() ? 0 : dev[dev.size() / 2]));
        for (std::size_t k = 0; k < n; ++k) clipped[k] = std::clamp(rs[k].base, med - 3 * mad, med + 3 * mad);
    }
    // from : première vidéo prise ; unit : poids 1 (test de rupture) au lieu de l'oubli.
    const auto build = [&](const std::vector<std::size_t>& split, bool base, std::vector<double>& pr, std::size_t from = 0, bool unit = false) {
        pr = prior;
        std::vector<int> oldBase(c.leviers.size(), -1);
        for (std::size_t li = 0; li < c.leviers.size(); ++li)
            if (split[li] > 0) {
                oldBase[li] = static_cast<int>(pr.size());
                for (std::size_t a = 0; a < c.leviers[li].bras.size(); ++a) pr.push_back(0);
            }
        std::vector<lab_detail::Row> rows;
        rows.reserve(n);
        for (std::size_t k = from; k < n; ++k) {
            if (!unit && w[k] < 1e-4) continue;
            lab_detail::Row r{{}, base ? (unit ? clipped[k] : rs[k].base) : rs[k].r, unit ? 1.0 : w[k]};
            for (std::size_t li = 0; li < c.leviers.size(); ++li) {
                int col = colOf[k][li];
                if (col < 0) continue;
                if (k < split[li]) col = oldBase[li] + (col - b.Col(c.leviers[li].id, c.leviers[li].bras.front().id));
                r.cols.push_back(col);
            }
            rows.push_back(std::move(r));
        }
        return rows;
    };
    std::vector<std::size_t> split(c.leviers.size(), 0);
    std::vector<double> pr;
    if (c.ruptures.actif && n >= static_cast<std::size_t>(2 * c.ruptures.minApres + 10)) {
        // Test de rupture levier par levier, sur la récompense SANS bonus (un carton isolé ne fait pas un changement),
        // toutes les vidéos de la fenêtre à poids égal : modèle sans changement contre modèle où les bras du levier ont
        // changé il y a m vidéos. Le gain d'ajustement suit à peu près un χ² (un degré par bras) ; il faut une
        // probabilité sous 10^-seuil de le voir par hasard.
        const std::size_t from = n > static_cast<std::size_t>(c.ruptures.fenetreMax + 60) ? n - static_cast<std::size_t>(c.ruptures.fenetreMax + 60) : 0;
        const auto f0 = lab_detail::Ridge(prior, build(split, true, pr, from, true));
        const double s2 = std::clamp(f0.rss / std::max(1e-9, f0.ws), 0.35 * 0.35, 1.5 * 1.5);
        std::vector<std::size_t> found(c.leviers.size(), 0);
        for (std::size_t li = 0; li < c.leviers.size(); ++li) {
            const double k = static_cast<double>(c.leviers[li].bras.size());
            // on essaie plusieurs dates de changement : le seuil monte d'autant (correction de Bonferroni), sinon le
            // meilleur des essais passerait souvent par hasard
            std::size_t essais = 0;
            for (std::size_t m = static_cast<std::size_t>(c.ruptures.minApres); m + 10 <= n - from && m <= static_cast<std::size_t>(c.ruptures.fenetreMax);
                 m += static_cast<std::size_t>(c.ruptures.pas))
                ++essais;
            double best = c.ruptures.seuil + std::log10(static_cast<double>(std::max<std::size_t>(1, essais)));
            for (std::size_t m = static_cast<std::size_t>(c.ruptures.minApres); m + 10 <= n - from && m <= static_cast<std::size_t>(c.ruptures.fenetreMax);
                 m += static_cast<std::size_t>(c.ruptures.pas)) {
                auto sp = split;
                sp[li] = n - m;
                std::vector<double> pr1;
                const auto g1 = lab_detail::Ridge(pr1, build(sp, true, pr1, from, true));
                const double G = std::max(0.0, (f0.rss - g1.rss) / s2);
                // χ² à k degrés -> loi normale (Wilson-Hilferty), puis -log10 de la probabilité
                const double z = (std::cbrt(G / k) - (1 - 2 / (9 * k))) / std::sqrt(2 / (9 * k));
                const double score = -std::log10(std::max(1e-300, 0.5 * std::erfc(z / std::sqrt(2.0))));
                if (score > best) best = score, found[li] = n - m;
            }
        }
        split = found;
    }
    const auto rows = build(split, false, pr);
    const auto fit = lab_detail::Ridge(pr, rows);
    b.mean.assign(fit.mean.begin(), fit.mean.begin() + static_cast<long>(p));
    for (std::size_t li = 0; li < c.leviers.size(); ++li)
        if (split[li] > 0) b.ruptures[c.leviers[li].id] = static_cast<int>(n - split[li]);
    // comptes (pondérés) par bras : seulement le régime actuel de chaque levier
    for (std::size_t k = 0; k < n; ++k)
        for (std::size_t li = 0; li < c.leviers.size(); ++li)
            if (colOf[k][li] >= 0 && k >= split[li]) {
                auto& st = b.s[c.leviers[li].id][b.index[colOf[k][li]].second];
                st.n += w[k], st.sum += w[k] * rs[k].r;
            }
    if (n >= 6) b.sigma = std::clamp(std::sqrt(fit.rss / std::max(1e-9, fit.ws)), 0.35, 1.5);
    b.cov.assign(p, std::vector<double>(p, 0));
    for (std::size_t i = 0; i < p; ++i)
        for (std::size_t j = 0; j < p; ++j) b.cov[i][j] = fit.inv[i][j] * b.sigma * b.sigma;
    return b;
}
struct LabPosterior {
    double mean = 0, sd = 1, n = 0;
};
inline LabPosterior Posterior(const LabConfig& c, const LabBelief& b, const std::string& lever, const std::string& arm) {
    const int i = b.Col(lever, arm);
    ArmStat st;
    if (const auto it = b.s.find(lever); it != b.s.end())
        if (const auto jt = it->second.find(arm); jt != it->second.end()) st = jt->second;
    if (i < 0 || b.mean.empty()) return {ArmPrior(c, b.savoir, lever, arm), b.sigma / std::sqrt(kLabPriorWeight), st.n};
    return {b.mean[i], std::sqrt(std::max(0.0, b.cov[i][i])), st.n};
}

using LabChoice = std::map<std::string, std::string>;  // levier -> bras
using LabParts = std::map<std::string, std::map<std::string, double>>;  // levier -> bras -> part des vidéos récentes

// Les vidéos publiées du compte, des plus anciennes aux plus récentes, avec leurs chiffres.
inline std::vector<const Feedback*> LabRecentes(const std::vector<Feedback>& mine, int n) {
    std::vector<const Feedback*> v;
    for (const auto& f : mine)
        if (f.publie && f.vues >= 0) v.push_back(&f);
    std::stable_sort(v.begin(), v.end(), [](const Feedback* a, const Feedback* b) { return a->publieLe < b->publieLe; });
    if (static_cast<int>(v.size()) > n) v.erase(v.begin(), v.end() - n);
    return v;
}
// Multiplicateur de l'exploration (ExploitRule) : 1 tant que la chaîne ne perce pas assez souvent.
inline double LabExploreFacteur(const LabConfig& c, const std::vector<Feedback>& mine) {
    if (!c.exploite.actif) return 1.0;
    const auto v = LabRecentes(mine, c.exploite.fenetre);
    if (static_cast<int>(v.size()) < c.exploite.fenetre / 2) return 1.0;
    const double palier = c.paliers.empty() ? 100000.0 : c.paliers.front().vues;
    const double n = static_cast<double>(std::count_if(v.begin(), v.end(), [&](const Feedback* f) { return f->vues >= palier; }));
    return n / static_cast<double>(v.size()) >= c.exploite.part ? c.exploite.facteur : 1.0;
}
// Fermer les commentaires de la prochaine vidéo ? Renvoie la raison (vide : non).
inline std::string LabProteger(const LabConfig& c, const std::vector<Feedback>& mine) {
    if (!c.protege.actif) return {};
    const auto v = LabRecentes(mine, c.protege.recentes);
    for (const Feedback* f : v)
        if (f->toxique >= c.protege.toxique && f->commentaires >= c.protege.minCommentaires) return "raid de haine sur une vidéo récente : commentaires fermés le temps qu'il passe";
    if (c.protege.percee > 0 && !v.empty() && v.back()->vues >= c.protege.percee) return "la dernière vidéo a percé : les raids suivent, commentaires fermés par prudence";
    return {};
}
// Part de chaque formule des leviers « lasse » sur les vidéos récentes du compte (VarierRule ; vide si inactif).
inline LabParts LabPartsRecentes(const LabConfig& c, const std::vector<Feedback>& mine) {
    LabParts out;
    if (!c.varier.actif) return out;
    const auto v = LabRecentes(mine, c.varier.fenetre);
    if (v.size() < 10) return out;  // trop peu de vidéos : rien ne lasse encore
    for (const auto& L : c.leviers)
        if (L.lasse)
            for (const Feedback* f : v)
                if (const auto it = f->experience.find(L.id); it != f->experience.end()) out[L.id][it->second] += 1.0 / static_cast<double>(v.size());
    return out;
}
// Thompson linéaire : un tirage de TOUS les coefficients ensemble (covariance comprise), puis le meilleur bras de
// chaque levier parmi ceux autorisés.
inline LabChoice ChooseArms(const LabConfig& c, const LabBelief& b, std::uint32_t seed,
                            const std::function<bool(const std::string&, const std::string&)>& allowed = {}, double explore = -1,
                            const LabParts& parts = {}) {
    if (explore < 0) explore = c.explore;
    std::mt19937 rng(seed);
    std::normal_distribution<double> N(0, 1);
    std::vector<double> draw = b.mean;
    std::vector<std::vector<double>> L;
    if (!b.cov.empty() && lab_detail::Cholesky(b.cov, L)) {
        std::vector<double> z(b.mean.size());
        for (auto& x : z) x = N(rng);
        for (std::size_t i = 0; i < z.size(); ++i)
            for (std::size_t k = 0; k <= i; ++k) draw[i] += explore * L[i][k] * z[k];
    } else
        for (std::size_t i = 0; i < draw.size(); ++i) draw[i] += b.sigma / std::sqrt(kLabPriorWeight) * N(rng);
    // Ré-essai : l'algorithme change, et un bras jugé mauvais il y a 200 vidéos n'est plus jamais tiré par Thompson
    // (sa moyenne reste basse). Une vidéo sur 10, un levier au hasard reprend le bras le moins mesuré récemment.
    std::string retestLever, retestArm;
    if (explore > 0 && std::uniform_real_distribution<double>(0, 1)(rng) < c.retest * std::min(1.0, explore / std::max(1e-9, c.explore))) {
        const auto& Lv = c.leviers[rng() % c.leviers.size()];
        double least = 1e9;
        for (const auto& a : Lv.bras) {
            if (allowed && !allowed(Lv.id, a.id)) continue;
            double n = 0;
            if (const auto it = b.s.find(Lv.id); it != b.s.end())
                if (const auto jt = it->second.find(a.id); jt != it->second.end()) n = jt->second.n;
            if (n < least) least = n, retestLever = Lv.id, retestArm = a.id;
        }
        if (least >= 3) retestLever.clear();  // tout est assez mesuré : pas de ré-essai
    }
    LabChoice out;
    for (const auto& Lv : c.leviers) {
        if (Lv.id == retestLever) {
            out[Lv.id] = retestArm;
            continue;
        }
        double best = -1e9;
        for (const auto& a : Lv.bras) {
            if (allowed && !allowed(Lv.id, a.id)) continue;
            const int i = b.Col(Lv.id, a.id);
            double x = i >= 0 && i < static_cast<int>(draw.size()) ? draw[i] : ArmPrior(c, b.savoir, Lv.id, a.id) + N(rng) * 0.5;
            if (Lv.lasse && c.varier.actif)  // formule trop utilisée ces derniers temps : elle lasse
                if (const auto it = parts.find(Lv.id); it != parts.end())
                    if (const auto jt = it->second.find(a.id); jt != it->second.end()) x -= c.varier.penalite * std::max(0.0, jt->second - c.varier.seuil);
            if (x > best) best = x, out[Lv.id] = a.id;
        }
    }
    return out;
}
// Le meilleur pari sans exploration (pour le résumé, et pour « fais ta meilleure vidéo »).
inline LabChoice BestArms(const LabConfig& c, const LabBelief& b) {
    LabChoice out;
    for (const auto& L : c.leviers) {
        double best = -1e9;
        for (const auto& a : L.bras)
            if (const double m = Posterior(c, b, L.id, a.id).mean; m > best) best = m, out[L.id] = a.id;
    }
    return out;
}

// ---------------------------------------------------------------------------
// « Partie 2 » : la vidéo récente du compte qui a le plus cartonné (vues >= facteur × médiane des 15 d'avant, et au
// moins vuesMin), si elle n'a pas déjà eu `max` suites. suites : id de la vidéo -> suites déjà faites.
inline const Feedback* FindCarton(const LabConfig& c, const std::vector<Feedback>& mine, const std::map<std::string, int>& suites) {
    if (!c.suite.actif || c.suite.max <= 0) return nullptr;
    std::vector<const Feedback*> pub;
    for (const auto& f : mine)
        if (f.publie && f.vues >= 0) pub.push_back(&f);
    std::ranges::sort(pub, [](auto* a, auto* b) { return a->publieLe != b->publieLe ? a->publieLe < b->publieLe : a->id < b->id; });
    const Feedback* best = nullptr;
    const std::size_t n = pub.size(), from = n > static_cast<std::size_t>(c.suite.recentes) ? n - static_cast<std::size_t>(c.suite.recentes) : 0;
    for (std::size_t i = std::max<std::size_t>(from, 5); i < n; ++i) {
        std::vector<double> ref;
        for (std::size_t k = i >= 15 ? i - 15 : 0; k < i; ++k) ref.push_back(pub[k]->vues);
        std::ranges::sort(ref);
        const double med = ref[ref.size() / 2];
        const auto it = suites.find(pub[i]->id);
        if (pub[i]->vues >= c.suite.vuesMin && pub[i]->vues >= c.suite.facteur * std::max(1.0, med) && (it == suites.end() || it->second < c.suite.max) &&
            !pub[i]->sujet.empty() && (!best || pub[i]->vues > best->vues))
            best = pub[i];
    }
    return best;
}

// ---------------------------------------------------------------------------
// Découvertes : un bras nettement meilleur (ou pire) que les autres bras du même levier, sûr à 85 % au moins.
struct LabDiscovery {
    std::string lever, arm, texte;
    double gain = 1, conf = 0, n = 0;
    bool aEviter = false;
};
inline double NormalCdf(double z) { return 0.5 * std::erfc(-z / std::sqrt(2.0)); }
inline std::string Fr1(double x) {
    std::string s = std::to_string(std::round(x * 10) / 10);
    s = s.substr(0, s.find('.') + 2);
    if (s.size() >= 2 && s.substr(s.size() - 2) == ".0") s.resize(s.size() - 2);
    for (auto& ch : s)
        if (ch == '.') ch = ',';
    return s;
}
// Découverte « meilleur » : le bras bat le MEILLEUR des autres bras essayés (c'est vraiment le meilleur choix).
// Découverte « à éviter » : le bras perd contre le bras MÉDIAN des autres (vraiment pire que d'habitude).
// Comparer à la moyenne des autres ferait passer tous les bras pour bons dès qu'un seul est très mauvais.
inline std::vector<LabDiscovery> Discoveries(const LabConfig& c, const LabBelief& b, double minConf = 0.9) {
    std::vector<LabDiscovery> out;
    if (b.mean.empty()) return out;
    const auto contrast = [&](int i, int j) {
        const double d = b.mean[i] - b.mean[j];
        const double var = b.cov[i][i] + b.cov[j][j] - 2 * b.cov[i][j];
        return std::pair{d, NormalCdf(std::abs(d) / std::sqrt(std::max(1e-9, var)))};
    };
    for (const auto& L : c.leviers) {
        std::vector<std::pair<double, std::size_t>> tried;  // (moyenne, bras) des bras essayés
        for (std::size_t k = 0; k < L.bras.size(); ++k)
            if (b.Col(L.id, L.bras[k].id) >= 0 && Posterior(c, b, L.id, L.bras[k].id).n >= 1) tried.push_back({b.mean[b.Col(L.id, L.bras[k].id)], k});
        if (tried.size() < 2) continue;
        std::ranges::sort(tried, std::greater{});
        for (std::size_t r = 0; r < tried.size(); ++r) {
            const auto& a = L.bras[tried[r].second];
            const auto p = Posterior(c, b, L.id, a.id);
            if (p.n < 8) continue;  // sur 3 ou 4 vidéos, une virale suffit à faire croire n'importe quoi
            std::vector<std::size_t> others;
            for (std::size_t o = 0; o < tried.size(); ++o)
                if (o != r) others.push_back(tried[o].second);
            const bool top = r == 0;
            const std::size_t ref = top ? others.front() : others[others.size() / 2];
            const auto [d, conf] = contrast(b.Col(L.id, a.id), b.Col(L.id, L.bras[ref].id));
            if (conf < minConf || std::abs(d) < 0.3 || (top ? d < 0 : d > 0)) continue;
            LabDiscovery x{L.id, a.id, {}, std::exp2(d), conf, p.n, !top};
            const int nn = static_cast<int>(std::round(p.n));
            x.texte = (x.aEviter ? "À éviter — " : "Mon meilleur choix — ") + L.nom + " « " + a.nom + " » : environ ×" + Fr1(x.gain) + " de vues" +
                      (top ? " par rapport au meilleur de mes autres choix" : " par rapport à un choix moyen") + " (" + std::to_string(nn) + " vidéo" +
                      (nn > 1 ? "s" : "") + ", sûr à " + std::to_string(static_cast<int>(conf * 100)) + " %).";
            out.push_back(std::move(x));
        }
    }
    std::ranges::sort(out, [](const auto& x, const auto& y) { return std::abs(std::log2(x.gain)) * x.conf > std::abs(std::log2(y.gain)) * y.conf; });
    return out;
}

// ---------------------------------------------------------------------------
// Comptes : le labo raisonne sur le compte en cours (le public d'un nouveau compte n'est pas celui de l'ancien) ;
// ce qu'il a appris ailleurs ne revient que comme un petit avantage de départ.
inline std::string CurrentAccount(const std::vector<Feedback>& fb) {
    const Feedback* last = nullptr;
    for (const auto& f : fb)
        if (f.publie && (!last || f.publieLe > last->publieLe || (f.publieLe == last->publieLe && f.id > last->id))) last = &f;
    return last ? last->compte : std::string{};
}
inline std::vector<Feedback> AccountFeedback(const std::vector<Feedback>& fb, const std::string& compte, bool same = true) {
    std::vector<Feedback> out;
    for (const auto& f : fb)
        if ((f.compte == compte) == same) out.push_back(f);
    return out;
}
// Héritage : l'écart de chaque bras à la moyenne de son levier sur les anciens comptes, divisé par deux, ±0,15.
inline LabBumps Heritage(const LabConfig& c, const LabBelief& old) {
    LabBumps out;
    if (old.videos < 10) return out;
    for (const auto& L : c.leviers) {
        std::vector<std::pair<std::string, double>> m;
        for (const auto& a : L.bras)
            if (const auto p = Posterior(c, old, L.id, a.id); p.n >= 2) m.push_back({a.id, p.mean});
        if (m.size() < 2) continue;
        double avg = 0;
        for (const auto& [_, x] : m) avg += x / m.size();
        for (const auto& [a, x] : m) out[L.id][a] = std::clamp(0.5 * (x - avg), -0.15, 0.15);
    }
    return out;
}
inline LabBumps MergeBumps(LabBumps a, const LabBumps& b) {
    for (const auto& [l, arms] : b)
        for (const auto& [x, v] : arms) a[l][x] += v;
    return a;
}
struct AccountVerdict {
    bool abandon = false;
    std::string raison;
    int videos = 0;
    double recent = 0, avant = 0;  // vues médianes : les `fenetre` dernières, celles d'avant
};
inline AccountVerdict JudgeAccount(const LabConfig& c, const std::vector<Feedback>& mine) {
    AccountVerdict v;
    std::vector<const Feedback*> pub;
    for (const auto& f : mine)
        if (f.publie && f.vues >= 0) pub.push_back(&f);
    std::ranges::sort(pub, [](auto* a, auto* b) { return a->publieLe != b->publieLe ? a->publieLe < b->publieLe : a->id < b->id; });
    v.videos = static_cast<int>(pub.size());
    const auto median = [&](std::size_t from, std::size_t to, double q = 0.5) {
        std::vector<double> x;
        for (std::size_t i = from; i < to && i < pub.size(); ++i) x.push_back(pub[i]->vues);
        if (x.empty()) return 0.0;
        std::ranges::sort(x);
        return x[std::min(x.size() - 1, static_cast<std::size_t>(q * (x.size() - 1) + 0.5))];
    };
    const std::size_t n = pub.size(), w = static_cast<std::size_t>(c.compte.fenetre);
    if (n < w) return v;
    const double q = c.compte.quantile;
    v.recent = median(n - w, n, q);
    v.avant = median(n >= 2 * w ? n - 2 * w : 0, n - w, q);
    if (static_cast<int>(n) < c.compte.minVideos) return v;
    const auto fmt = [](double x) { return std::to_string(static_cast<long long>(std::round(x))); };
    // 1) Ne décolle pas : peu de vues, pas de progrès, et même les meilleures récentes plafonnent.
    // (« avant » aussi bas : il n'a jamais décollé ; s'il était haut, c'est une chute, jugée plus bas)
    const double top = median(n - w, n, std::min(0.95, q + 0.25));
    if (v.recent < c.compte.vuesMin && v.avant < 1.2 * c.compte.vuesMin && v.recent <= 1.2 * std::max(1.0, v.avant) && top < 2 * c.compte.vuesMin) {
        v.abandon = true;
        v.raison = "après " + std::to_string(n) + " vidéos, ma vidéo médiane fait " + fmt(v.recent) + " vues (il en faudrait " + fmt(c.compte.vuesMin) +
                   "), ça ne monte pas (" + fmt(v.avant) + " avant) et même mes meilleures récentes plafonnent à " + fmt(top) + " : ce compte ne décolle pas";
        return v;
    }
    // 2) Effondrement durable par rapport à son meilleur niveau (médiane glissante la plus haute avant la chute) : 85 % des
    // `chute` dernières vidéos sous le tiers de ce niveau, et la médiane divisée par 4. Un bridage passager plus court que
    // la fenêtre ne suffit pas (abandonner un compte qui allait revenir coûte cher). Comparer au sommet, pas aux vidéos
    // juste avant : sinon, après quelques semaines, les vidéos bridées deviennent elles-mêmes la référence.
    const std::size_t ch = static_cast<std::size_t>(c.compte.chute);
    if (n >= ch + w) {
        double ref = 0;
        for (std::size_t e = w; e <= n - ch; e += 5) ref = std::max(ref, median(e - w, e));
        const double now = median(n - ch, n);
        std::size_t low = 0;
        for (std::size_t i = n - ch; i < n; ++i) low += pub[i]->vues < ref / 3;
        if (ref > 0 && now < 0.25 * ref && low * 100 >= ch * 85) {
            v.abandon = true;
            v.raison = "mes vues se sont effondrées (" + fmt(ref) + " → " + fmt(now) + " en médiane) depuis " + std::to_string(ch) +
                       " vidéos et ne remontent pas : ce compte a l'air bridé";
        }
    }
    return v;
}

// Consignes pour le script (leviers d'OMNIS, plus légende et hashtags qu'il écrit aussi) et pour Omnis Diffusion.
inline std::string LabConsignes(const LabConfig& c, const LabChoice& ch, bool forScript) {
    std::string s;
    for (const auto& L : c.leviers) {
        const auto it = ch.find(L.id);
        if (it == ch.end()) continue;
        // le script ne reçoit que ce qu'OMNIS écrit : pas la source ni la durée (déjà appliquées), ni ce que fait Omnis
        // Diffusion (heure, ouverture, bruitages…), sauf la légende et les hashtags qu'il écrit lui-même
        if (forScript && (L.id == "source" || L.id == "duree" || (L.qui == "diffusion" && L.id != "legende" && L.id != "hashtags"))) continue;
        if (const LabArm* a = L.Arm(it->second)) s += "- " + L.nom + " (" + a->nom + ") : " + a->consigne + "\n";
    }
    return s;
}
// Durée visée d'un bras « duree » (milieu de la tranche), dans les bornes du format.
inline double LabTargetSeconds(const LabChoice& ch, const FormatSpec& f) {
    static const std::map<std::string, double> mid{{"court", 15.5}, {"moyen", 22.5}, {"long", 31}, {"tres_long", 43}};
    const auto it = ch.find("duree");
    const double t = it != ch.end() && mid.contains(it->second) ? mid.at(it->second) : (f.minSeconds + f.maxSeconds) / 2.0;
    return std::clamp(t, f.minSeconds * 0.8, f.maxSeconds * 1.15);
}

// Résumé pour Omnis Diffusion (pont/labo.json) et pour toi.
inline nlohmann::json LabReport(const LabConfig& c, const LabBelief& b) {
    nlohmann::json j{{"schema", kBridgeSchema}, {"videos", b.videos}, {"bruit", std::round(b.sigma * 100) / 100}};
    nlohmann::json lv = nlohmann::json::object();
    const auto best = BestArms(c, b);
    for (const auto& L : c.leviers) {
        nlohmann::json arms = nlohmann::json::array();
        for (const auto& a : L.bras) {
            const auto p = Posterior(c, b, L.id, a.id);
            arms.push_back({{"id", a.id}, {"nom", a.nom}, {"gain", std::round(std::exp2(p.mean) * 100) / 100}, {"n", std::round(p.n * 10) / 10}});
        }
        lv[L.id] = {{"nom", L.nom}, {"meilleur", best.contains(L.id) ? best.at(L.id) : ""}, {"bras", arms}};
    }
    j["leviers"] = lv;
    nlohmann::json ds = nlohmann::json::array();
    for (const auto& d : Discoveries(c, b)) ds.push_back(d.texte);
    j["decouvertes"] = ds;
    nlohmann::json ru = nlohmann::json::object();
    for (const auto& [l, k] : b.ruptures) ru[l] = k;
    j["ruptures"] = ru;  // leviers dont l'effet a changé, et il y a combien de vidéos
    return j;
}

// ---------------------------------------------------------------------------
// Veille 1 : ce que le web dit de l'algorithme -> avantage de départ (±0,15) sur des bras existants, avec la source.
inline std::string SavoirGrammar(const LabConfig& c) {
    std::string lev, arm;
    std::set<std::string> arms;
    for (const auto& L : c.leviers) {
        lev += std::string(lev.empty() ? "" : " | ") + "\"\\\"" + L.id + "\\\"\"";
        for (const auto& a : L.bras) arms.insert(a.id);
    }
    for (const auto& a : arms) arm += std::string(arm.empty() ? "" : " | ") + "\"\\\"" + a + "\\\"\"";
    return "root ::= \"{\" ws \"\\\"constats\\\":\" ws \"[\" ws (item (ws \",\" ws item){0,5})? ws \"]\" ws \"}\"\n"
           "item ::= \"{\" ws \"\\\"levier\\\":\" ws lev ws \",\" ws \"\\\"bras\\\":\" ws arm ws \",\" ws \"\\\"effet\\\":\" ws (\"\\\"plus\\\"\" | \"\\\"moins\\\"\") ws \",\" ws \"\\\"pourquoi\\\":\" ws str ws \"}\"\n"
           "lev ::= " + lev + "\narm ::= " + arm + "\n"
           "str ::= \"\\\"\" ([^\"\\\\\\n] | \"\\\\\" [\"\\\\/nt])* \"\\\"\"\nws ::= [ \\n]*\n";
}
inline std::string SavoirPrompt(const LabConfig& c, const std::string& research) {
    std::string s = "Voici des pages sur le fonctionnement de l'algorithme TikTok. Relève seulement les constats CLAIRS et sourcés qui touchent un de ces leviers :\n";
    for (const auto& L : c.leviers) {
        s += "- " + L.id + " (" + L.nom + ") :";
        for (const auto& a : L.bras) s += " " + a.id + " (" + a.nom + ")";
        s += "\n";
    }
    return s + "Effet « plus » si la page dit que ce choix aide la visibilité, « moins » s'il la freine. Rien d'inventé : liste vide si rien de clair.\n[Pages]\n" +
           research.substr(0, 4000);
}
struct SavoirItem {
    std::string lever, arm, pourquoi;
    int effet = 0;
};
inline std::vector<SavoirItem> ParseSavoir(const LabConfig& c, const std::string& text) {
    std::vector<SavoirItem> out;
    try {
        for (const auto& x : nlohmann::json::parse(text).value("constats", nlohmann::json::array())) {
            SavoirItem i{x.value("levier", std::string{}), x.value("bras", std::string{}), x.value("pourquoi", std::string{}), x.value("effet", std::string{}) == "plus" ? 1 : -1};
            if (const LabLever* L = c.Lever(i.lever); L && L->Arm(i.arm)) out.push_back(std::move(i));
        }
    } catch (const std::exception&) {
    }
    return out;
}
// Chaque constat déplace le bras de 0,05 (±0,15 au plus, toutes sources confondues).
inline void ApplySavoir(LabBumps& bumps, const std::vector<SavoirItem>& items) {
    for (const auto& i : items) bumps[i.lever][i.arm] = std::clamp(bumps[i.lever][i.arm] + 0.05 * i.effet, -0.15, 0.15);
}

// Veille 2 : les sujets du moment (patch, mise à jour, ce dont tout le monde parle), filtrés comme une demande.
inline constexpr const char* kTrendGrammar = R"(root ::= "{" ws "\"sujets\":" ws "[" ws (item (ws "," ws item){0,4})? ws "]" ws "}"
item ::= "{" ws "\"sujet\":" ws str ws "," ws "\"pourquoi\":" ws str ws "}"
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt])* "\""
ws ::= [ \n]*
)";
inline std::string TrendPrompt(const std::string& research) {
    return "Voici des pages d'actualité. Relève jusqu'à 5 sujets dont les joueurs de League of Legends, les beatmakers ou les monteurs vidéo parlent EN CE "
           "MOMENT (nouveau patch, mise à jour, nouvel outil, polémique de jeu, pas de personne visée). Chaque sujet en quelques mots précis, avec pourquoi il "
           "est chaud. Rien d'inventé : liste vide si rien.\n[Pages]\n" +
           research.substr(0, 4000);
}
struct TrendTopic {
    std::string sujet, pourquoi;
};
inline std::vector<TrendTopic> ParseTrends(const std::string& text) {
    std::vector<TrendTopic> out;
    try {
        for (const auto& x : nlohmann::json::parse(text).value("sujets", nlohmann::json::array())) {
            TrendTopic t{content_detail::Trim(x.value("sujet", std::string{})), x.value("pourquoi", std::string{})};
            if (t.sujet.size() >= 4 && t.sujet.size() <= 120 && TopicProblem(t.sujet + " " + t.pourquoi).empty()) out.push_back(std::move(t));
        }
    } catch (const std::exception&) {
    }
    return out;
}

}  // namespace companion
