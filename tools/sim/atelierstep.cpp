// Joue le rôle d'OMNIS dans l'atelier, sans modèle : lit atelier/<id>.json et propositions/<id>.json dans le pont,
// répond avec une réponse écrite à l'avance, applique comme OMNIS (Atelier.hpp) et réécrit les deux fichiers.
// Sert à tester le protocole de bout en bout avec Omnis Diffusion (même format de fichiers des deux côtés).
// Usage : atelierstep <pont> <id> <mode>   mode : tout (accepte tout, valide), conteste (refuse le 1er point,
//         objection), rien (aucune réponse : ne fait rien), juge (mode autonome : le juge d'OMNIS décide du montage ;
//         sa mémoire est lue dans <pont>/juge.json si elle existe)
#include "modules/JugeAtelier.hpp"

#include <cstdio>
#include <ctime>
#include <fstream>
#include <sstream>

using namespace companion;
namespace fs = std::filesystem;

static std::string Read(const fs::path& p) {
    std::ifstream in(p, std::ios::binary);
    std::stringstream ss;
    ss << in.rdbuf();
    return ss.str();
}
static void Write(const fs::path& p, const std::string& s) {
    std::ofstream(p.string() + ".tmp", std::ios::binary) << s;
    fs::rename(p.string() + ".tmp", p);
}

int main(int argc, char** argv) {
    if (argc < 4) return 2;
    const fs::path pont = argv[1], fa = pont / "atelier" / (std::string(argv[2]) + ".json"), fp = pont / "propositions" / (std::string(argv[2]) + ".json");
    const std::string mode = argv[3];
    nlohmann::json aj = nlohmann::json::parse(Read(fa)), prop = nlohmann::json::parse(Read(fp));
    const Atelier a = ParseAtelier(aj.dump());
    if (a.etat != "omnis" || !a.Dernier()) {
        std::printf("rien à faire (etat %s)\n", a.etat.c_str());
        return 0;
    }
    if (mode == "rien") return 0;
    if (mode == "juge") {
        if (!AtelierPourJuge(aj)) {
            std::printf("pas un montage pour le juge\n");
            return 3;
        }
        nlohmann::json m = fs::exists(pont / "juge.json") ? nlohmann::json::parse(Read(pont / "juge.json")) : nlohmann::json::object();
        JugeAvis av;
        if (AtelierJugeAutonome(aj, prop, m, static_cast<long long>(std::time(nullptr)), &av)) Write(fp, prop.dump(1));
        Write(fa, aj.dump(1));
        std::printf("OMNIS (juge) : montage %.1f/10, %s, version %d\n", av.note, aj.value("etat", std::string{}).c_str(), prop.value("version", 1));
        return 0;
    }
    const AtelierTour& t = *a.Dernier();
    nlohmann::json rep = {{"avis", nlohmann::json::array()}, {"objections", ""}, {"valide", true}};
    for (std::size_t k = 0; k < t.points.size(); ++k)
        rep["avis"].push_back({{"accord", !(mode == "conteste" && k == 0)}, {"pourquoi", mode == "conteste" && k == 0 ? "ça trahit ma chute" : "juste"}});
    if (mode == "conteste") rep["objections"] = "la chute doit rester la mienne", rep["valide"] = false;
    AtelierReponse r = ParseAtelierReponse(rep.dump(), t.points.size());
    bool mots = false;
    const auto faits = AppliquerAtelier(prop, t, r, false, mots);
    if (mots) {  // pas de voix ici : temps estimés comme OMNIS sans voix neuronale
        double tt = 0;
        for (auto& l : prop["lignes"]) {
            const double d = std::max(0.6, static_cast<double>(std::count(l.value("voix", std::string{}).begin(), l.value("voix", std::string{}).end(), ' ') + 1) / 2.7);
            l["t0"] = tt, l["t1"] = tt + d, tt += d + 0.25;
        }
    }
    if (!faits.empty()) Write(fp, prop.dump(1));
    AtelierConclure(aj, t, r, prop.value("version", 1), false, static_cast<long long>(std::time(nullptr)));
    Write(fa, aj.dump(1));
    std::printf("OMNIS (%s, %s) : %zu point(s) appliqué(s), version %d, etat %s\n", mode.c_str(), t.etape.c_str(), faits.size(), prop.value("version", 1),
                aj.value("etat", std::string{}).c_str());
    return 0;
}
