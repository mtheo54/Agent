// Exemples : OMNIS étudie les vidéos TikTok que sa veille a regardées, et teste avant de sortir quoi que ce soit.
//
//   1. Juger (NoterExemple) : chaque vidéo vue est-elle utile ? Ses chiffres face aux autres vidéos vues (rang des
//      j'aime ou des vues, engagement, partages), sa pertinence pour SA chaîne (mots de ses sujets et formats), et s'il
//      peut la refaire à sa façon (durée, parole). Verdict : inutile, utile, ou « parfaite » comme exemple.
//   2. Comprendre (AnalyserExemple) : pourquoi elle a marché, image par image et mot par mot. Accroche (et son type),
//      première coupe, rythme au début / au milieu / à la fin, texte à l'écran, son (parole ou musique, tempo, coupes
//      calées sur le temps), durée, légende, hashtags, ce que disent les commentaires. La fiche se traduit dans les
//      leviers de son labo (la « recette ») et en leçons pour son skill tree.
//   3. Tester (Chantier) : sur un exemple parfait, il ouvre un chantier. Il écrit plusieurs versions À SA FAÇON (la
//      forme, jamais les mots : un essai trop proche de l'original est refusé), chacune jugée par son juge et par sa
//      fidélité à la recette. Il ne sort une vidéo que si un essai passe le seuil ; sinon il note pourquoi la recette
//      ne lui va pas. Ce qu'il apprend des essais va dans son skill tree.
//   4. Vérifier (BilanChantier) : la vidéo sortie suit le chemin habituel (atelier, tes feux verts, publication) ; ses
//      vrais chiffres disent si la recette marche aussi sur sa chaîne, et ça aussi va dans le skill tree.
// Fonctions pures (test : tools/sim/exemplestest.cpp).
#pragma once

#include "modules/ContentPlan.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cmath>
#include <format>
#include <map>
#include <optional>
#include <tuple>
#include <set>
#include <string>
#include <vector>

