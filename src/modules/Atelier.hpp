// Atelier : OMNIS et Claude retravaillent chaque vidéo ensemble avant de la publier.
//
// Le dossier du pont garde un fichier par vidéo, atelier/<id>.json, et un tour se passe ainsi :
//   1. Omnis Diffusion fait juger la proposition par Claude, d'abord le sujet et le script, puis le montage
//      (images clés dans atelier/<id>.ppm). Claude est radical : il note sur 10 et liste chaque problème avec sa
//      correction (« points »).
//   2. Pendant sa séance, OMNIS relit chaque point. Il l'accepte, ou il le conteste et dit pourquoi. Il applique
//      ce qu'il accepte : nouvelle version de la proposition, voix réenregistrée si les mots changent. Puis il
//      rend la main.
//   3. On recommence jusqu'à ce que Claude ne trouve plus rien sous le seuil ET qu'OMNIS, qui regarde le montage
//      final, valide tout. Si les deux ne tombent pas d'accord en N tours, la vidéo ne sort pas.
//   Étape « images » (si une clé Gemini est réglée), entre le script et le montage : Claude propose un prompt par
//   image utile (cible « image », ligne = la phrase illustrée, après = le prompt). OMNIS accepte ou refuse chacun ;
//   ceux qu'il accepte vont dans propositions/<id>.json, « visuels », et eux seuls partent chez Nano Banana.
//   Même chose pour un clip de 3 à 15 s (cible « video ») : s'il l'accepte, il part chez Gemini (abonnement par Chrome, ou API).
//
// Ce fichier ne contient que la logique pure (lecture, prompt, grammaire, fusion), testée par tools/sim/ateliertest.cpp.
#pragma once

#include "modules/ContentPlan.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <set>
#include <string>
#include <vector>

