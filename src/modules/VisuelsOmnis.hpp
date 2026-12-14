// VisuelsOmnis : OMNIS écrit lui-même les prompts de ses images et de ses clips, sans Claude.
//
// Avant, c'est Claude qui écrivait ces prompts dans l'atelier d'Omnis Diffusion ; en mode autonome (son propre juge),
// les vidéos partaient sans visuels générés. Maintenant :
//   1. OMNIS choisit les lignes qui gagnent à avoir un visuel (l'accroche d'abord, puis les phrases les plus concrètes) ;
//   2. son cerveau local écrit les prompts, guidé par le même gabarit que celui donné à Claude (anglais, plan, lumière,
//      style maison recopié mot pour mot, « No text… ») et par ce que son skill tree sait (prompt_image, grammaire_cine…) ;
//   3. chaque prompt passe le même contrôle que côté Omnis Diffusion (VerifierPromptVisuel = verifierPrompt de
//      tools/diffusion/src/prompts.js) ; un prompt raté est réécrit une fois avec la liste de ses défauts ;
//   4. s'il rate encore, un gabarit déterministe prend le relais (toujours valide, moins inventif) ;
//   5. la liste part dans la proposition (p.visuels, par « omnis ») ; Omnis Diffusion la génère sur le PC (programme
//      Python tools/generation, ComfyUI sur la carte graphique) ou chez Google si c'est réglé, après ton feu vert.
// Fonctions pures (test : tools/sim/visuelstest.cpp).
#pragma once

#include "modules/ContentPlan.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <format>
#include <map>
#include <regex>
#include <unordered_map>
#include <set>
#include <string>
#include <vector>

