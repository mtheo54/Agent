// Un tour d'OMNIS pour la simulation « faux TikTok » (tools/sim/tiktoksim.mjs), avec le VRAI code de ContentPlan.hpp :
// retours -> fiches de leçon (filtrées), poids des formats, demandes relayées (filtrées), choix du sujet, proposition.
// Ce qui n'est pas simulable ici (modèle local, voix) est remplacé par le plan de l'idée et une durée estimée.
// Usage : omnissim tiktok.json dossier_pont fichier_etat heure_unix graine  -> écrit la proposition, résumé JSON sur stdout.
#include "modules/ContentPlan.hpp"

#include <cstdio>
#include <iostream>
#include <sstream>

using namespace companion;
namespace fs = std::filesystem;
using json = nlohmann::json;

static std::string ReadAll(const fs::path& p) {
    std::ifstream in(p, std::ios::binary);
    return std::string((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
}
static void Write(const fs::path& p, const std::string& s) {
    const fs::path tmp = p.string() + ".tmp";
    std::ofstream(tmp, std::ios::binary) << s;
    fs::rename(tmp, p);
}
static std::vector<std::string> Words(const std::string& s) {
    std::istringstream in(s);
    std::vector<std::string> w;
    for (std::string x; in >> x;) w.push_back(x);
    return w;
}
static std::string Head(const std::string& s, size_t n) {
    auto w = Words(s);
    std::string o;
    for (size_t i = 0; i < w.size() && i < n; ++i) o += (i ? " " : "") + w[i];
    return o;
}

int main(int argc, char** argv) {
    if (argc < 6) return 2;
    const TikTokTraining t = LoadTraining(argv[1]);
    const fs::path bridge = argv[2], stateFile = argv[3];
    const long long now = std::atoll(argv[4]);
    const auto seed = static_cast<std::uint32_t>(std::atoll(argv[5]));
    json st = fs::exists(stateFile) ? json::parse(ReadAll(stateFile)) : json::object();
    std::set<std::string> used = st.value("used", std::set<std::string>{}), learned = st.value("learned", std::set<std::string>{});
    std::vector<std::string> queue = st.value("queue", std::vector<std::string>{});
    json out = {{"lecons", json::array()}, {"demandesRefusees", json::array()}, {"demandesAcceptees", json::array()}};

    // 1) retours -> leçons (le vrai FeedbackFiche, avec ses filtres)
    const auto fb = ReadFeedbackDir(bridge / "retours");
    for (const auto& f : fb) {
        const std::string key = f.id + ":" + f.verdict + ":" + (f.publie ? "1" : "0") + ":" + std::to_string(static_cast<long long>(std::max(0.0, f.vues) / 100)) + ":" + std::to_string(f.conseils.size());
        if (f.verdict == "en-attente" || learned.contains(key)) continue;
        learned.insert(key);
        out["lecons"].push_back(FeedbackFiche(f));
    }
    // 2) demandes relayées par Omnis Diffusion (3 au plus par séance, filtrées comme dans ContentStudio)
    if (const std::string d = ReadAll(bridge / "demandes.txt"); !d.empty()) {
        Write(bridge / "demandes.txt", "");
        std::istringstream in(d);
        int n = 0;
        for (std::string line; std::getline(in, line) && n < 3;) {
            if (line.size() < 3) continue;
            if (const std::string why = TopicProblem(line); !why.empty()) out["demandesRefusees"].push_back(line + " (" + why + ")");
            else queue.push_back(line), out["demandesAcceptees"].push_back(line), ++n;
        }
    }
    // 3) sujet : la file d'abord, sinon la banque pondérée par ce qui marche
    const auto weights = FormatWeights(t, fb);
    std::mt19937 rng(seed);
    std::string format, sujet, source, ideeId;
    Script s;
    if (!queue.empty()) {
        sujet = queue.front();
        queue.erase(queue.begin());
        source = "demande";
        format = FormatForTopic(t, sujet, weights, seed);
        s.titre = "Vous me l'avez demandé : " + sujet;
        s.accroche = "Vous êtes " + std::to_string(2 + rng() % 9) + " à me demander " + sujet + ". Voilà.";
        s.lignes = {{s.accroche, "vous l'avez demandé"}, {"Le point que tout le monde rate sur " + sujet + ".", Head(sujet, 4)},
                    {"Ce qu'il faut faire à la place, étape par étape.", "à la place"}, {"Et le détail qui change tout.", "le détail"},
                    {"Dis-moi en commentaire ce que je fais ensuite.", "la suite ?"}};
    } else if (const IdeaCard* idea = PickIdea(t, weights, used, seed)) {
        used.insert(idea->id);
        format = idea->format, sujet = idea->sujet, ideeId = idea->id, source = "banque";
        s.titre = idea->titre, s.accroche = idea->accroche;
        s.lignes.push_back({idea->accroche, Head(idea->titre, 5)});
        for (const auto& p : idea->plan) s.lignes.push_back({p, Head(p, 4)});
    } else {
        source = "vide";
    }
    if (!format.empty()) {
        // Remplace le modèle local : il écrit pour la durée visée (apprise par Omnis Diffusion). Ici on développe le plan
        // avec des phrases de démonstration (même effet sur la durée, rien de plus), ou on coupe la fin.
        const double target = TargetSeconds(*t.Format(format), fb);
        static const char* kMore[] = {"Regarde bien, c'est là que tout se joue.", "Je te le refais doucement, étape par étape.", "Le piège, c'est de le faire trop tôt.",
                                      "Teste-le tout de suite, tu vas voir la différence.", "La plupart des gens s'arrêtent là, pas toi.", "Et ça marche à chaque fois, même sous pression."};
        for (size_t i = 1, k = 0; EstimateSeconds(s) < target * 0.85 && s.lignes.size() < 12 && k < 12; ++k, i = std::min(s.lignes.size(), i + 2))
            s.lignes.insert(s.lignes.begin() + static_cast<long>(i), {kMore[(seed + k) % 6], ""});
        while (EstimateSeconds(s) > target * 1.3 && s.lignes.size() > 3) s.lignes.erase(s.lignes.end() - 2);
        out["cible"] = target;
        s.legende = s.titre;
        s.hashtags = {"#omnis", "#" + format};
        ProposalInfo info;
        info.id = ProposalId(now, format, seed % 10000);
        info.format = format, info.sujet = sujet, info.ideeId = ideeId, info.cree = now;
        info.duree = EstimateSeconds(s);
        double t0 = 0;
        for (auto& l : s.lignes) l.t0 = t0, l.t1 = t0 + content_detail::Words(l.voix) / kWordsPerSecond, t0 = l.t1 + 0.25;
        fs::create_directories(bridge / "propositions");
        Write(bridge / "propositions" / (info.id + ".json"), ProposalJson(info, s).dump(1));
        out["id"] = info.id;
        out["duree"] = info.duree;
        // un sujet venu de l'extérieur passe le filtre strict ; une idée de sa banque, ses lignes rouges
        out["probleme"] = source == "demande" ? TopicProblem(sujet + " " + s.titre) : CrossesLine(s.titre + " " + s.accroche, {});
    }
    out["format"] = format, out["sujet"] = sujet, out["source"] = source, out["poids"] = weights;
    st["used"] = used, st["learned"] = learned, st["queue"] = queue;
    Write(stateFile, st.dump());
    std::cout << out.dump() << "\n";
}