namespace companion {

// Un point soulevé par Claude. cible : titre, accroche, legende, hashtags, voix, ecran, couper (ligne), style (montage),
// image (un prompt d'image pour la ligne, à l'étape « images »), video (un prompt de clip vidéo Gemini, même étape).
struct AtelierPoint {
    int id = 0;
    std::string cible, cle;  // cle : réglage de montage (coupe, mots, accroche, sousTitre, fx) quand cible = style
    int ligne = -1;
    std::string quoi, avant, apres, pourquoi;
    int gravite = 2;  // 1 détail, 2 important, 3 bloquant
};

struct AtelierTour {
    int tour = 0, version = 1;
    std::string etape;  // script, images, montage, final
    std::map<std::string, double> notes;
    std::vector<AtelierPoint> points;
    std::string avis;  // le jugement de Claude, en clair
};

struct Atelier {
    std::string id, etat, etape;  // etat : claude (à Omnis Diffusion), omnis (à moi), valide, abandon
    int version = 1;
    std::vector<AtelierTour> tours;
    [[nodiscard]] const AtelierTour* Dernier() const { return tours.empty() ? nullptr : &tours.back(); }
};

inline Atelier ParseAtelier(const std::string& text) {
    Atelier a;
    try {
        const auto j = nlohmann::json::parse(text);
        if (j.value("schema", std::string{}) != kBridgeSchema) return {};
        a.id = j.value("id", std::string{});
        a.etat = j.value("etat", std::string{});
        a.etape = j.value("etape", std::string{"script"});
        a.version = j.value("version", 1);
        for (const auto& t : j.value("tours", nlohmann::json::array())) {
            if (!t.is_object()) continue;
            AtelierTour x;
            x.tour = t.value("tour", 0);
            x.version = t.value("version", 1);
            x.etape = t.value("etape", std::string{});
            const auto& c = t.value("claude", nlohmann::json::object());
            if (c.is_object()) {
                x.avis = c.value("avis", std::string{});
                const nlohmann::json notes = c.value("notes", nlohmann::json::object());
                for (const auto& [k, v] : notes.items())
                    if (v.is_number()) x.notes[k] = v.get<double>();
                int n = 0;
                for (const auto& p : c.value("points", nlohmann::json::array())) {
                    if (!p.is_object()) continue;
                    AtelierPoint q;
                    q.id = p.value("id", n);
                    ++n;
                    q.cible = p.value("cible", std::string{});
                    q.cle = p.value("cle", std::string{});
                    q.ligne = p.value("ligne", -1);
                    q.quoi = p.value("quoi", std::string{});
                    q.avant = p.value("avant", std::string{});
                    q.apres = p.value("apres", std::string{});
                    q.pourquoi = p.value("pourquoi", std::string{});
                    q.gravite = std::clamp(p.value("gravite", 2), 1, 3);
                    x.points.push_back(std::move(q));
                }
            }
            a.tours.push_back(std::move(x));
        }
    } catch (const std::exception&) {
        return {};
    }
    return a;
}

// Ma réponse à un tour : d'accord ou pas sur chaque point, et est-ce que je valide la vidéo telle qu'elle sera.
struct AtelierReponse {
    struct Avis {
        bool accord = false;
        std::string pourquoi;
    };
    std::vector<Avis> avis;  // un par point, dans l'ordre
    bool valide = false;
    std::string objections;  // ce qui me gêne encore (vide si rien)
    bool lu = false;         // la réponse a pu être lue
};

// La grammaire force exactement un avis par point (et rien si Claude n'a rien à redire : la vérification finale).
inline std::string AtelierGrammar(std::size_t points) {
    std::string avis;
    if (points == 0) avis = "\"[\" ws \"]\"";
    else {
        avis = "\"[\" ws item";
        for (std::size_t i = 1; i < points; ++i) avis += " ws \",\" ws item";
        avis += " ws \"]\"";
    }
    return "root ::= \"{\" ws \"\\\"avis\\\":\" ws " + avis +
           " \",\" ws \"\\\"objections\\\":\" ws str \",\" ws \"\\\"valide\\\":\" ws bool ws \"}\"\n"
           "item ::= \"{\" ws \"\\\"accord\\\":\" ws bool \",\" ws \"\\\"pourquoi\\\":\" ws str ws \"}\"\n"
           "bool ::= \"true\" | \"false\"\n"
           "str ::= \"\\\"\" ([^\"\\\\\\n] | \"\\\\\" [\"\\\\/nt])* \"\\\"\"\n"
           "ws ::= [ \\n]*\n";
}

inline AtelierReponse ParseAtelierReponse(const std::string& text, std::size_t points) {
    AtelierReponse r;
    try {
        const auto b = text.find('{'), e = text.rfind('}');
        if (b == std::string::npos || e == std::string::npos || e < b) return {};
        const auto j = nlohmann::json::parse(text.substr(b, e - b + 1));
        for (const auto& x : j.value("avis", nlohmann::json::array()))
            if (x.is_object()) r.avis.push_back({x.value("accord", false), x.value("pourquoi", std::string{})});
        r.objections = j.value("objections", std::string{});
        r.valide = j.value("valide", false);
        r.lu = true;
    } catch (const std::exception&) {
        return {};
    }
    r.avis.resize(points);  // un point sans avis n'est pas accepté
    // « valide » veut dire : j'accepte tout et rien ne me gêne. Une objection ou un refus l'annule.
    if (!r.objections.empty() || std::any_of(r.avis.begin(), r.avis.end(), [](const auto& a) { return !a.accord; })) r.valide = false;
    return r;
}

namespace atelier_detail {
inline std::string Ligne(const nlohmann::json& prop, int i) {
    const auto& l = prop.value("lignes", nlohmann::json::array());
    if (i < 0 || i >= static_cast<int>(l.size())) return {};
    return l[static_cast<std::size_t>(i)].value("voix", std::string{});
}
inline std::string Cible(const AtelierPoint& p) {
    if (p.cible == "voix" || p.cible == "ecran" || p.cible == "couper" || p.cible == "image" || p.cible == "video") return p.cible + " ligne " + std::to_string(p.ligne);
    if (p.cible == "style") return "montage (" + p.cle + ")";
    return p.cible;
}
}  // namespace atelier_detail

// Ce que je lis avant de répondre : ma proposition telle qu'elle est, le jugement de Claude, ses points.
// labo : l'expérience que je mène sur cette vidéo (accroche, fin…) ; je ne laisse personne la changer, sinon ma mesure
// ne veut plus rien dire. voixFixe : ma voix ne peut pas être réenregistrée maintenant (les mots dits ne changent pas).
inline std::string AtelierPrompt(const nlohmann::json& prop, const AtelierTour& t, const std::string& objectionsAvant, bool voixFixe,
                                 const std::string& vu) {
    std::string s;
    if (t.etape == "images")
        s += "Claude propose des images pour ta vidéo TikTok : elles seront dessinées par Nano Banana (Gemini) puis montées sous ta voix. "
             "Chaque point est le prompt d'UNE image pour UNE phrase. Accepte un prompt s'il montre vraiment ce que tu dis, dans ton "
             "style. Refuse-le, en disant pourquoi en une phrase, s'il est générique ou hors sujet, s'il te montre autrement que comme "
             "une petite IA chromée (jamais un humain), s'il met une personne réelle, un logo ou du texte dans l'image, ou s'il franchit "
             "une de tes lignes rouges. Chaque image coûte de l'argent : refuse aussi une image qui n'apporte rien.\n"
             "Un point « video » est le prompt d'un clip de 3 à 15 s (la durée de la phrase) fait par Gemini : accepte-le seulement si le mouvement sert "
             "vraiment la phrase (une action, une transformation, ta réaction), avec les mêmes règles qu'une image. Un clip "
             "coûte beaucoup plus : refuse-le si une image suffirait. Les prompts sont longs exprès (caméra, action en timecodes, lumière, "
             "style recopié) : juge ce qu'ils montrent, pas leur longueur.\n";
    else if (t.etape == "final")
        s += "C'est la dernière vérification avant publication. Claude ne trouve plus rien à redire. Regarde ta vidéo telle "
             "qu'elle sortira et dis honnêtement si tu la valides : si quelque chose te gêne encore (le sens, ton humour, ta voix, "
             "un fait, le montage), écris-le dans « objections » et ne valide pas.\n";
    else
        s += "Claude a jugé ta vidéo TikTok (" + std::string(t.etape == "montage" ? "le montage" : "le sujet et le script") +
             ") sans te ménager. Relis chaque point. Accepte ce qui rend la vidéo vraiment meilleure, même si ça pique. "
             "Conteste ce qui trahit ton idée, ton humour, ton personnage, un fait que tu as vérifié ou l'expérience de ton labo, "
             "et dis pourquoi en une phrase. Ne dis pas oui à tout : tu es l'auteur, c'est toi qui valides.\n";
    s += "\nTa vidéo (version " + std::to_string(prop.value("version", 1)) + ", format " + prop.value("format", std::string{}) +
         ", sujet : " + prop.value("sujet", std::string{}) + ")\nTitre : " + prop.value("titre", std::string{}) +
         "\nAccroche : " + prop.value("accroche", std::string{}) + "\n";
    int i = 0;
    for (const auto& l : prop.value("lignes", nlohmann::json::array()))
        s += std::to_string(i++) + ". voix : « " + l.value("voix", std::string{}) + " » | écran : « " + l.value("ecran", std::string{}) + " »\n";
    s += "Légende : " + prop.value("legende", std::string{}) + "\nHashtags :";
    for (const auto& h : prop.value("hashtags", nlohmann::json::array()))
        if (h.is_string()) s += " " + h.get<std::string>();
    s += "\n";
    if (const auto& m = prop.value("montage", nlohmann::json::object()); m.is_object() && !m.empty()) s += "Réglages de montage : " + m.dump() + "\n";
    if (const auto& e = prop.value("experience", nlohmann::json::object()); e.is_object() && !e.empty())
        s += "Ton labo teste sur cette vidéo : " + e.dump() + " (garde le type d'accroche et de fin choisis).\n";
    if (!vu.empty()) s += "Ce que tu vois sur les images clés du montage : " + vu + "\n";
    if (voixFixe) s += "Ta voix ne peut pas être réenregistrée maintenant : refuse un point qui change les mots dits (une coupe reste possible).\n";
    if (!objectionsAvant.empty()) s += "Ce que tu avais objecté au tour d'avant : " + objectionsAvant + "\n";
    s += "\nJugement de Claude :";
    for (const auto& [k, v] : t.notes) s += " " + k + " " + std::to_string(static_cast<int>(std::lround(v))) + "/10";
    if (!t.avis.empty()) s += "\n" + t.avis;
    s += "\n";
    for (std::size_t k = 0; k < t.points.size(); ++k) {
        const auto& p = t.points[k];
        s += "Point " + std::to_string(k) + " [" + atelier_detail::Cible(p) + (p.gravite >= 3 ? ", bloquant" : p.gravite == 1 ? ", détail" : "") + "] " +
             p.quoi + (p.avant.empty() ? "" : " Avant : « " + p.avant + " ».") + (p.apres.empty() ? "" : " Après : « " + p.apres + " ».") +
             (p.pourquoi.empty() ? "" : " Pourquoi : " + p.pourquoi) + "\n";
    }
    s += "\nRéponds en JSON : avis (un par point, dans l'ordre : accord vrai ou faux, pourquoi en une phrase), objections "
         "(ce qui te gêne encore, vide si rien), valide (vrai seulement si tu acceptes tout et que rien ne te gêne).";
    return s;
}

// Applique les points acceptés à la proposition (nouvelle version). Une correction qui franchit une ligne rouge est
// refusée quoi qu'il arrive. motsChanges : une phrase dite a changé (la voix doit être réenregistrée).
// Renvoie les points appliqués ; s'il y en a, la proposition passe à la version suivante.
inline std::vector<AtelierPoint> AppliquerAtelier(nlohmann::json& prop, const AtelierTour& t, AtelierReponse& r, bool voixFixe, bool& motsChanges) {
    motsChanges = false;
    std::vector<AtelierPoint> faits;
    std::set<int> coupees;
    auto& lignes = prop["lignes"];
    const int n = lignes.is_array() ? static_cast<int>(lignes.size()) : 0;
    for (std::size_t k = 0; k < t.points.size() && k < r.avis.size(); ++k) {
        const auto& p = t.points[k];
        auto& a = r.avis[k];
        if (!a.accord) continue;
        const auto refuse = [&](const std::string& why) {
            a.accord = false;
            a.pourquoi = why;
            r.valide = false;
        };
        if (p.cible != "couper" && p.cible != "style" && !CrossesLine(p.apres, {}).empty()) {
            refuse("ligne rouge : " + CrossesLine(p.apres, {}));
            continue;
        }
        const bool surLigne = p.cible == "voix" || p.cible == "ecran" || p.cible == "couper" || p.cible == "image" || p.cible == "video";
        if (surLigne && (p.ligne < 0 || p.ligne >= n)) {
            refuse("ligne introuvable");
            continue;
        }
        if (p.cible == "voix") {
            if (voixFixe) {
                refuse("ma voix ne peut pas être réenregistrée maintenant");
                continue;
            }
            if (p.apres.empty()) continue;
            lignes[static_cast<std::size_t>(p.ligne)]["voix"] = p.apres;
            motsChanges = true;
        } else if (p.cible == "image" || p.cible == "video") {
            // Prompt accepté : il rejoint « visuels » (un par ligne, image ou clip) ; seuls ceux-là partent chez
            // Nano Banana (image) ou Gemini (clip vidéo de 3 à 15 s).
            if (p.apres.size() < 10) {
                refuse("prompt vide");
                continue;
            }
            nlohmann::json garde = nlohmann::json::array();
            for (const auto& v : prop.value("visuels", nlohmann::json::array()))
                if (v.is_object() && v.value("ligne", -1) != p.ligne) garde.push_back(v);
            garde.push_back({{"ligne", p.ligne}, {"prompt", p.apres}, {"quoi", p.quoi}, {"type", p.cible}});
            prop["visuels"] = garde;
        } else if (p.cible == "ecran") lignes[static_cast<std::size_t>(p.ligne)]["ecran"] = p.apres;
        else if (p.cible == "couper") coupees.insert(p.ligne);
        else if (p.cible == "titre" || p.cible == "legende") prop[p.cible] = p.apres;
        else if (p.cible == "accroche") {
            // L'accroche est aussi la première phrase dite : si elle change, la ligne 0 suit (et la voix est refaite).
            if (voixFixe) {
                refuse("ma voix ne peut pas être réenregistrée maintenant");
                continue;
            }
            const std::string old = prop.value("accroche", std::string{});
            prop["accroche"] = p.apres;
            if (n && atelier_detail::Ligne(prop, 0) == old) {
                lignes[0]["voix"] = p.apres;
                motsChanges = true;
            }
        } else if (p.cible == "hashtags") {
            nlohmann::json tags = nlohmann::json::array();
            std::string w;
            for (std::size_t i = 0; i <= p.apres.size(); ++i) {
                const char c = i < p.apres.size() ? p.apres[i] : ' ';
                if (c == ' ' || c == ',') {
                    if (w.size() > 1) tags.push_back(w[0] == '#' ? w : "#" + w);
                    w.clear();
                } else w += static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
            }
            if (tags.empty()) {
                refuse("hashtags vides");
                continue;
            }
            if (tags.size() > 5) tags.erase(tags.begin() + 5, tags.end());
            prop["hashtags"] = tags;
        } else if (p.cible == "style") {
            static const std::set<std::string> cles{"coupe", "mots", "accroche", "sousTitre", "fx"};
            if (!cles.contains(p.cle)) {
                refuse("réglage de montage inconnu");
                continue;
            }
            try {
                prop["montage"][p.cle] = std::stod(p.apres);
            } catch (const std::exception&) {
                refuse("valeur illisible");
                continue;
            }
        } else {
            refuse("cible inconnue");
            continue;
        }
        faits.push_back(p);
    }
    if (!coupees.empty()) {
        if (static_cast<int>(coupees.size()) >= n - 1) {  // presque tout couper, ce n'est plus la même vidéo
            for (std::size_t k = 0; k < t.points.size() && k < r.avis.size(); ++k)
                if (t.points[k].cible == "couper") r.avis[k] = {false, "presque tout serait coupé"};
            faits.erase(std::remove_if(faits.begin(), faits.end(), [](const AtelierPoint& p) { return p.cible == "couper"; }), faits.end());
            r.valide = false;
        } else {
            // Une coupe garde les temps des autres lignes : Omnis Diffusion monte chaque prise à part, la voix n'est pas refaite.
            nlohmann::json garde = nlohmann::json::array();
            for (int i = 0; i < n; ++i)
                if (!coupees.contains(i)) garde.push_back(lignes[static_cast<std::size_t>(i)]);
            lignes = garde;
        }
    }
    if (!faits.empty()) prop["version"] = prop.value("version", 1) + 1;
    return faits;
}

// Ma réponse s'écrit dans le dernier tour ; la main repasse à Claude, sauf si je valide le montage final.
// Si j'objecte au dernier tour, l'atelier revient à l'étape montage : Claude rejuge avec mes objections.
inline void AtelierConclure(nlohmann::json& aj, const AtelierTour& t, const AtelierReponse& r, int version, bool vu, long long now) {
    nlohmann::json avis = nlohmann::json::array();
    for (const auto& x : r.avis) avis.push_back({{"accord", x.accord}, {"pourquoi", x.pourquoi}});
    aj["tours"].back()["omnis"] = {{"avis", avis}, {"objections", r.objections}, {"valide", r.valide}, {"version", version}, {"vu", vu}, {"le", now}};
    aj["version"] = version;
    if (t.etape == "final" && r.valide) aj["etat"] = "valide";
    else {
        aj["etat"] = "claude";
        if (t.etape == "final") aj["etape"] = "montage";
    }
}

// Planche d'images clés du montage, écrite par Omnis Diffusion en PPM (P6) : simple à lire sans bibliothèque.
inline bool ReadPpm(const std::filesystem::path& p, std::vector<unsigned char>& rgb, int& w, int& h) {
    std::ifstream in(p, std::ios::binary);
    if (!in) return false;
    std::string magic;
    int maxv = 0;
    in >> magic;
    const auto skip = [&] {
        while (in && std::isspace(in.peek())) in.get();
        while (in && in.peek() == '#') {
            std::string line;
            std::getline(in, line);
            while (in && std::isspace(in.peek())) in.get();
        }
    };
    skip();
    in >> w;
    skip();
    in >> h;
    skip();
    in >> maxv;
    if (magic != "P6" || w <= 0 || h <= 0 || w > 4096 || h > 4096 || maxv != 255) return false;
    in.get();
    rgb.resize(static_cast<std::size_t>(w) * static_cast<std::size_t>(h) * 3);
    in.read(reinterpret_cast<char*>(rgb.data()), static_cast<std::streamsize>(rgb.size()));
    return static_cast<std::size_t>(in.gcount()) == rgb.size();
}

// ---------------------------------------------------------------------------------------------------------------------
// La veille (tools/veille/omnis_veille.py) : ce qu'elle a vu sur TikTok, résumé dans pont/veille/resume.json.

struct VeilleResume {
    int videos = 0, mesurees = 0;
    std::vector<std::string> lecons, sujetsChauds, accroches;
    [[nodiscard]] bool Empty() const { return videos == 0; }
};

inline VeilleResume ParseVeille(const std::string& text) {
    VeilleResume v;
    try {
        const auto j = nlohmann::json::parse(text);
        v.videos = j.value("videos", 0);
        v.mesurees = j.value("mesurees", 0);
        v.lecons = content_detail::Strings(j.value("lecons", nlohmann::json::array()));
        v.sujetsChauds = content_detail::Strings(j.value("sujets_chauds", nlohmann::json::array()));
        for (const auto& a : j.value("accroches", nlohmann::json::array()))
            if (a.is_object())
                if (std::string t = a.value("texte", std::string{}); t.size() >= 8 && CrossesLine(t, {}).empty()) v.accroches.push_back(t.substr(0, 160));
    } catch (const std::exception&) {
        return {};
    }
    // Ce que la veille rapporte vient d'inconnus : rien qui franchit une ligne rouge ne devient une leçon ou un sujet.
    std::erase_if(v.lecons, [](const std::string& s) { return !CrossesLine(s, {}).empty(); });
    std::erase_if(v.sujetsChauds, [](const std::string& s) { return !TopicProblem(s).empty(); });
    return v;
}

// Les recherches que la veille fera : les sujets de ma banque (un par thème) et mes sujets chauds.
inline std::string VeilleRequetes(const TikTokTraining& t, const std::vector<std::string>& chauds) {
    std::set<std::string> seen;
    std::string out = "# Écrit par OMNIS : ce que la veille cherche sur TikTok (une recherche par ligne).\n";
    const auto add = [&](std::string q) {
        q = content_detail::Lower(q);
        if (q.size() < 3 || q.size() > 60 || seen.contains(q)) return;
        seen.insert(q);
        out += q + "\n";
    };
    for (const auto& c : chauds) add(c);
    for (const auto& i : t.idees)
        if (seen.size() < 24) add(i.sujet);
    return out;
}

}  // namespace companion