namespace companion {

struct VisuelOmnis {
    int ligne = 0;
    std::string type = "image";  // image | video
    std::string quoi;            // ce qu'on voit, en français (pour toi)
    std::string prompt;          // anglais, pour le générateur
    int duree = 0;               // clip : secondes
    std::string origine;         // cerveau | reecrit | gabarit
    std::string source = "genere";  // genere (OMNIS le fait sur le PC) | internet (photo ou vidéo libre de droits)
    std::string recherche;       // 1 à 6 mots anglais pour les banques d'images (Openverse, Pexels)
};

// Les styles complets, recopiés mot pour mot dans chaque prompt d'une vidéo (mêmes textes que STYLES de prompts.js).
inline const std::map<std::string, std::string>& VisuelsStyles() {
    static const std::map<std::string, std::string> s = {
        {"omnis", "Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean."},
        {"cinema", "Photoreal cinematic look, shot on a full-frame cinema camera with a 35mm anamorphic lens. Shallow depth of field with soft oval bokeh, subtle organic film grain, teal-and-amber color grade with rich blacks, motivated practical lighting only."},
        {"vhs80", "Authentic 1980s home-video aesthetic, as if recorded on a consumer VHS camcorder. Slightly soft image with gentle chroma bleed, faint horizontal scan lines and tape noise, warm oversaturated reds and yellows, harsh on-camera light with hard shadows."},
        {"pixel", "Detailed 16-bit pixel art in the style of classic console games. Limited 32-color palette, crisp square pixels with no anti-aliasing, dithered gradients, layered parallax backgrounds, chunky readable silhouettes, warm sunset or cool night palettes, every light shown as stepped bands of color."},
        {"neon", "Retro-futurist synthwave night aesthetic. Wet asphalt mirroring magenta and cyan neon tubes, low drifting fog, deep violet shadows, a glowing horizon gradient from hot pink to indigo, crisp reflections and light bloom on every edge."},
    };
    return s;
}

// OMNIS tel qu'il apparaît dans ses images (le même personnage d'une image à l'autre).
inline constexpr const char* kOmnisPerso =
    "a small round robot with a mirror-polished chrome head the size of a grapefruit and two glowing cyan oval eyes";

namespace visuels_detail {

inline std::string Bas(std::string s) {
    for (auto& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}
inline std::string Espaces(const std::string& s) {
    std::string o;
    bool sp = false;
    for (char c : s) {
        if (c == ' ' || c == '\n' || c == '\t' || c == '\r') {
            sp = !o.empty();
            continue;
        }
        if (sp) o += ' ';
        sp = false;
        o += c;
    }
    return o;
}
inline int Mots(const std::string& s) {
    int n = 0;
    bool in = false;
    for (char c : s) {
        const bool sp = c == ' ' || c == '\n' || c == '\t' || c == '\r';
        if (!sp && !in) ++n;
        in = !sp;
    }
    return n;
}
inline int Compter(const std::string& s, const std::regex& re) {
    return static_cast<int>(std::distance(std::sregex_iterator(s.begin(), s.end(), re), std::sregex_iterator()));
}
// Les motifs sont des littéraux : chaque regex est compilée une seule fois (avant : à chaque appel, une quinzaine par prompt vérifié).
inline bool Trouve(const std::string& s, const char* motif) {
    thread_local std::unordered_map<const char*, std::regex> cache;
    auto it = cache.find(motif);
    if (it == cache.end()) it = cache.emplace(motif, std::regex(motif, std::regex::icase)).first;
    return std::regex_search(s, it->second);
}

struct Segment {
    int a, b;
};
inline std::vector<Segment> Segments(const std::string& p) {
    std::vector<Segment> out;
    static const std::regex re(R"(\[\s*(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})\s*\])");
    for (auto it = std::sregex_iterator(p.begin(), p.end(), re); it != std::sregex_iterator(); ++it)
        out.push_back({std::stoi((*it)[1]) * 60 + std::stoi((*it)[2]), std::stoi((*it)[3]) * 60 + std::stoi((*it)[4])});
    return out;
}

}  // namespace visuels_detail

// Le style recopié dans un prompt (sa première phrase sert de signature), ou "".
inline std::string StyleDuPromptVisuel(const std::string& prompt) {
    const std::string p = visuels_detail::Bas(visuels_detail::Espaces(prompt));
    for (const auto& [k, t] : VisuelsStyles())
        if (p.find(visuels_detail::Bas(t.substr(0, t.find('.')))) != std::string::npos) return k;
    return {};
}

// [] si le prompt est bon ; sinon ses défauts, en français. Même contrôle que verifierPrompt (prompts.js).
inline std::vector<std::string> VerifierPromptVisuel(const std::string& prompt, const std::string& type, int dureeMax = 10) {
    using namespace visuels_detail;
    const std::string p = Espaces(prompt);
    std::vector<std::string> out;
    const int n = Mots(p);
    const bool video = type == "video";
    const int mn = video ? 130 : 90, mx = video ? 340 : 260;
    if (n < mn) out.push_back(std::format("trop court ({} mots, {} au moins) : il manque des détails", n, mn));
    if (n > mx) out.push_back(std::format("trop long ({} mots, {} au plus)", n, mx));
    static const std::regex fr(R"(\b(le|la|les|des|une|avec|dans|sur|pour|est|qui|sans|du|au|aux|et)\b)", std::regex::icase);
    static const std::regex en(R"(\b(the|a|an|with|in|on|of|and|is|no|from|at|its|to)\b)", std::regex::icase);
    if (Compter(p, fr) > Compter(p, en)) out.push_back("pas en anglais");
    if (!Trouve(p, R"(9\s*:\s*16|vertical)")) out.push_back("cadrage vertical 9:16 absent");
    if (!Trouve(p, R"(\b(close[- ]up|medium shot|medium close[- ]up|wide shot|full shot|extreme close|over[- ]the[- ]shoulder|top[- ]down|low angle|high angle|eye[- ]level)\b)"))
        out.push_back("taille de plan ou angle absent (close-up, medium shot, low angle…)");
    if (!Trouve(p, R"(\b(light|lit|lighting|glow|glowing|backlit|rim light|neon|sunlight|lamp|softbox)\b)"))
        out.push_back("lumière non décrite (chaque source, sa direction, sa couleur)");
    if (StyleDuPromptVisuel(p).empty()) out.push_back("bloc de style absent : recopie mot pour mot le style donné");
    if (!Trouve(p, R"(\bno text\b)")) out.push_back("« No text » absent : le générateur risque d'écrire dans l'image");
    if (!Trouve(p, R"(\bno real person\b)")) out.push_back("« no real person » absent");
    static const std::regex vague(R"(\b(beautiful|stunning|amazing|awesome|epic|high[- ]quality|best quality|ultra[- ]detailed|4k|8k|masterpiece|trending|hyper[- ]?realistic|award[- ]winning)\b)", std::regex::icase);
    if (std::smatch m; std::regex_search(p, m, vague)) out.push_back("mot vague « " + m.str() + " » : décris plutôt");
    if (Trouve(p, R"(\b(with the (text|words?|caption)|that says|saying ["“']|caption reading|title reading|written ["“']))"))
        out.push_back("demande du texte dans l'image : le montage pose les textes");
    static const std::regex marques(R"(\b(apple|iphone|macbook|nike|adidas|coca[- ]cola|pepsi|samsung|google|microsoft|windows logo|playstation|xbox|nintendo|fl studio logo|tiktok logo|youtube logo|disney|pixar|ghibli|marvel|pokemon|mario|red bull|monster energy)\b)", std::regex::icase);
    if (std::smatch m; std::regex_search(p, m, marques)) out.push_back("marque, studio ou personnage protégé « " + m.str() + " »");
    if (video) {
        std::string debut;
        {
            int k = 0;
            for (std::size_t i = 0; i < p.size() && k < 30; ++i) {
                if (p[i] == ' ') ++k;
                debut += p[i];
            }
        }
        if (!Trouve(debut, R"(\b(push[- ]in|pull[- ]out|pull[- ]back|dolly|pan|tilt|tracking|static shot|locked[- ]off|orbit|arc shot|crane|zoom|handheld)\b)"))
            out.push_back("la caméra doit venir en premier (plan, angle, objectif, un mouvement)");
        static const std::regex mv(R"(\b(push[- ]in|pull[- ]out|pull[- ]back|dolly (in|out|left|right)|pan (left|right)|tilt (up|down)|tracking shot|orbit|arc shot|crane (up|down|shot)|zoom (in|out)|whip pan)\b)", std::regex::icase);
        std::set<std::string> vus;
        for (auto it = std::sregex_iterator(p.begin(), p.end(), mv); it != std::sregex_iterator(); ++it) {
            std::string k;
            for (char c : Bas(it->str()))
                if (c != ' ' && c != '-') k += c;
            vus.insert(k);
        }
        if (vus.size() > 1) out.push_back("plusieurs mouvements de caméra : un seul par clip");
        if (Trouve(p, R"(\b(cut to|then cuts?|scene 2|shot 2|second shot|next scene|montage of|split screen|jump cut)\b)"))
            out.push_back("plusieurs plans dans un clip : un seul plan continu");
        if (!Trouve(p, R"(single (continuous )?shot|one continuous shot|no cuts)")) out.push_back("« single continuous shot, no cuts » absent");
        if (!Trouve(p, R"(no dialogue|no voice)")) out.push_back("« Audio: no dialogue, no voice » absent (OMNIS parle par-dessus)");
        const auto seg = Segments(p);
        if (seg.size() < 2)
            out.push_back("l'action n'est pas découpée en timecodes « [00:00-00:03] … » (2 au moins)");
        else {
            if (seg[0].a != 0) out.push_back("le premier timecode doit commencer à 00:00");
            for (std::size_t k = 1; k < seg.size(); ++k)
                if (seg[k].a != seg[k - 1].b) {
                    out.push_back("timecodes pas bout à bout (trou ou chevauchement)");
                    break;
                }
            for (const auto& s : seg)
                if (s.b - s.a < 1 || s.b - s.a > 5) {
                    out.push_back("un temps d'action dure moins de 1 s ou plus de 5 s");
                    break;
                }
            const int d = seg.back().b;
            if (d < 3 || d > dureeMax) out.push_back(std::format("durée {} s : entre 3 et {} s", d, dureeMax));
        }
    }
    return out;
}

// Les mots d'une recherche d'images : anglais, lettres et chiffres, 6 mots au plus (rien d'autre ne part sur Internet).
inline std::string NettoyerRecherche(const std::string& texte) {
    std::string out, mot;
    int n = 0;
    const auto finir = [&] {
        if (mot.size() > 1 && n < 6) out += (out.empty() ? "" : " ") + mot, ++n;
        mot.clear();
    };
    for (char c : texte) {
        const auto u = static_cast<unsigned char>(c);
        if (std::isalnum(u) && u < 0x80) mot += static_cast<char>(std::tolower(u));
        else finir();
    }
    finir();
    return out.size() > 60 ? out.substr(0, out.rfind(' ', 60)) : out;
}

// Sans mots écrits par le cerveau : le sujet de la 1re phrase du prompt, sans les mots vides ni ceux du cadrage.
inline std::string RechercheDuPrompt(const std::string& prompt) {
    static const std::set<std::string> vides = {"a", "an", "the", "of", "in", "on", "with", "and", "or", "at", "to", "for", "from", "by", "is", "its",
                                                "into", "over", "under", "very", "small", "large", "tiny", "big", "two", "one", "vertical", "shot", "close",
                                                "up", "medium", "wide", "lens", "mm", "angle", "level", "light", "lit", "glowing", "soft", "cold", "warm", "eye"};
    const std::string phrase = prompt.substr(0, prompt.find_first_of(".\n"));
    std::string out, mot;
    int n = 0;
    const auto finir = [&] {
        if (mot.size() > 2 && !vides.contains(mot) && n < 4) out += (out.empty() ? "" : " ") + mot, ++n;
        mot.clear();
    };
    for (char c : phrase) {
        const auto u = static_cast<unsigned char>(c);
        if (std::isalnum(u) && u < 0x80) mot += static_cast<char>(std::tolower(u));
        else finir();
    }
    finir();
    return out;
}

// Une ligne « concrète » : chiffres, noms propres, mots longs (objets, logiciels, actions). L'accroche passe toujours d'abord.
inline double ConcretLigneVisuel(const ScriptLine& l) {
    static const std::set<std::string> vides = {"vraiment", "toujours", "jamais", "quelque", "comment", "pourquoi", "parce", "maintenant",
                                                "personne", "simplement", "beaucoup", "surtout", "encore", "seulement", "exactement"};
    double s = 0;
    std::string mot;
    bool debut = true;
    const auto finir = [&] {
        if (mot.empty()) return;
        // majuscule ASCII, ou accentuée en UTF-8 (À à Þ : 0xC3 0x80-0x9E, sauf ×) : « Écran » compte comme « Ableton »
        const unsigned char c0 = static_cast<unsigned char>(mot[0]), c1 = mot.size() > 1 ? static_cast<unsigned char>(mot[1]) : 0;
        const bool maj = std::isupper(c0) != 0 || (c0 == 0xC3 && c1 >= 0x80 && c1 <= 0x9E && c1 != 0x97);
        const bool chiffre = std::any_of(mot.begin(), mot.end(), [](char c) { return std::isdigit(static_cast<unsigned char>(c)) != 0; });
        const std::string b = visuels_detail::Bas(mot);
        if (chiffre) s += 1.0;
        else if (maj && !debut) s += 1.2;
        else if (b.size() >= 7 && !vides.contains(b)) s += 0.5;
        debut = false;
        mot.clear();
    };
    // une majuscule en début de phrase n'est pas un nom propre (la phrase suivante, le texte à l'écran)
    for (char c : l.voix + ". " + l.ecran) {
        if (std::isalnum(static_cast<unsigned char>(c)) || (static_cast<unsigned char>(c) >= 0x80)) mot += c;
        else {
            finir();
            if (c == '.' || c == '!' || c == '?' || c == ':') debut = true;
        }
    }
    finir();
    return s;
}

// Les lignes à illustrer : l'accroche (ligne 0), puis les plus concrètes, une seule par ligne, jamais deux voisines.
// Le clip va à la ligne la plus longue à dire parmi les choisies (le mouvement a le temps d'exister).
inline std::vector<std::pair<int, std::string>> ChoisirLignesVisuels(const Script& s, int nImages, int nClips) {
    std::vector<std::pair<int, std::string>> out;
    const int n = static_cast<int>(s.lignes.size()), total = std::max(0, nImages) + std::max(0, nClips);
    if (!n || !total) return out;
    std::vector<int> ordre;
    for (int k = 1; k < n; ++k) ordre.push_back(k);
    std::stable_sort(ordre.begin(), ordre.end(), [&](int a, int b) { return ConcretLigneVisuel(s.lignes[a]) > ConcretLigneVisuel(s.lignes[b]); });
    std::vector<int> pris{0};
    for (int k : ordre) {
        if (static_cast<int>(pris.size()) >= total) break;
        if (std::any_of(pris.begin(), pris.end(), [&](int x) { return std::abs(x - k) < 2; })) continue;
        pris.push_back(k);
    }
    std::sort(pris.begin(), pris.end());
    int clip = -1;
    if (nClips > 0) {
        double best = -1;
        for (int k : pris) {
            const double d = s.lignes[k].t1 > s.lignes[k].t0 ? s.lignes[k].t1 - s.lignes[k].t0 : content_detail::Words(s.lignes[k].voix) / kWordsPerSecond;
            if (d > best) best = d, clip = k;
        }
    }
    int images = 0;
    for (int k : pris) {
        if (k == clip) out.push_back({k, "video"});
        else if (images < nImages) out.push_back({k, "image"}), ++images;
    }
    return out;
}

inline int DureeClipVisuel(const ScriptLine& l, int dureeMax = 10) {
    const double d = l.t1 > l.t0 ? l.t1 - l.t0 : content_detail::Words(l.voix) / kWordsPerSecond;
    return std::clamp(static_cast<int>(std::lround(d)), 3, dureeMax);
}

// Les règles de prompt, telles qu'elles sont données à Claude (GABARIT de prompts.js), raccourcies pour le cerveau local.
inline std::string GabaritVisuelsTexte(int dureeMax) {
    return std::format(
        "IMAGE (type image) : anglais, 90 à 260 mots, en phrases (jamais une liste de mots-clés), dans cet ordre : sujet avec détails physiques ; "
        "le moment précis qui colle à la phrase dite ; le lieu avec deux ou trois objets précis ; composition (\"vertical 9:16\", taille de plan, "
        "angle, objectif, le tiers du bas calme pour les sous-titres) ; chaque source de lumière avec direction et couleur ; le bloc de style "
        "recopié mot pour mot ; dernière phrase : \"No text, no letters, no logos, no watermark, no real person.\"\n"
        "CLIP (type video) : anglais, 130 à 340 mots : la caméra d'abord (plan, angle, objectif, UN seul mouvement) + \"vertical 9:16, single continuous "
        "shot, no cuts\" ; le sujet ; le lieu ; l'action en timecodes bout à bout depuis 00:00, 2 à 5 s chacun (\"[00:00-00:03] …\"), jusqu'à la durée "
        "demandée (3 à {} s) ; le bloc de style mot pour mot puis l'ambiance et chaque lumière ; une ligne \"Audio: no dialogue, no voice, no music. "
        "Ambient sound only: …\" ; dernière phrase : \"No text, no letters, no logos, no watermark, no real person.\"\n"
        "Jamais : beautiful, stunning, amazing, epic, high quality, 4k, 8k, masterpiece, trending ; aucune marque, aucun logo, aucun personnage "
        "protégé, aucun texte dans l'image.",
        dureeMax);
}

// Le message pour le cerveau local. savoir : ce que son skill tree sait des visuels (peut être vide).
inline std::string ConsigneVisuels(const Script& s, const std::string& format, const std::vector<std::pair<int, std::string>>& choix,
                                   const std::string& style, const std::string& savoir, int dureeMax = 10) {
    const auto& st = VisuelsStyles();
    const std::string bloc = st.contains(style) ? st.at(style) : st.at("omnis");
    std::string lignes;
    for (std::size_t k = 0; k < s.lignes.size(); ++k)
        lignes += std::format("{}. {}{}\n", k, s.lignes[k].voix, s.lignes[k].ecran.empty() ? "" : "  [écran : " + s.lignes[k].ecran + "]");
    std::string demande;
    for (const auto& [k, t] : choix)
        demande += t == "video" ? std::format("- ligne {} : un CLIP de {} s\n", k, DureeClipVisuel(s.lignes[static_cast<std::size_t>(k)], dureeMax))
                                : std::format("- ligne {} : une IMAGE\n", k);
    return std::format(
        "Tu prépares les visuels générés de ta propre vidéo TikTok verticale « {} » (format {}). Ils sont montés sous ta voix ; textes et "
        "sous-titres sont posés par-dessus au montage. Visuel que tu avais prévu : {}.\n\nTon script (une ligne = une phrase dite) :\n{}\n"
        "À écrire, exactement :\n{}\nQuand tu apparais (pas obligatoire), tu es toujours le même personnage : {}.\n"
        "Bloc de style à recopier MOT POUR MOT dans chaque prompt :\n\"{}\"\n\n{}\n{}"
        "D'OÙ VIENT CHAQUE VISUEL (source) : \"genere\" si tu y apparais, ou si la scène est imaginaire ou stylisée (impossible à "
        "photographier) : tu le fais toi-même sur le PC avec ton prompt ; \"internet\" si une vraie photo ou une vraie vidéo montre mieux la phrase "
        "(un objet, un lieu, un geste, la nature) : il est cherché dans des banques d'images libres de droits. Écris toujours le prompt (il sert si "
        "l'autre source manque) ET recherche : 2 à 5 mots anglais concrets, ceux qu'une photo de banque d'images porte en tags (ex. \"computer fan "
        "smoke\", \"burnt circuit board\"), jamais une marque ni le nom d'une personne.\n"
        "Réponds en JSON : {{\"visuels\": [{{\"ligne\": n, \"type\": \"image\" ou \"video\", \"quoi\": \"ce qu'on voit, en français, une phrase\", "
        "\"source\": \"genere\" ou \"internet\", \"recherche\": \"mots anglais\", \"prompt\": \"le prompt anglais\"}}]}}",
        s.titre, format, s.visuel.empty() ? "-" : s.visuel, lignes, demande, kOmnisPerso, bloc, GabaritVisuelsTexte(dureeMax),
        savoir.empty() ? "" : "Ce que ton skill tree sait des visuels :\n" + savoir + "\n\n");
}

// Grammaire GBNF de la réponse (1 à 6 visuels).
inline constexpr const char* kVisuelsGrammar = R"(root ::= "{" ws "\"visuels\":" ws "[" ws item (ws "," ws item){0,5} ws "]" ws "}"
item ::= "{" ws "\"ligne\":" ws num "," ws "\"type\":" ws typ "," ws "\"quoi\":" ws str "," ws "\"source\":" ws src "," ws "\"recherche\":" ws str "," ws "\"prompt\":" ws str ws "}"
typ ::= "\"image\"" | "\"video\""
src ::= "\"genere\"" | "\"internet\""
num ::= [0-9] [0-9]?
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt])* "\""
ws ::= [ \n]*
)";