namespace companion {

// ---------------------------------------------------------------------------------------------------------------
// Une vidéo vue par la veille (une ligne de pont/veille/videos.jsonl)
// ---------------------------------------------------------------------------------------------------------------
struct ExempleVideo {
    std::string cle, url, auteur, legende, son, source;  // son : le titre de la musique affiché par TikTok
    std::vector<std::string> hashtags, commentaires;
    double duree = -1, vues = -1, likes = -1, nbCommentaires = -1, partages = -1;
    // image par image
    std::vector<double> coupesT;  // instant de chaque coupe (s)
    double premiereCoupe = -1, planMoyen = -1, coupesPar10s = -1, mouvement = -1, texteEcran = -1, secondesVues = -1;
    // son
    std::string transcription, accrocheDite;
    bool sonCapte = false, musique = false;
    double tempo = -1, dynamique = -1;
};

namespace exemples_detail {
inline double Num(const nlohmann::json& j, const char* k) {
    return j.contains(k) && j[k].is_number() ? j[k].get<double>() : -1.0;
}
inline std::string Str(const nlohmann::json& j, const char* k, std::size_t max = 2000) {
    return j.contains(k) && j[k].is_string() ? j[k].get<std::string>().substr(0, max) : std::string{};
}
inline std::string Lower(std::string s) {
    for (auto& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}
inline bool Has(const std::string& lower, std::initializer_list<const char*> xs) {
    return std::any_of(xs.begin(), xs.end(), [&](const char* x) { return lower.find(x) != std::string::npos; });
}
// Mots (minuscules, lettres et chiffres, accents gardés), sans les mots vides
inline std::vector<std::string> Mots(const std::string& s) {
    static const std::set<std::string> vides = {"le", "la", "les", "un", "une", "des", "de", "du", "et", "en", "a", "à", "ce", "ca", "ça", "tu", "je",
                                                "il", "on", "que", "qui", "pour", "sur", "dans", "pas", "est", "the", "and", "of", "to", "in", "fyp",
                                                "foryou", "pourtoi", "viral", "tiktok", "fy", "foryoupage", "xyzbca", "tes", "ton", "ta", "mes", "mon", "ma",
                                                "tout", "tous", "toute", "plus", "moins", "avec", "sans", "fait", "faire", "comment", "pourquoi", "voilà",
                                                "voila", "arrête", "arrete", "vraiment", "jamais", "toujours", "mieux", "trop", "très", "tres", "vous",
                                                "nous", "elle", "ils", "sont", "été", "être", "avoir", "cette", "ces", "son", "sa", "ses", "leur", "aux",
                                                "par", "mais", "ou", "où", "donc", "car", "ni", "si", "quand", "même", "meme", "bien", "rien", "ici"};
    std::vector<std::string> out;
    std::string w;
    auto flush = [&] {
        if (w.size() >= 2 && !vides.contains(w)) out.push_back(w);
        w.clear();
    };
    for (unsigned char c : s) {
        if (std::isalnum(c) || c >= 0x80) w += static_cast<char>(std::tolower(c));
        else flush();
    }
    flush();
    return out;
}
inline std::string PremierePhrase(const std::string& t) {
    for (std::size_t i = 0; i < t.size(); ++i)
        if ((t[i] == '.' || t[i] == '!' || t[i] == '?') && (i + 1 == t.size() || t[i + 1] == ' ')) return t.substr(0, i + 1);
    return t.substr(0, 160);
}
inline std::string DernierePhrase(const std::string& t) {
    std::string s = t;
    while (!s.empty() && (s.back() == ' ' || s.back() == '\n')) s.pop_back();
    std::size_t cut = 0;
    for (std::size_t i = 0; i + 1 < s.size(); ++i)
        if ((s[i] == '.' || s[i] == '!' || s[i] == '?') && s[i + 1] == ' ') cut = i + 2;
    return s.substr(cut);
}
}  // namespace exemples_detail

inline ExempleVideo LireExemple(const nlohmann::json& j) {
    using namespace exemples_detail;
    ExempleVideo v;
    if (!j.is_object()) return v;
    v.url = Str(j, "url", 300), v.auteur = Str(j, "auteur", 80), v.legende = Str(j, "legende", 400), v.son = Str(j, "musique", 120);
    v.source = Str(j, "source", 120);
    // la clé : la même que celle du résumé de la veille (empreinte de l'adresse), ici plus simple et stable
    {
        std::uint64_t h = 1469598103934665603ULL;
        for (unsigned char c : v.url) h = (h ^ c) * 1099511628211ULL;
        v.cle = std::format("{:016x}", h);
    }
    if (j.contains("hashtags") && j["hashtags"].is_array())
        for (const auto& t : j["hashtags"])
            if (t.is_string() && v.hashtags.size() < 30) v.hashtags.push_back(t.get<std::string>().substr(0, 60));
    if (j.contains("commentaires_lus") && j["commentaires_lus"].is_array())
        for (const auto& t : j["commentaires_lus"])
            if (t.is_string() && v.commentaires.size() < 25) v.commentaires.push_back(t.get<std::string>().substr(0, 200));
    v.duree = Num(j, "duree"), v.vues = Num(j, "vues_n"), v.likes = Num(j, "likes_n"), v.nbCommentaires = Num(j, "commentaires_n"), v.partages = Num(j, "partages_n");
    if (const auto& m = j.value("montage", nlohmann::json::object()); m.is_object()) {
        v.premiereCoupe = Num(m, "premiere_coupe"), v.planMoyen = Num(m, "plan_moyen"), v.coupesPar10s = Num(m, "coupes_par_10s");
        v.mouvement = Num(m, "mouvement"), v.texteEcran = Num(m, "texte_ecran"), v.secondesVues = Num(m, "secondes_vues");
        if (m.contains("coupes_t") && m["coupes_t"].is_array())
            for (const auto& t : m["coupes_t"])
                if (t.is_number() && v.coupesT.size() < 120) v.coupesT.push_back(t.get<double>());
    }
    if (const auto& e = j.value("ecoute", nlohmann::json::object()); e.is_object()) {
        v.transcription = Str(e, "transcription", 800), v.accrocheDite = Str(e, "accroche_dite", 200);
        v.sonCapte = e.value("son_capte", false) == true;
        v.musique = e.contains("musique") && e["musique"].is_boolean() && e["musique"].get<bool>();
        v.tempo = Num(e, "tempo"), v.dynamique = Num(e, "dynamique");
    }
    return v;
}

// Le type d'une accroche, dans les bras du labo (vide si rien de net)
inline std::string TypeAccroche(const std::string& phrase) {
    using namespace exemples_detail;
    const std::string l = Lower(phrase);
    if (l.empty()) return {};
    if (Has(l, {"pov", "pov:"})) return "pov";
    if (Has(l, {"personne ne", "on ne te dit", "on te dit pas", "secret", "personne te"})) return "secret";
    if (Has(l, {"tu fais", "arrête", "arrete", "erreur", "mal depuis", "faut pas", "jamais faire", "stop "})) return "erreur";
    if (Has(l, {"si tu", "défi", "defi", "top 1", "essaie de", "je te parie"})) return "defi";
    if (l.find('?') != std::string::npos) return "question";
    if (std::any_of(l.begin(), l.end(), [](unsigned char c) { return std::isdigit(c); })) return "chiffre";
    if (Has(l, {"résultat", "resultat", "regarde", "voilà", "voila", "avant", "après", "apres"})) return "resultat";
    return {};
}
inline std::string TypeFin(const std::string& derniere) {
    using namespace exemples_detail;
    const std::string l = Lower(derniere);
    if (l.empty()) return {};
    if (Has(l, {"partie 2", "la suite", "suite ", "abonne", "follow"})) return "suite";
    if (Has(l, {"enregistre", "garde", "save", "sauvegarde"})) return "sauvegarde";
    if (l.find('?') != std::string::npos) return "question";
    return {};
}
inline std::string BrasDuree(double d) {
    if (d < 0) return {};
    return d <= 18 ? "court" : d <= 26 ? "moyen" : d <= 35 ? "long" : "tres_long";
}

// Part des coupes calées sur le temps de la musique (à 80 ms près), pour la meilleure phase ; -1 si on ne peut pas dire
inline double CoupesSurLeTemps(const std::vector<double>& coupes, double tempo) {
    if (tempo <= 0 || coupes.size() < 4) return -1;
    const double periode = 60.0 / tempo;
    double best = 0;
    for (double phase = 0; phase < periode; phase += 0.01) {
        int n = 0;
        for (double t : coupes) {
            const double r = std::fmod(t - phase + 100 * periode, periode);
            if (std::min(r, periode - r) <= 0.08) ++n;
        }
        best = std::max(best, static_cast<double>(n) / static_cast<double>(coupes.size()));
    }
    return best;
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Juger : plusieurs critères notés de 0 à 1, plusieurs types, un verdict
// ---------------------------------------------------------------------------------------------------------------
// Critères (absent = pas mesurable sur cette vidéo) :
//   perf          son rang parmi les vidéos vues (vues, sinon j'aime)
//   engagement    (j'aime + commentaires + 2 × partages) / vues
//   partage       partages / j'aime : les gens l'envoient (le signal le plus fort pour TikTok)
//   conversation  commentaires / j'aime, et commentaires qui posent des questions
//   accroche      la première seconde : type d'accroche net, première coupe rapide, texte à l'écran, phrase courte
//   rythme        coupes par 10 s proches de celles des meilleures vidéos vues, calées sur le tempo
//   niche         ses mots dans la légende, les hashtags, ce qui est dit
//   tendance      ses hashtags reviennent souvent dans ce que la veille a vu ces derniers temps
//   originalite   ses hashtags sont rares parmi les vidéos vues (peu de concurrence sur cette forme-là)
//   durable       un sujet utile longtemps (tuto, astuce, raccourci) plutôt qu'une actu qui passe
//   reproductible il peut la refaire : courte, avec de la parole (lui fait des voix-off)
//   qualite       la moyenne de ce qui fait une bonne vidéo sans compter les vues (engagement, partage, accroche, rythme)
//   potentiel     bonne vidéo pas (encore) vue : qualité haute, rang bas
//   risque        ligne rouge (1), ou polémique dans les commentaires (0,5)
// Types (plusieurs possibles) : parfaite, pepite, virale, tendance, inspiration, durable, conversation, risquee.
struct ExempleContexte {
    std::set<std::string> motsChaine;      // mots de ses sujets, formats, recherches (minuscules)
    std::vector<double> perfs;             // la mesure de performance de toutes les vidéos vues (pour le rang)
    std::map<std::string, int> tags;       // hashtag (minuscules) -> nombre de vidéos vues qui l'ont
    std::set<std::string> expressions;     // ses sujets et étiquettes collés (« fl studio » -> « flstudio ») : ses hashtags de fond
    int videos = 0;
    double rythmeTop = 6;                  // coupes par 10 s des meilleures vidéos vues (médiane du 1er quintile) : la cible du rythme
};
namespace exemples_detail {
inline std::string Colle(const std::string& s) {  // « #FL Studio » -> « flstudio »
    std::string o;
    for (unsigned char c : s)
        if (std::isalnum(c) || c >= 0x80) o += static_cast<char>(std::tolower(c));
    return o;
}
}  // namespace exemples_detail
struct ExempleNote {
    double perf = 0, engagement = -1, pertinence = 0, faisable = 0, score = 0, potentiel = 0, qualite = 0;
    std::map<std::string, double> criteres;  // nom -> 0..1 (seulement les critères mesurés)
    std::vector<std::string> types;          // parfaite, pepite, virale, tendance, inspiration, durable, conversation, risquee
    std::string verdict = "inutile";       // inutile, utile, pepite, parfaite
    std::vector<std::string> raisons;
    [[nodiscard]] bool A(const std::string& t) const { return std::find(types.begin(), types.end(), t) != types.end(); }
};

// La mesure brute : les vues si TikTok les montre, sinon les j'aime ×20 (un j'aime pour 20 vues environ).
inline double ExemplePerfBrute(const ExempleVideo& v) {
    if (v.vues > 0) return v.vues;
    if (v.likes > 0) return v.likes * 20;
    return -1;
}

inline ExempleContexte ContexteExemples(const std::vector<ExempleVideo>& vus, const std::vector<std::string>& textesChaine) {
    ExempleContexte c;
    for (const auto& t : textesChaine) {
        for (const auto& w : exemples_detail::Mots(t))
            if (w.size() >= 3) c.motsChaine.insert(w);
        if (t.size() <= 40) c.expressions.insert(exemples_detail::Colle(t));
    }
    c.videos = static_cast<int>(vus.size());
    {  // le rythme des vidéos qui marchent le mieux parmi celles vues : c'est lui la cible (essai réel : une cible fixe de
       // 6 coupes par 10 s notait 2,5/10 les vidéos les plus vues, coupées 20 fois par 10 s)
        std::vector<std::pair<double, double>> pr;
        for (const auto& v : vus)
            if (const double p = ExemplePerfBrute(v); p > 0 && v.coupesPar10s >= 0) pr.emplace_back(p, v.coupesPar10s);
        if (pr.size() >= 5) {
            std::sort(pr.begin(), pr.end(), [](const auto& a, const auto& b) { return a.first > b.first; });
            std::vector<double> top;
            for (std::size_t i = 0; i < std::max<std::size_t>(2, pr.size() / 5); ++i) top.push_back(pr[i].second);
            std::sort(top.begin(), top.end());
            // peu de vidéos mesurées : on mélange avec la cible par défaut (6), pour qu'un petit échantillon n'égare pas
            const double w = std::min(1.0, static_cast<double>(pr.size()) / 30.0);
            c.rythmeTop = std::clamp(w * top[top.size() / 2] + (1 - w) * 6.0, 2.0, 30.0);
        }
    }
    for (const auto& v : vus) {
        if (const double p = ExemplePerfBrute(v); p > 0) c.perfs.push_back(p);
        std::set<std::string> uniques;
        for (const auto& h : v.hashtags) uniques.insert(exemples_detail::Lower(h));
        for (const auto& h : uniques) ++c.tags[h];
    }
    std::sort(c.perfs.begin(), c.perfs.end());
    return c;
}

inline ExempleNote NoterExemple(const ExempleVideo& v, const ExempleContexte& c) {
    using namespace exemples_detail;
    ExempleNote n;
    auto& C = n.criteres;
    const auto pc = [](double x) { return std::format("{:.0f}", x * 10); };  // en note sur 10
    // --- performance : son rang parmi les vidéos vues (un gros compte et un petit ne se comparent pas en vues brutes,
    // mais la veille regarde les mêmes niches)
    const double p = ExemplePerfBrute(v);
    if (p > 0 && c.perfs.size() >= 5) {
        const auto below = std::lower_bound(c.perfs.begin(), c.perfs.end(), p) - c.perfs.begin();
        n.perf = static_cast<double>(below) / static_cast<double>(c.perfs.size() - 1);
    } else if (p > 0)
        n.perf = std::log10(p) / 7.0;  // trop peu de vidéos vues : 10 M de vues = 1
    n.perf = std::clamp(n.perf, 0.0, 1.0);
    if (p > 0) C["perf"] = n.perf;
    if (v.vues > 0 && v.likes >= 0) {
        n.engagement = (std::max(0.0, v.likes) + std::max(0.0, v.nbCommentaires) + 2 * std::max(0.0, v.partages)) / v.vues;
        C["engagement"] = std::min(1.0, n.engagement / 0.12);
    }
    if (v.partages >= 0 && v.likes > 0) C["partage"] = std::min(1.0, v.partages / v.likes / 0.1);
    {
        int questions = 0;
        for (const auto& x : v.commentaires) questions += x.find('?') != std::string::npos;
        double conv = -1;
        if (v.nbCommentaires >= 0 && v.likes > 0) conv = std::min(1.0, v.nbCommentaires / v.likes / 0.05);
        if (!v.commentaires.empty()) {
            const double q = std::min(1.0, 3.0 * questions / static_cast<double>(v.commentaires.size()));
            conv = conv < 0 ? q : 0.6 * conv + 0.4 * q;
        }
        if (conv >= 0) C["conversation"] = conv;
    }
    // --- forme : la première seconde, le rythme
    const std::string accroche = !v.accrocheDite.empty() ? v.accrocheDite : PremierePhrase(!v.transcription.empty() ? v.transcription : v.legende);
    {
        double a = 0;
        if (!TypeAccroche(accroche).empty()) a += 0.4;
        if (v.premiereCoupe >= 0 && v.premiereCoupe <= 0.8) a += 0.3;
        if (v.texteEcran >= 0.5) a += 0.15;
        if (!accroche.empty() && Mots(accroche).size() <= 12) a += 0.15;
        if (v.coupesPar10s >= 0 || !accroche.empty()) C["accroche"] = std::min(1.0, a);
    }
    if (v.coupesPar10s >= 0) {
        // proche du rythme des meilleures vues (tolérance : la moitié de ce rythme, au moins 3 coupes par 10 s)
        const double tol = std::max(3.0, c.rythmeTop / 2);
        double r = std::exp(-std::pow((v.coupesPar10s - c.rythmeTop) / tol, 2));
        if (const double sur = CoupesSurLeTemps(v.coupesT, v.tempo); sur >= 0.6) r = std::min(1.0, r + 0.25);
        C["rythme"] = std::clamp(r, 0.0, 1.0);
    }
    // --- où elle se place : niche, tendance, originalité, durée de vie
    std::string texte = v.legende + " " + v.transcription;
    for (const auto& h : v.hashtags) texte += " " + h;
    std::set<std::string> communs;
    for (const auto& w : Mots(texte))
        if (c.motsChaine.contains(w)) communs.insert(w);
    n.pertinence = std::min(1.0, static_cast<double>(communs.size()) / 3.0);
    C["niche"] = n.pertinence;
    if (!v.hashtags.empty() && !c.tags.empty()) {
        // une tendance : un hashtag qui revient souvent, mais pas un hashtag de fond : celui de la niche elle-même
        // (#flstudio, #lol : exactement un de ses sujets ou étiquettes), un fourre-tout (#fyp), ou un hashtag présent
        // sur plus de 40 % des vidéos vues (il est partout, il ne dit rien du moment)
        const auto deFond = [&](const std::string& h) {
            const std::string l = Colle(h);
            if (Mots(Lower(h)).empty() || c.expressions.contains(l) || c.motsChaine.contains(l)) return true;
            const auto it = c.tags.find(Lower(h));
            return it != c.tags.end() && c.videos >= 5 && it->second * 10 > c.videos * 4;
        };
        int maxF = 0, rares = 0;
        for (const auto& h : v.hashtags) {
            const auto it = c.tags.find(Lower(h));
            const int f = it == c.tags.end() ? 0 : it->second;
            rares += f <= 2;
            if (!deFond(h)) maxF = std::max(maxF, f);
        }
        C["tendance"] = maxF >= 3 ? std::min(1.0, (maxF - 1) / 4.0) : 0.0;
        C["originalite"] = static_cast<double>(rares) / static_cast<double>(v.hashtags.size());
    }
    {
        const std::string l = Lower(texte);
        const bool tuto = Has(l, {"astuce", "tuto", "comment ", "raccourci", "étape", "etape", "apprends", "guide", "erreur", "conseil", "technique"});
        const bool actu = Has(l, {"patch", "nouveau", "nouvelle", "mise à jour", "maj ", "sortie", "aujourd'hui", "cette semaine", "news"});
        C["durable"] = tuto && !actu ? 1.0 : tuto ? 0.6 : actu ? 0.2 : 0.4;
    }
    // --- lui : peut-il la refaire ?
    n.faisable = (v.duree >= 6 && v.duree <= 75 ? 0.6 : 0.2) + (!v.transcription.empty() ? 0.4 : v.sonCapte ? 0.2 : 0.0);
    C["reproductible"] = n.faisable;
    // --- risque
    double risque = 0;
    if (!CrossesLine(v.legende + " " + v.transcription, {}).empty() || !TopicProblem(v.legende).empty()) risque = 1;
    else {
        int contre = 0;
        for (const auto& x : v.commentaires) contre += Has(Lower(x), {"faux", "n'importe quoi", "nul", "fake", "arnaque", "honte", "raciste"});
        if (contre >= 2 || Has(Lower(texte), {"clash", "drama", "polémique", "polemique", "balance"})) risque = 0.5;
    }
    C["risque"] = risque;
    // --- qualité sans les vues, et potentiel (une bonne vidéo pas encore vue)
    {
        double s = 0, k = 0;
        for (const char* x : {"engagement", "partage", "accroche", "rythme", "conversation"})
            if (C.contains(x)) s += C[x], ++k;
        n.qualite = k ? s / k : 0;
        C["qualite"] = n.qualite;
        n.potentiel = k >= 2 ? std::clamp(n.qualite * (1.15 - n.perf), 0.0, 1.0) : 0;
        C["potentiel"] = n.potentiel;
    }
    n.score = 0.4 * n.perf + 0.2 * n.qualite + 0.2 * n.pertinence + 0.1 * n.faisable + 0.1 * C["durable"];
    // --- types
    const bool analysable = v.coupesPar10s >= 0 && (!v.accrocheDite.empty() || !v.transcription.empty() || v.legende.size() >= 20);
    auto type = [&](const char* t, const std::string& r) { n.types.push_back(t), n.raisons.push_back(r); };
    if (risque >= 1) {
        type("risquee", "sujet ou ton que je ne reprends pas (ligne rouge)");
        n.verdict = "inutile", n.score = 0;
        return n;
    }
    if (risque >= 0.5) type("risquee", "fait réagir par la polémique : la forme peut servir, jamais le ton");
    if (n.perf >= 0.85 && n.pertinence >= 0.66 && n.faisable >= 0.8 && analysable && risque < 0.5)
        type("parfaite", std::format("parfaite comme exemple : au sommet ({}/10), dans ma niche, et je peux la refaire", pc(n.perf)));
    // une pépite est prouvée par ceux qui l'ont vue (engagement, partages ou conversation forts), pas seulement par sa forme
    const bool publicConquis = (C.contains("engagement") && C["engagement"] >= 0.6) || (C.contains("partage") && C["partage"] >= 0.6) ||
                               (C.contains("conversation") && C["conversation"] >= 0.6);
    if (n.potentiel >= 0.45 && n.qualite >= 0.65 && n.perf < 0.6 && n.pertinence >= 0.33 && publicConquis)
        type("pepite", std::format("pépite : très bien faite ({}/10 sans compter les vues) mais encore peu vue ({}/10) : à surveiller, peu de concurrence", pc(n.qualite), pc(n.perf)));
    if (n.perf >= 0.9) type("virale", std::format("virale : parmi les plus vues ({}e centile)", std::format("{:.0f}", n.perf * 100)));
    if (C.contains("tendance") && C["tendance"] >= 0.6) type("tendance", "sur une tendance : ses hashtags reviennent partout en ce moment (à faire vite)");
    if (n.pertinence < 0.34 && C.contains("accroche") && C["accroche"] >= 0.7 && C.contains("rythme") && C["rythme"] >= 0.6 && n.perf >= 0.6)
        type("inspiration", "hors de ma niche, mais sa forme (accroche, rythme) se reprend sur mes sujets");
    if (C["durable"] >= 1.0 && n.pertinence >= 0.33) type("durable", "un sujet utile longtemps (tuto, astuce) : elle peut être vue pendant des mois");
    if (C.contains("conversation") && C["conversation"] >= 0.7) type("conversation", "elle fait parler : beaucoup de commentaires, de questions");
    if (C.contains("partage") && C["partage"] >= 0.8) n.raisons.push_back("beaucoup partagée (les gens l'envoient : forte valeur)");
    if (!communs.empty()) {
        std::string l;
        for (const auto& w : communs) l += (l.empty() ? "" : ", ") + w;
        n.raisons.push_back("dans ma niche (" + l + ")");
    }
    // --- verdict
    if (n.A("parfaite")) n.verdict = "parfaite";
    else if (n.A("pepite")) n.verdict = "pepite";
    else if (n.score >= 0.5 || n.A("virale") || n.A("inspiration") || n.A("tendance")) n.verdict = "utile";
    return n;
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Comprendre : la fiche d'un exemple
// ---------------------------------------------------------------------------------------------------------------
struct ExempleFiche {
    std::string cle, url, auteur, accroche, accrocheType, finType, legendeType, dureeBras, hashtagsBras;
    double duree = -1, premiereCoupe = -1, planMoyen = -1, texteEcran = -1, tempo = -1, coupesSurLeTemps = -1;
    double rythmeDebut = -1, rythmeMilieu = -1, rythmeFin = -1;  // coupes par 10 s : 0-3 s, 3-10 s, après 10 s
    bool parole = false, musique = false;
    int nbHashtags = 0;
    std::map<std::string, int> reactions;  // questions, suite, rires, garder, critique
    std::map<std::string, std::string> recette;  // levier du labo -> bras
    std::vector<std::string> pourquoi;      // ce qui explique son succès, en phrases
    std::vector<std::pair<std::string, std::string>> lecons;  // nœud du skill tree -> leçon
};

inline ExempleFiche AnalyserExemple(const ExempleVideo& v) {
    using namespace exemples_detail;
    ExempleFiche f;
    f.cle = v.cle, f.url = v.url, f.auteur = v.auteur, f.duree = v.duree;
    f.accroche = !v.accrocheDite.empty() ? v.accrocheDite : PremierePhrase(!v.transcription.empty() ? v.transcription : v.legende);
    if (f.accroche.size() > 200) f.accroche.resize(200);
    f.accrocheType = TypeAccroche(f.accroche);
    f.finType = TypeFin(DernierePhrase(v.transcription));
    f.parole = !v.transcription.empty();
    f.musique = v.musique;
    f.tempo = v.tempo;
    f.premiereCoupe = v.premiereCoupe, f.planMoyen = v.planMoyen, f.texteEcran = v.texteEcran;
    f.dureeBras = BrasDuree(v.duree);
    f.nbHashtags = static_cast<int>(v.hashtags.size());
    f.hashtagsBras = v.hashtags.empty() ? std::string{} : v.hashtags.size() <= 3 ? "niche3" : "mix5";
    {
        std::string leg = v.legende;
        for (const auto& h : v.hashtags)  // la légende sans ses hashtags
            if (const auto p = leg.find(h); p != std::string::npos) leg.erase(p, h.size());
        const auto mots = Mots(leg).size();
        f.legendeType = leg.find('?') != std::string::npos ? "question" : mots <= 6 ? "courte" : "mots_cles";
    }
    // rythme image par image : coupes par 10 s au début, au milieu, à la fin de ce qui a été regardé
    if (v.coupesPar10s >= 0) {
        const double fin = v.secondesVues > 0 ? v.secondesVues : v.duree > 0 ? v.duree : 30;
        const auto taux = [&](double a, double b) -> double {
            b = std::min(b, fin);
            if (b - a < 1) return -1;
            const auto n = std::count_if(v.coupesT.begin(), v.coupesT.end(), [&](double t) { return t >= a && t < b; });
            return 10.0 * static_cast<double>(n) / (b - a);
        };
        f.rythmeDebut = taux(0, 3), f.rythmeMilieu = taux(3, 10), f.rythmeFin = taux(10, fin);
    }
    f.coupesSurLeTemps = CoupesSurLeTemps(v.coupesT, v.tempo);
    // commentaires : pourquoi les gens réagissent
    for (const auto& c : v.commentaires) {
        const std::string l = Lower(c);
        if (c.find('?') != std::string::npos) ++f.reactions["questions"];
        if (Has(l, {"partie 2", "part 2", "la suite", "suite stp", "suite ?"})) ++f.reactions["suite"];
        if (Has(l, {"mdr", "ptdr", "lol", "😂", "🤣", "jpp", "hahaha"})) ++f.reactions["rires"];
        if (Has(l, {"enregistr", "je garde", "merci", "j'ai appris", "testé", "teste", "ça marche", "ca marche"})) ++f.reactions["utile"];
        if (Has(l, {"faux", "n'importe quoi", "nul", "fake", "arnaque"})) ++f.reactions["critique"];
    }
    // la recette : ce que ça donne dans les leviers de son labo
    if (!f.accrocheType.empty()) f.recette["accroche"] = f.accrocheType;
    if (!f.finType.empty()) f.recette["fin"] = f.finType;
    if (!f.dureeBras.empty()) f.recette["duree"] = f.dureeBras;
    if (!f.hashtagsBras.empty()) f.recette["hashtags"] = f.hashtagsBras;
    f.recette["legende"] = f.legendeType;
    if (f.premiereCoupe >= 0 && f.premiereCoupe <= 0.8) f.recette["ouverture"] = "resultat";  // ça bouge tout de suite
    // pourquoi, en phrases (seulement ce qui est mesuré)
    const auto fr = [](double x) { return std::format("{:.1f}", x); };
    if (!f.accroche.empty())
        f.pourquoi.push_back("Accroche" + (f.accrocheType.empty() ? std::string{} : " de type « " + f.accrocheType + " »") + " : « " + f.accroche + " »");
    if (f.premiereCoupe >= 0) f.pourquoi.push_back("Première coupe à " + fr(f.premiereCoupe) + " s" + (f.premiereCoupe <= 0.8 ? " : l'image change avant qu'on ait le temps de partir." : "."));
    if (f.rythmeDebut >= 0 && f.rythmeMilieu >= 0)
        f.pourquoi.push_back(std::format("Rythme : {} coupes par 10 s au début, {} au milieu{}.", fr(f.rythmeDebut), fr(f.rythmeMilieu),
                                         f.rythmeFin >= 0 ? ", " + fr(f.rythmeFin) + " à la fin" : std::string{}));
    if (f.texteEcran >= 0) f.pourquoi.push_back(std::format("Texte à l'écran sur {:.0f} % des images.", f.texteEcran * 100));
    if (f.coupesSurLeTemps >= 0.6) f.pourquoi.push_back(std::format("Coupes calées sur le temps de la musique ({:.0f} %, tempo {:.0f}).", f.coupesSurLeTemps * 100, f.tempo));
    else if (f.tempo > 0) f.pourquoi.push_back(std::format("Musique à {:.0f} battements par minute.", f.tempo));
    f.pourquoi.push_back(f.parole ? "Voix qui parle (le message passe par la voix)." : f.musique ? "Musique sans parole (tout passe par l'image et le texte)." : "Pas de parole entendue.");
    if (f.duree > 0) f.pourquoi.push_back(std::format("Durée : {:.0f} s.", f.duree));
    if (f.nbHashtags > 0) f.pourquoi.push_back(std::format("{} hashtag{} ({}).", f.nbHashtags, f.nbHashtags > 1 ? "s" : "", f.hashtagsBras == "niche3" ? "peu et précis" : "un mélange"));
    for (const auto& [k, n] : f.reactions)
        if (n >= 2)
            f.pourquoi.push_back(k == "questions" ? std::format("{} commentaires posent une question : elle donne envie de demander.", n)
                                 : k == "suite"   ? std::format("{} commentaires réclament une suite.", n)
                                 : k == "rires"   ? std::format("{} commentaires rient : la chute marche.", n)
                                 : k == "utile"   ? std::format("{} commentaires disent qu'elle sert (gardée, testée).", n)
                                                  : std::format("{} commentaires la contestent : la polémique fait réagir (à ne pas chercher).", n));
    // leçons pour le skill tree (forme générale, jamais les mots de l'auteur)
    if (!f.accrocheType.empty()) f.lecons.push_back({"accroche_art", "Exemple qui a percé dans ma niche : accroche de type « " + f.accrocheType + " »" +
                                                                     (f.premiereCoupe >= 0 ? ", première coupe à " + fr(f.premiereCoupe) + " s" : "") + "."});
    if (f.rythmeDebut >= 0 && f.rythmeMilieu >= 0)
        f.lecons.push_back({"art_montage", std::format("Exemple qui a percé : {} coupes par 10 s au début, {} ensuite{}.", fr(f.rythmeDebut), fr(f.rythmeMilieu),
                                                       f.texteEcran >= 0.5 ? ", texte à l'écran presque tout le temps" : "")});
    if (f.coupesSurLeTemps >= 0.6) f.lecons.push_back({"musique_beat", std::format("Exemple qui a percé : coupes calées sur le temps ({:.0f} battements par minute).", f.tempo)});
    if (!f.finType.empty()) f.lecons.push_back({"relance_fin", "Exemple qui a percé : fin de type « " + f.finType + " »."});
    if (f.reactions.count("suite") && f.reactions["suite"] >= 2) f.lecons.push_back({"communaute", "Un exemple qui perce fait réclamer une partie 2 : prévoir la suite."});
    if (f.nbHashtags > 0) f.lecons.push_back({"publication", std::format("Exemple qui a percé : {} hashtag{}, légende {}.", f.nbHashtags, f.nbHashtags > 1 ? "s" : "", f.legendeType == "question" ? "en question" : f.legendeType == "courte" ? "courte" : "avec des mots-clés")});
    return f;
}

inline nlohmann::json FicheJson(const ExempleFiche& f, const ExempleNote& n) {
    nlohmann::json j = {{"cle", f.cle}, {"url", f.url}, {"auteur", f.auteur}, {"accroche", f.accroche}, {"accroche_type", f.accrocheType},
                        {"fin_type", f.finType}, {"duree", f.duree}, {"premiere_coupe", f.premiereCoupe}, {"plan_moyen", f.planMoyen},
                        {"rythme", {{"debut", f.rythmeDebut}, {"milieu", f.rythmeMilieu}, {"fin", f.rythmeFin}}}, {"texte_ecran", f.texteEcran},
                        {"tempo", f.tempo}, {"coupes_sur_le_temps", f.coupesSurLeTemps}, {"parole", f.parole}, {"musique", f.musique},
                        {"reactions", f.reactions}, {"recette", f.recette}, {"pourquoi", f.pourquoi},
                        {"note", {{"verdict", n.verdict}, {"score", std::round(n.score * 100) / 100}, {"perf", std::round(n.perf * 100) / 100},
                                  {"pertinence", std::round(n.pertinence * 100) / 100}, {"types", n.types}, {"raisons", n.raisons}}}};
    for (const auto& [k, x] : n.criteres) j["note"]["criteres"][k] = std::round(x * 100) / 100;
    return j;
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Tester : le chantier d'un exemple parfait
// ---------------------------------------------------------------------------------------------------------------
struct EssaiChantier {
    double juge = 0, fidelite = 0, score = 0;
    bool trop_proche = false;
    std::vector<std::string> ecarts;
};

// Consigne pour le script : la FORME de l'exemple, à remplir avec son sujet à lui
inline std::string ConsigneChantier(const nlohmann::json& fiche) {
    std::string s = "Tu travailles d'après une vidéo qui a percé dans ta niche. Reprends sa FORME, jamais ses mots ni son sujet exact :\n";
    for (const auto& p : fiche.value("pourquoi", nlohmann::json::array()))
        if (p.is_string() && p.get<std::string>().rfind("Accroche", 0) != 0) s += "- " + p.get<std::string>() + "\n";
    const std::string t = fiche.value("accroche_type", std::string{});
    if (!t.empty()) s += "- Ton accroche est du même type (« " + t + " »), écrite avec tes mots, sur ton sujet.\n";
    const std::string fin = fiche.value("fin_type", std::string{});
    if (!fin.empty()) s += "- Ta fin est du même type (« " + fin + " »).\n";
    if (const double d = fiche.value("duree", -1.0); d > 0) s += std::format("- Vise environ {:.0f} s.\n", d);
    return s;
}

// Ce que la version suivante doit éviter (court : chaque version du chantier est écrite à neuf, dans un contexte limité)
inline std::string ChantierAEviter(const std::vector<std::string>& problemes, const std::vector<std::string>& accrochesDeja = {}) {
    std::string s = "Écris une version VRAIMENT différente des précédentes : autre angle, autres mots.\n";
    // essai réel : sans cette liste, le petit modèle redonnait la même accroche à chaque version
    if (!accrochesDeja.empty()) {
        s += "Accroches déjà essayées, à NE PAS reprendre (même type d'accroche, mais d'autres mots) :\n";
        for (std::size_t i = 0; i < accrochesDeja.size() && i < 4; ++i) s += "- « " + accrochesDeja[i].substr(0, 160) + " »\n";
    }
    if (!problemes.empty()) {
        s += "Défauts à éviter, relevés sur la meilleure version jusqu'ici :\n";
        for (std::size_t i = 0; i < problemes.size() && i < 5; ++i) s += "- " + problemes[i].substr(0, 200) + "\n";
    }
    return s;
}

// Juge un essai : la note de son juge (0..1), sa fidélité à la recette (0..1), et qu'il ne recopie pas l'original
inline EssaiChantier JugerEssai(const nlohmann::json& fiche, const std::string& accrocheEssai, const std::string& derniereLigne, double dureeEssai,
                                double jugeP) {
    EssaiChantier e;
    e.juge = std::clamp(jugeP, 0.0, 1.0);
    double pts = 0, total = 0;
    if (const std::string t = fiche.value("accroche_type", std::string{}); !t.empty()) {
        total += 2;
        if (TypeAccroche(accrocheEssai) == t) pts += 2;
        else e.ecarts.push_back("accroche pas du type « " + t + " »");
    }
    if (const std::string t = fiche.value("fin_type", std::string{}); !t.empty()) {
        total += 1;
        if (TypeFin(derniereLigne) == t) pts += 1;
        else e.ecarts.push_back("fin pas du type « " + t + " »");
    }
    if (const double d = fiche.value("duree", -1.0); d > 0 && dureeEssai > 0) {
        total += 1;
        const double r = dureeEssai / d;
        if (r >= 0.7 && r <= 1.3) pts += 1;
        else e.ecarts.push_back(std::format("durée {:.0f} s au lieu d'environ {:.0f} s", dureeEssai, d));
    }
    {
        total += 1;  // une accroche courte : la première phrase se lit d'un coup d'œil
        if (exemples_detail::Mots(accrocheEssai).size() <= 14) pts += 1;
        else e.ecarts.push_back("accroche trop longue");
    }
    e.fidelite = total > 0 ? pts / total : 0;
    // jamais une copie : mots en commun avec l'accroche de l'original
    {
        const auto a = exemples_detail::Mots(fiche.value("accroche", std::string{})), b = exemples_detail::Mots(accrocheEssai);
        std::set<std::string> sa(a.begin(), a.end()), sb(b.begin(), b.end()), inter;
        for (const auto& w : sa)
            if (sb.contains(w)) inter.insert(w);
        const double jac = sa.empty() || sb.empty() ? 0 : static_cast<double>(inter.size()) / static_cast<double>(sa.size() + sb.size() - inter.size());
        if (jac >= 0.5) e.trop_proche = true, e.ecarts.push_back("trop proche des mots de l'original");
    }
    e.score = e.trop_proche ? 0 : 0.6 * e.juge + 0.4 * e.fidelite;
    return e;
}
inline constexpr double kSeuilChantier = 0.62;  // sous ce score, aucun essai ne sort

// Ce qu'il retient des essais (pour le skill tree)
inline std::string LeconEssais(const nlohmann::json& fiche, const std::vector<EssaiChantier>& essais) {
    if (essais.empty()) return {};
    const auto best = std::max_element(essais.begin(), essais.end(), [](const auto& a, const auto& b) { return a.score < b.score; });
    std::string t = fiche.value("accroche_type", std::string{});
    if (t.empty()) t = "sans type net";
    if (best->score >= kSeuilChantier)
        return std::format("Testé {} version{} d'une recette qui a percé (accroche « {} ») : la meilleure fait {:.1f}/10 à mon juge, fidèle à {:.0f} %.",
                           essais.size(), essais.size() > 1 ? "s" : "", t, best->juge * 10, best->fidelite * 100);
    std::map<std::string, int> ecarts;
    for (const auto& e : essais)
        for (const auto& x : e.ecarts) ++ecarts[x];
    std::string pire;
    int m = 0;
    for (const auto& [x, n] : ecarts)
        if (n > m) m = n, pire = x;
    return std::format("Recette qui a percé ailleurs (accroche « {} ») : je n'ai pas su la refaire en {} essai{} (meilleur {:.1f}/10){}.", t, essais.size(),
                       essais.size() > 1 ? "s" : "", best->juge * 10, pire.empty() ? "" : ", surtout : " + pire);
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Vérifier : la vidéo sortie d'un chantier, face à la médiane de sa chaîne
// ---------------------------------------------------------------------------------------------------------------
struct BilanChantierRes {
    bool pret = false, confirme = false;
    double ratio = 0;
    std::string lecon;
};
inline BilanChantierRes BilanChantier(const nlohmann::json& chantier, double vuesVideo, double medianeChaine) {
    BilanChantierRes b;
    if (vuesVideo < 0 || medianeChaine <= 0) return b;
    b.pret = true;
    b.ratio = vuesVideo / medianeChaine;
    b.confirme = b.ratio >= 1.5;
    const std::string t = chantier.value("fiche", nlohmann::json::object()).value("accroche_type", std::string{"?"});
    b.lecon = b.confirme ? std::format("Recette copiée d'un exemple qui a percé (accroche « {} ») : confirmée sur MA chaîne, {:.1f} fois ma médiane.", t, b.ratio)
              : b.ratio >= 0.8 ? std::format("Recette d'un exemple qui a percé (accroche « {} ») : dans ma moyenne sur ma chaîne ({:.1f} fois ma médiane), pas de miracle.", t, b.ratio)
                               : std::format("Recette d'un exemple qui a percé (accroche « {} ») : ratée sur MA chaîne ({:.1f} fois ma médiane). Ce qui marche ailleurs ne marche pas forcément chez moi.", t, b.ratio);
    return b;
}

// ---------------------------------------------------------------------------------------------------------------
// La séance d'étude : tout ce que fait OMNIS avec sa veille, en une fonction (ContentStudio l'appelle, et le banc
// d'essai tools/sim/partietest.cpp aussi : le même code tourne sur ton PC et dans le test).
//   st     : son état (<données>/exemples.json), modifié ici
//   jsonl  : pont/veille/videos.jsonl
//   textes : ses sujets, les étiquettes de ses idées, ses formats et recherches (pour reconnaître sa niche ; pas les
//            titres, dont les mots courants feraient passer n'importe quoi pour sa niche)
//   mine   : les retours de ses vidéos (pour vérifier un chantier sorti)
// ---------------------------------------------------------------------------------------------------------------
struct EtudeExemples {
    int nouvelles = 0, utiles = 0, parfaites = 0;
    std::map<std::string, int> parType;
    std::vector<std::tuple<std::string, std::string, std::string>> arbre;  // nœud, leçon, source : pour son skill tree
    std::vector<std::pair<std::string, std::string>> notes;                // sujet, texte : pour sa mémoire de leçons
    std::vector<std::string> journal;
    std::string report;
};

inline EtudeExemples EtudierExemples(nlohmann::json& st, const std::string& jsonl, const std::vector<std::string>& textes, const std::vector<Feedback>& mine,
                                     long long now) {
    EtudeExemples e;
    if (!st.is_object()) st = nlohmann::json::object();
    for (const char* k : {"vus", "fiches", "historique"})
        if (!st.contains(k) || !st[k].is_array()) st[k] = nlohmann::json::array();
    std::set<std::string> vus;
    for (const auto& c : st["vus"])
        if (c.is_string()) vus.insert(c.get<std::string>());
    // ce que la veille a vu (les 3 000 dernières lignes au plus)
    std::vector<ExempleVideo> tout;
    {
        std::vector<std::string> lignes;
        std::size_t p = 0;
        while (p < jsonl.size()) {
            std::size_t q = jsonl.find('\n', p);
            if (q == std::string::npos) q = jsonl.size();
            if (q - p > 2) lignes.push_back(jsonl.substr(p, q - p));
            p = q + 1;
        }
        if (lignes.size() > 3000) lignes.erase(lignes.begin(), lignes.end() - 3000);
        for (const auto& l : lignes)
            if (ExempleVideo v = LireExemple(nlohmann::json::parse(l, nullptr, false)); !v.url.empty()) tout.push_back(std::move(v));
    }
    int lecons = 0;
    if (!tout.empty()) {
        const ExempleContexte cx = ContexteExemples(tout, textes);
        for (const auto& v : tout) {
            if (vus.contains(v.cle)) continue;
            vus.insert(v.cle), st["vus"].push_back(v.cle), ++e.nouvelles;
            const ExempleNote n = NoterExemple(v, cx);
            for (const auto& t : n.types) ++e.parType[t];
            if (n.verdict == "inutile") continue;
            ++e.utiles;
            const ExempleFiche f = AnalyserExemple(v);
            nlohmann::json fj = FicheJson(f, n);
            fj["vu_le"] = now;
            const std::string resume = f.pourquoi.empty() ? f.accroche : f.pourquoi.front();
            if (n.verdict == "parfaite") {
                ++e.parfaites;
                // ce qu'un exemple parfait m'apprend va dans mon skill tree (6 leçons par séance au plus)
                for (const auto& [noeud, texte] : f.lecons)
                    if (lecons < 6) e.arbre.emplace_back(noeud, texte, "exemple TikTok"), ++lecons;
                e.notes.emplace_back("pourquoi une vidéo a percé", resume);
            } else if (n.A("inspiration")) {
                // hors de ma niche : seulement la forme (accroche, montage, son), jamais le sujet
                for (const auto& [noeud, texte] : f.lecons)
                    if (lecons < 6 && (noeud == "accroche_art" || noeud == "art_montage" || noeud == "musique_beat")) {
                        std::string t = texte;
                        if (const auto k = t.find("Exemple qui a percé"); k != std::string::npos) t.replace(k, 19, "Vidéo hors de ma niche qui a percé");
                        e.arbre.emplace_back(noeud, t, "exemple TikTok (inspiration)"), ++lecons;
                    }
            } else if (n.A("pepite"))
                e.notes.emplace_back("pépite repérée (bien faite, encore peu vue)", resume);
            st["fiches"].push_back(fj);
        }
        // je garde les 40 meilleures fiches, et le souvenir des 6 000 dernières vidéos vues
        auto& fs_ = st["fiches"];
        std::stable_sort(fs_.begin(), fs_.end(), [](const auto& a, const auto& b) {
            return a.value("note", nlohmann::json::object()).value("score", 0.0) > b.value("note", nlohmann::json::object()).value("score", 0.0);
        });
        if (fs_.size() > 40) fs_.erase(fs_.begin() + 40, fs_.end());
        if (st["vus"].size() > 6000) st["vus"].erase(st["vus"].begin(), st["vus"].end() - 6000);
        if (e.nouvelles) e.journal.push_back(std::format("exemples : {} vidéo(s) jugée(s), {} utile(s), {} parfaite(s)", e.nouvelles, e.utiles, e.parfaites));
        if (e.parfaites || e.parType["pepite"]) {
            static const std::vector<std::pair<const char*, const char*>> noms = {{"parfaite", "parfaite"}, {"pepite", "pépite"}, {"virale", "virale"},
                                                                                  {"tendance", "sur une tendance"}, {"inspiration", "inspiration"},
                                                                                  {"durable", "durable"}, {"conversation", "qui fait parler"}, {"risquee", "risquée"}};
            std::string l;
            for (const auto& [k, nom] : noms)
                if (e.parType[k]) l += (l.empty() ? "" : ", ") + std::format("{} {}", e.parType[k], nom);
            e.report = std::format("J'ai étudié {} vidéo{} TikTok ({} utile{}) : {}.", e.nouvelles, e.nouvelles > 1 ? "s" : "", e.utiles, e.utiles > 1 ? "s" : "", l);
        }
    }
    const auto dire = [&](const std::string& x) { e.report += (e.report.empty() ? "" : " ") + x; };
    // le chantier : vérifier celui qui est sorti, sinon en ouvrir un sur le meilleur exemple pas encore travaillé
    nlohmann::json& ch = st["chantier"];
    if (ch.is_object() && ch.value("etat", std::string{}) == "sorti") {
        const std::string id = ch.value("id", std::string{});
        std::vector<double> autres;
        double vues = -1;
        long long le = 0;
        for (const auto& f : mine) {
            if (f.id == id) vues = f.vues, le = f.publieLe;
            else if (f.publie && f.vues >= 0) autres.push_back(f.vues);
        }
        std::sort(autres.begin(), autres.end());
        const double med = autres.size() >= 5 ? autres[autres.size() / 2] : -1;
        if (vues >= 0 && le > 0 && now - le >= 3 * 86400) {  // jugée sur ses chiffres à 3 jours
            if (const BilanChantierRes b = BilanChantier(ch, vues, med); b.pret) {
                e.arbre.emplace_back("analyse", b.lecon, "test d'un exemple");
                e.notes.emplace_back("recette testée sur ma chaîne", b.lecon);
                dire(b.lecon);
                ch["bilan"] = {{"ratio", std::round(b.ratio * 100) / 100}, {"confirme", b.confirme}, {"le", now}};
                ch["etat"] = b.confirme ? "confirme" : "infirme";
            } else ch["etat"] = "sans_mesure";
            st["historique"].push_back(ch), ch = nullptr;
        } else if (now - ch.value("ouvert", now) > 20 * 86400)
            ch["etat"] = "perdu", st["historique"].push_back(ch), ch = nullptr;
    } else if (ch.is_object() && now - ch.value("ouvert", now) > 7 * 86400)  // pas testé en 7 jours : l'exemple a vieilli
        ch["etat"] = "abandonne", st["historique"].push_back(ch), ch = nullptr;
    if (!ch.is_object()) {
        std::set<std::string> deja;
        for (const auto& h : st["historique"]) deja.insert(h.value("fiche", nlohmann::json::object()).value("cle", std::string{}));
        // une parfaite d'abord ; sinon une pépite très bien faite que je peux refaire (moins sûre : elle n'a pas encore été vue)
        const auto candidate = [&](const nlohmann::json& f, bool pepite) {
            const nlohmann::json n = f.value("note", nlohmann::json::object());
            if (deja.contains(f.value("cle", std::string{})) || now - f.value("vu_le", now) >= 5 * 86400) return false;
            if (!pepite) return n.value("verdict", std::string{}) == "parfaite";
            const nlohmann::json c = n.value("criteres", nlohmann::json::object());
            return n.value("verdict", std::string{}) == "pepite" && c.value("qualite", 0.0) >= 0.75 && c.value("reproductible", 0.0) >= 0.8 &&
                   !f.value("accroche_type", std::string{}).empty();
        };
        std::optional<nlohmann::json> choisi;
        for (bool pep : {false, true}) {
            for (const auto& f : st["fiches"])
                if (candidate(f, pep)) {
                    choisi = f;
                    break;
                }
            if (choisi) break;
        }
        if (choisi) {
            const bool pep = choisi->value("note", nlohmann::json::object()).value("verdict", std::string{}) == "pepite";
            ch = {{"fiche", *choisi}, {"etat", "a_tester"}, {"ouvert", now}, {"depuis", pep ? "pepite" : "parfaite"}};
            e.journal.push_back(std::format("chantier ouvert sur {} ({})", pep ? "une pépite" : "un exemple parfait", choisi->value("url", std::string{})));
            dire(pep ? "Je travaille sur une pépite (très bien faite, encore peu vue) : je la teste avant de sortir quoi que ce soit."
                     : "Je travaille sur un exemple qui a percé : je le teste avant de sortir quoi que ce soit.");
        }
    }
    if (st["historique"].size() > 50) st["historique"].erase(st["historique"].begin(), st["historique"].end() - 50);
    return e;
}

// La vue pour Omnis Diffusion et le launcher (pont/exemples.json) : sans la liste des vidéos vues
inline nlohmann::json VueExemples(const nlohmann::json& st, long long now) {
    nlohmann::json vue = {{"schema", "omnis-pont/1"}, {"maj", now}, {"fiches", nlohmann::json::array()},
                          {"chantier", st.value("chantier", nlohmann::json(nullptr))}, {"historique", st.value("historique", nlohmann::json::array())}};
    const nlohmann::json fiches = st.value("fiches", nlohmann::json::array());
    for (std::size_t i = 0; i < fiches.size() && i < 15; ++i) vue["fiches"].push_back(fiches[i]);
    return vue;
}

}  // namespace companion