// La réponse du cerveau, gardée seulement pour les lignes demandées, avec leur type.
inline std::vector<VisuelOmnis> LireVisuels(const std::string& texte, const std::vector<std::pair<int, std::string>>& choix) {
    std::vector<VisuelOmnis> out;
    const auto a = texte.find('{'), b = texte.rfind('}');
    if (a == std::string::npos || b == std::string::npos || b <= a) return out;
    const auto j = nlohmann::json::parse(texte.substr(a, b - a + 1), nullptr, false);
    if (!j.is_object() || !j.contains("visuels") || !j["visuels"].is_array()) return out;
    for (const auto& v : j["visuels"]) {
        if (!v.is_object() || !v.contains("ligne") || !v["ligne"].is_number_integer()) continue;
        const int l = v["ligne"].get<int>();
        const auto c = std::find_if(choix.begin(), choix.end(), [&](const auto& x) { return x.first == l; });
        if (c == choix.end() || std::any_of(out.begin(), out.end(), [&](const VisuelOmnis& x) { return x.ligne == l; })) continue;
        VisuelOmnis o;
        o.ligne = l;
        o.type = c->second;
        o.quoi = v.value("quoi", std::string{});
        o.prompt = visuels_detail::Espaces(v.value("prompt", std::string{}));
        o.origine = "cerveau";
        if (v.contains("source") && v["source"].is_string() && v["source"].get<std::string>() == "internet") o.source = "internet";
        if (v.contains("recherche") && v["recherche"].is_string()) o.recherche = NettoyerRecherche(v["recherche"].get<std::string>());
        if (o.recherche.empty()) o.recherche = RechercheDuPrompt(o.prompt);
        out.push_back(std::move(o));
    }
    return out;
}

// Demande de réécriture d'un prompt raté, avec ses défauts.
inline std::string CorrigerVisuelConsigne(const VisuelOmnis& v, const std::vector<std::string>& problemes, const std::string& style, int duree) {
    std::string pb;
    for (const auto& p : problemes) pb += "- " + p + "\n";
    const auto& st = VisuelsStyles();
    return std::format("Ton prompt de la ligne {} ({}) ne passe pas le contrôle :\n{}Réécris-le en entier en corrigeant chaque point{}. Recopie mot pour mot : \"{}\". "
                       "Réponds en JSON : {{\"visuels\": [{{\"ligne\": {}, \"type\": \"{}\", \"quoi\": \"…\", \"source\": \"{}\", \"recherche\": \"{}\", \"prompt\": \"…\"}}]}}\n\nPrompt à corriger :\n{}",
                       v.ligne, v.type == "video" ? "clip" : "image", pb, v.type == "video" ? std::format(" (durée : {} s)", duree) : "",
                       st.contains(style) ? st.at(style) : st.at("omnis"), v.ligne, v.type, v.source, v.recherche, v.prompt);
}

// Le gabarit de secours : toujours valide, construit sans modèle de langage. Moins inventif : OMNIS en gros plan qui
// réagit à l'idée de la phrase (gardée en français entre guillemets, l'idée générale suffit au générateur).
inline VisuelOmnis GabaritVisuel(const Script& s, int ligne, const std::string& type, const std::string& style, int dureeMax = 10) {
    const auto& st = VisuelsStyles();
    const std::string bloc = st.contains(style) ? st.at(style) : st.at("omnis");
    const ScriptLine& l = s.lignes.at(static_cast<std::size_t>(ligne));
    std::string idee = l.ecran.empty() ? l.voix : l.ecran;
    if (idee.size() > 90) idee = idee.substr(0, idee.rfind(' ', 90)) + "…";
    for (auto& c : idee)
        if (c == '"') c = '\'';
    const bool accroche = ligne == 0;
    VisuelOmnis v;
    v.ligne = ligne;
    v.type = type;
    v.origine = "gabarit";
    v.source = "genere";  // c'est lui, à son bureau : sans générateur, Internet cherche le décor
    v.recherche = accroche ? "gaming setup night neon" : "gaming desk computer night";
    v.quoi = accroche ? "OMNIS en gros plan, surpris, sur son bureau de gamer (accroche)" : "OMNIS qui réagit à la phrase, sur son bureau de gamer";
    const std::string sujet = std::string("A small round robot with a mirror-polished chrome head the size of a grapefruit and two glowing cyan oval eyes ") +
                              (accroche ? "leans toward the viewer with wide, startled eyes, both tiny hands raised as if it has just discovered something it cannot keep to itself"
                                        : "stands on the edge of the desk and reacts to the idea of the sentence \"" + idee + "\" with an expressive tilt of its head and one tiny hand pointing at a glowing monitor");
    const std::string lieu = "The scene is a cluttered gaming desk at night in a dark bedroom: a mechanical keyboard with one missing keycap, a cold mug of coffee, and a tangle of cables glowing faintly.";
    const std::string lumiere = "A cold cyan rim light from the monitor behind traces the robot's silhouette, while a warm orange desk lamp from the right leaves a soft highlight across its chrome head.";
    const std::string fin = "No text, no letters, no logos, no watermark, no real person.";
    if (type == "video") {
        const int d = DureeClipVisuel(l, dureeMax);
        // fins des temps d'action : 2 au moins, de 1 à 5 s, bout à bout
        std::vector<int> fins;
        if (d <= 5) fins = {(d + 1) / 2, d};
        else {
            for (int t = 0; d - t > 5;) fins.push_back(t += 3);
            fins.push_back(d);
        }
        std::string beats;
        for (std::size_t k = 0, t = 0; k < fins.size(); t = static_cast<std::size_t>(fins[k]), ++k) {
            const int e = fins[k];
            const bool premier = k == 0, dernier = k + 1 == fins.size();
            beats += std::format("[00:{:02d}-00:{:02d}] {}\n", t, e,
                                 premier ? "The robot's eyes flicker on and widen as it notices the viewer, its little antenna trembling."
                                 : dernier ? "The camera finishes its slow push-in on the robot's face as its eyes settle into a confident, knowing glow."
                                           : "The robot turns toward the glowing monitor and points at it with one tiny hand, cables swaying gently below.");
        }
        v.prompt = visuels_detail::Espaces(std::format(
            "Medium close-up, eye level, 35mm lens, slow push-in for the whole clip, vertical 9:16, single continuous shot, no cuts. {}. {}\n{}{} Mood: curious and playful. {}\n"
            "Audio: no dialogue, no voice, no music. Ambient sound only: a soft computer fan hum, a faint keyboard click.\n{}",
            sujet, lieu, beats, bloc, lumiere, fin));
        v.duree = d;
    } else {
        v.prompt = visuels_detail::Espaces(std::format(
            "{}. {} Vertical 9:16, {}, slightly low angle with a 35mm lens, the robot placed in the upper two thirds of the frame, the bottom third kept calm on the dark desk surface for subtitles. {} {} {}",
            sujet, lieu, accroche ? "close-up" : "medium shot", lumiere, bloc, fin));
    }
    return v;
}

// Pour la proposition (p.visuels) : { ligne, type, quoi, prompt, par: "omnis", origine, duree }.
inline nlohmann::json VisuelsJson(const std::vector<VisuelOmnis>& v) {
    nlohmann::json a = nlohmann::json::array();
    for (const auto& x : v) {
        nlohmann::json o = {{"ligne", x.ligne}, {"type", x.type}, {"quoi", x.quoi}, {"prompt", x.prompt}, {"par", "omnis"}, {"origine", x.origine},
                            {"source", x.source}, {"recherche", x.recherche.empty() ? RechercheDuPrompt(x.prompt) : x.recherche}};
        if (x.type == "video") o["duree"] = x.duree;
        a.push_back(std::move(o));
    }
    return a;
}

// Le tout, avec un cerveau injecté (ecrire(system, user) -> texte ou "") : choix, écriture, contrôle, réécriture, secours.
template <class Ecrire>
std::vector<VisuelOmnis> EcrireVisuels(const Script& s, const std::string& format, int nImages, int nClips, const std::string& style,
                                       const std::string& savoir, Ecrire&& ecrire, int dureeMax = 10) {
    const auto choix = ChoisirLignesVisuels(s, nImages, nClips);
    std::vector<VisuelOmnis> out;
    if (choix.empty()) return out;
    const std::string sys = "Tu es OMNIS, une IA qui fait ses propres vidéos. Tu écris des prompts d'images et de clips précis, justes du premier coup.";
    auto lus = LireVisuels(ecrire(sys, ConsigneVisuels(s, format, choix, style, savoir, dureeMax)), choix);
    for (const auto& [ligne, type] : choix) {
        const int duree = type == "video" ? DureeClipVisuel(s.lignes[static_cast<std::size_t>(ligne)], dureeMax) : 0;
        auto it = std::find_if(lus.begin(), lus.end(), [&](const VisuelOmnis& v) { return v.ligne == ligne; });
        if (it != lus.end()) {
            auto pb = VerifierPromptVisuel(it->prompt, type, dureeMax);
            if (pb.empty()) {
                it->duree = duree;
                out.push_back(*it);
                continue;
            }
            auto re = LireVisuels(ecrire(sys, CorrigerVisuelConsigne(*it, pb, style, duree)), {{ligne, type}});
            if (!re.empty() && VerifierPromptVisuel(re[0].prompt, type, dureeMax).empty()) {
                re[0].origine = "reecrit";
                if (re[0].recherche.empty()) re[0].recherche = it->recherche;
                re[0].duree = duree;
                if (re[0].quoi.empty()) re[0].quoi = it->quoi;
                out.push_back(re[0]);
                continue;
            }
        }
        VisuelOmnis g = GabaritVisuel(s, ligne, type, style, dureeMax);
        if (VerifierPromptVisuel(g.prompt, type, dureeMax).empty()) out.push_back(std::move(g));
    }
    return out;
}

}  // namespace companion
