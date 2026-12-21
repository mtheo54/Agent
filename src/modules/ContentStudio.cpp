#include "modules/ContentStudio.hpp"

#include "audio/NeuralVoice.hpp"
#include "core/ArbreVivant.hpp"
#include "core/Juge.hpp"
#include "modules/JugeAtelier.hpp"
#include "modules/VisuelsOmnis.hpp"
#include "modules/CerveauPont.hpp"
#include "modules/Exemples.hpp"
#include "core/LocalBrain.hpp"
#include "core/Log.hpp"
#include "core/MemoryDB.hpp"
#include "modules/Atelier.hpp"
#include "modules/Bilan.hpp"
#include "modules/ContentPlan.hpp"
#include "modules/Lab.hpp"
#include "modules/StudioReprise.hpp"
#include "modules/VideoStudy.hpp"
#include "network/WebSurf.hpp"

#include <nlohmann/json.hpp>

#include <chrono>
#include <format>
#include <fstream>
#include <random>
#include <sstream>

#if defined(_WIN32)
#include <windows.h>
#include <shlobj.h>
#endif

namespace companion {
namespace {
namespace fs = std::filesystem;

void ApprendreDansArbre(const ContentSessionContext& ctx, const fs::path& bridge, const std::string& defaut, const std::string& texte,
                        const std::string& source, long long now);
void JugeVeille(const ContentSessionContext& ctx, const fs::path& bridge, const nlohmann::json& resume, long long now);

long long Now() {
    return std::chrono::duration_cast<std::chrono::seconds>(std::chrono::system_clock::now().time_since_epoch()).count();
}

std::set<std::string> SplitSet(const std::string& s) {
    std::set<std::string> out;
    std::stringstream ss(s);
    for (std::string x; std::getline(ss, x, '\n');)
        if (!x.empty()) out.insert(x);
    return out;
}
std::string JoinSet(const std::set<std::string>& v) {
    std::string s;
    for (const auto& x : v) s += x + "\n";
    return s;
}

std::string ReadAll(const fs::path& p) {
    std::ifstream f(p, std::ios::binary);
    return f ? std::string((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>()) : std::string{};
}

// Écriture atomique : Omnis Diffusion surveille le dossier, il ne doit jamais lire un fichier à moitié écrit.
bool WriteAtomic(const fs::path& p, const std::string& text) {
    const fs::path tmp = p.string() + ".tmp";
    {
        std::ofstream f(tmp, std::ios::binary | std::ios::trunc);
        if (!f || !(f << text)) return false;
    }
    std::error_code ec;
    fs::rename(tmp, p, ec);
    return !ec;
}

// Les accroches étudiées chez d'autres créateurs (formes à trous), 120 au plus, les plus récentes d'abord.
struct HookStore {
    nlohmann::json j = nlohmann::json::object();
    fs::path file;
    explicit HookStore(fs::path f) : file(std::move(f)) {
        try {
            if (const std::string s = ReadAll(file); !s.empty()) j = nlohmann::json::parse(s);
        } catch (...) {
            j = nlohmann::json::object();
        }
        if (!j.contains("formes") || !j["formes"].is_array()) j["formes"] = nlohmann::json::array();
        if (!j.contains("vues") || !j["vues"].is_array()) j["vues"] = nlohmann::json::array();
    }
    bool Seen(const std::string& url) const {
        const auto& v = j.at("vues");
        return std::find(v.begin(), v.end(), url) != v.end();
    }
    void Add(const std::string& url, const HookLesson& h) {
        j["vues"].push_back(url);
        if (j["vues"].size() > 400) j["vues"].erase(j["vues"].begin());
        if (h.useful) {
            j["formes"].insert(j["formes"].begin(), {{"accroche", h.accroche}, {"structure", h.structure}, {"pourquoi", h.pourquoi}});
            if (j["formes"].size() > 120) j["formes"].erase(j["formes"].end() - 1);
        }
        WriteAtomic(file, j.dump(1));
    }
    std::vector<std::string> Sample(std::size_t n, std::uint32_t seed) const {
        std::vector<std::string> all;
        for (const auto& f : j["formes"]) all.push_back(f.value("accroche", std::string{}) + " (" + f.value("pourquoi", std::string{}) + ")");
        std::mt19937 rng(seed);
        std::ranges::shuffle(all, rng);
        if (all.size() > n) all.resize(n);
        return all;
    }
};

// Les URL des pages lues (« ### titre (url) »), pour que Claude puisse vérifier les faits à la relecture.
std::vector<std::string> SourcesOf(const std::string& research) {
    std::vector<std::string> out;
    for (std::size_t p = research.find("### "); p != std::string::npos; p = research.find("### ", p + 4)) {
        const auto e = research.find('\n', p);
        const std::string line = research.substr(p, e - p);
        const auto a = line.rfind(" (http"), b = line.rfind(')');
        if (a != std::string::npos && b != std::string::npos && b > a) out.push_back(line.substr(a + 2, b - a - 2));
    }
    return out;
}

SpeakingStyle StyleFor(const std::string& format, std::size_t line) {
    if (format == "troll") return line == 0 ? SpeakingStyle::Annoyed : SpeakingStyle::Normal;  // mauvaise foi, puis ton plat
    if (format == "histoire") return line == 0 ? SpeakingStyle::Surprised : SpeakingStyle::Amused;
    return line == 0 ? SpeakingStyle::Bright : SpeakingStyle::Normal;
}

// Voix-off : une prise par ligne, 0,25 s entre deux lignes ; t0/t1 de chaque ligne pour caler le texte à l'écran.
// Faux si la voix neuronale n'est pas disponible (la proposition part sans voix : Omnis Diffusion fera du texte seul).
bool RecordVoiceOver(const ContentSessionContext& ctx, const fs::path& voiceDir, const std::string& format, Script& s,
                     const fs::path& wav, double& seconds, std::stop_token stop) {
    if (!ctx.cfg.neuralVoice) return false;
    const fs::path root = ctx.assetsDir.parent_path();
    NeuralVoiceConfig vc;
    vc.library = root / L"qwen.dll";
    vc.talker = ctx.assetsDir / L"models" / L"qwen-talker-0.6b-base-Q8_0.gguf";
    vc.codec = ctx.assetsDir / L"models" / L"qwen-tokenizer-12hz-Q8_0.gguf";
    vc.voiceDir = voiceDir;
    vc.device = ctx.useGpu ? ctx.cfg.neuralVoiceDevice : std::string("CPU");
    vc.temperature = 0.7f;  // un peu plus régulière qu'en conversation : c'est une prise, pas une réplique
    NeuralVoice voice;
    if (!voice.Load(vc)) return false;
    std::vector<float> pcm;
    const std::size_t gap = NeuralVoice::kSampleRate / 4;
    for (std::size_t i = 0; i < s.lignes.size(); ++i) {
        if (stop.stop_requested()) return false;
        auto& l = s.lignes[i];
        l.t0 = static_cast<double>(pcm.size()) / NeuralVoice::kSampleRate;
        const std::size_t before = pcm.size();
        const bool ok = voice.Speak(l.voix, StyleFor(format, i), [&](std::span<const float> c) {
            pcm.insert(pcm.end(), c.begin(), c.end());
            return !stop.stop_requested();
        });
        if (!ok || pcm.size() == before) return false;
        // Silence de début et de fin de prise rogné (seuil -50 dBFS) : le rythme ne doit pas traîner.
        std::size_t a = before, b = pcm.size();
        while (a < b && std::abs(pcm[a]) < 0.003f) ++a;
        while (b > a && std::abs(pcm[b - 1]) < 0.003f) --b;
        std::vector<float> take(pcm.begin() + static_cast<std::ptrdiff_t>(std::max(before, a > 1200 ? a - 1200 : before)),
                                pcm.begin() + static_cast<std::ptrdiff_t>(std::min(pcm.size(), b + 1200)));
        pcm.resize(before);
        pcm.insert(pcm.end(), take.begin(), take.end());
        l.t1 = static_cast<double>(pcm.size()) / NeuralVoice::kSampleRate;
        if (i + 1 < s.lignes.size()) pcm.insert(pcm.end(), gap, 0.f);
    }
    float peak = 1e-6f;
    for (float x : pcm) peak = std::max(peak, std::abs(x));
    for (auto& x : pcm) x *= 0.89f / peak;  // -1 dBFS en crête : Omnis Diffusion règle le volume au montage
    seconds = static_cast<double>(pcm.size()) / NeuralVoice::kSampleRate;
    return WriteWavMono(wav, pcm, NeuralVoice::kSampleRate);
}

void EstimateTimings(Script& s, double& seconds) {
    double t = 0;
    for (auto& l : s.lignes) {
        l.t0 = t;
        t += content_detail::Words(l.voix) / kWordsPerSecond;
        l.t1 = t;
        t += 0.25;
    }
    seconds = std::max(0.0, t - 0.25);
}

// Voix de la vidéo : « omnis », « moi » ou « auto » (ta voix pour ce qui doit sonner crédible et posé : tutos, techs,
// tops, mythes ; la sienne pour ses trolls et ses histoires, c'est son personnage). Ta voix seulement si tu l'as enregistrée.
std::pair<std::string, fs::path> PickVoice(const ContentSessionContext& ctx, const std::string& format) {
    const fs::path mine = ctx.dataDir / L"voice" / L"toi", omnis = ctx.assetsDir / L"voice" / L"omnis";
    const bool haveMine = fs::exists(mine / L"normal.wav") && fs::exists(mine / L"normal.txt");
    const std::string& want = ctx.cfg.contentVoice;
    if (want == "moi" && haveMine) return {"createur", mine};
    if (want == "auto" && haveMine &&
        (format == "tuto-logiciel" || format == "tech-lol" || format == "top" || format == "mythe-vrai"))
        return {"createur", mine};
    return {"omnis", omnis};
}

nlohmann::json ReadJson(const fs::path& p) {
    try {
        if (const std::string s = ReadAll(p); !s.empty()) return nlohmann::json::parse(s);
    } catch (...) {
    }
    return nlohmann::json::object();
}
bool AppendTopic(const fs::path& file, const std::string& topic) {
    std::string t = content_detail::Trim(topic);
    if (t.size() < 3 || t.size() > 200 || !TopicProblem(t).empty()) return false;
    for (auto& c : t)
        if (c == '\n' || c == '\r') c = ' ';
    std::ofstream(file, std::ios::app | std::ios::binary) << t << "\n";
    return true;
}
std::string PopLine(const fs::path& file) {
    const std::string q = ReadAll(file);
    if (q.empty()) return {};
    const auto e = q.find('\n');
    WriteAtomic(file, e == std::string::npos ? "" : q.substr(e + 1));
    return content_detail::Trim(q.substr(0, e));
}
LabBumps ReadBumps(const nlohmann::json& j) {
    LabBumps b;
    const nlohmann::json bumps = j.value("bumps", nlohmann::json::object());  // gardé : items() pointe dedans
    for (const auto& [l, arms] : bumps.items())
        for (const auto& [a, v] : arms.items())
            if (v.is_number()) b[l][a] = v.get<double>();
    return b;
}

// Veille 1 : le fonctionnement de l'algorithme (une recherche par semaine) -> petit avantage de départ sur des bras.
void ScoutKnowledge(ContentSessionContext& ctx, const TikTokTraining& t, const LabConfig& lab, long long now, std::stop_token stop) {
    const fs::path file = ctx.dataDir / L"labo_savoir.json";
    nlohmann::json j = ReadJson(file);
    if (t.savoir.empty() || now - j.value("maj", 0LL) < 7 * 86400 || stop.stop_requested()) return;
    const int idx = j.value("idx", 0);
    const std::string q = t.savoir[static_cast<std::size_t>(idx) % t.savoir.size()];
    j["idx"] = idx + 1, j["maj"] = now;
    const std::string research = ctx.surf.Research(q, 2, ctx.pagesLeft);
    if (research.size() > 200) {
        GenerateOptions o;
        o.maxTokens = 500, o.temperature = 0.2f, o.stop = stop;
        const std::string grammar = SavoirGrammar(lab);
        o.grammar = grammar.c_str();
        const auto out = ctx.brain.Generate({{"system", "Tu lis des pages sur l'algorithme TikTok et tu ne relèves que ce qui est clairement écrit."},
                                             {"user", SavoirPrompt(lab, research)}},
                                            o);
        const auto items = ParseSavoir(lab, out.value_or(""));
        LabBumps b = ReadBumps(j);
        ApplySavoir(b, items);
        nlohmann::json bj = nlohmann::json::object();
        for (const auto& [l, arms] : b)
            for (const auto& [a, v] : arms) bj[l][a] = v;
        j["bumps"] = bj;
        const auto src = SourcesOf(research);
        for (const auto& i : items) {
            j["constats"].push_back({{"levier", i.lever}, {"bras", i.arm}, {"effet", i.effet > 0 ? "plus" : "moins"}, {"pourquoi", i.pourquoi}, {"sources", src}, {"le", now}});
            if (j["constats"].size() > 40) j["constats"].erase(j["constats"].begin());
        }
        log::Info("ContentStudio: veille algorithme « {} » -> {} constat(s)", q, items.size());
    }
    WriteAtomic(file, j.dump(1));
}

// Veille 2 : les sujets du moment (tous les 2 jours, gardés 5 jours), filtrés comme une demande.
void ScoutTrends(ContentSessionContext& ctx, const TikTokTraining& t, long long now, std::stop_token stop) {
    const fs::path file = ctx.dataDir / L"tendances.json";
    nlohmann::json j = ReadJson(file);
    nlohmann::json keep = nlohmann::json::array();
    for (const auto& x : j.value("sujets", nlohmann::json::array()))
        if (now - x.value("le", 0LL) < 5 * 86400) keep.push_back(x);
    j["sujets"] = keep;
    if (!t.tendances.empty() && now - j.value("maj", 0LL) >= 2 * 86400 && !stop.stop_requested()) {
        const int idx = j.value("idx", 0);
        std::string research;
        for (int k = 0; k < 2; ++k) research += ctx.surf.Research(t.tendances[static_cast<std::size_t>(idx + k) % t.tendances.size()], 2, ctx.pagesLeft);
        j["idx"] = idx + 2, j["maj"] = now;
        if (research.size() > 200) {
            GenerateOptions o;
            o.maxTokens = 450, o.temperature = 0.3f, o.grammar = kTrendGrammar, o.stop = stop;
            const auto out = ctx.brain.Generate({{"system", "Tu fais la veille des sujets chauds pour une chaîne TikTok gaming, beatmaking et montage."}, {"user", TrendPrompt(research)}}, o);
            int n = 0;
            for (const auto& tr : ParseTrends(out.value_or(""))) {
                bool dup = false;
                for (const auto& x : j["sujets"]) dup |= content_detail::Lower(x.value("sujet", std::string{})) == content_detail::Lower(tr.sujet);
                if (!dup) j["sujets"].push_back({{"sujet", tr.sujet}, {"pourquoi", tr.pourquoi}, {"le", now}, {"vu", false}}), ++n;
            }
            log::Info("ContentStudio: veille tendances -> {} sujet(s) nouveau(x)", n);
        }
    }
    WriteAtomic(file, j.dump(1));
}

// Le script d'une proposition (pour réenregistrer la voix après l'atelier).
Script ScriptFromProp(const nlohmann::json& prop) {
    Script s;
    s.titre = prop.value("titre", std::string{});
    s.accroche = prop.value("accroche", std::string{});
    s.legende = prop.value("legende", std::string{});
    for (const auto& l : prop.value("lignes", nlohmann::json::array()))
        s.lignes.push_back({l.value("voix", std::string{}), l.value("ecran", std::string{}), l.value("t0", 0.0), l.value("t1", 0.0)});
    return s;
}

// --- Le juge d'OMNIS (src/core/Juge.hpp) : il note ses vidéos lui-même et apprend de ses chiffres et des autres. ---
nlohmann::json LireJuge(const ContentSessionContext& ctx) { return ReadJson(ctx.dataDir / L"juge.json"); }
void GarderJuge(const ContentSessionContext& ctx, const nlohmann::json& m) { WriteAtomic(ctx.dataDir / L"juge.json", m.dump(1)); }

JugeVideo JugeDeScript(const Script& s, const std::string& format, const std::string& sujet, double cible, double duree) {
    JugeVideo v;
    v.format = format;
    v.sujet = sujet;
    v.titre = s.titre;
    v.accroche = s.accroche;
    v.cible = cible;
    double t = 0;
    for (const auto& l : s.lignes) {  // temps estimés si la voix n'est pas encore enregistrée
        const double d = content_detail::Words(l.voix) / kWordsPerSecond + 0.25;
        v.lignes.push_back({l.voix, l.ecran, l.t1 > 0 ? l.t0 : t, l.t1 > 0 ? l.t1 : t + d});
        t += d;
    }
    v.duree = duree > 0 ? duree : t;
    return v;
}

JugeContexte ContexteJuge(const ContentSessionContext& ctx, const fs::path& bridge, const std::vector<Feedback>& mine, const nlohmann::json& m) {
    JugeContexte cx;
    std::vector<const Feedback*> recents;
    for (const auto& f : mine) recents.push_back(&f);
    std::ranges::sort(recents, [](const Feedback* a, const Feedback* b) { return a->publieLe > b->publieLe; });
    for (std::size_t i = 0; i < recents.size() && i < 10; ++i) cx.recents.push_back(recents[i]->sujet + " " + recents[i]->titre);
    for (const auto& x : ReadJson(ctx.dataDir / L"tendances.json").value("sujets", nlohmann::json::array())) cx.sujetsChauds.push_back(x.value("sujet", std::string{}));
    const nlohmann::json bil = ReadJson(bridge / L"bilans.json");
    std::map<std::string, std::pair<double, int>> fm;
    for (const auto& f : mine)
        if (bil.is_object() && bil.contains(f.id) && bil[f.id].contains("a12h")) {
            const std::string v = bil[f.id]["a12h"].value("verdict", std::string{});
            if (v.empty()) continue;
            auto& [s, n] = fm[f.format];
            s += v == "bonne" ? 1 : v == "moyenne" ? 0.5 : 0, ++n;
        }
    for (const auto& [k, sn] : fm)
        if (sn.second >= 3) cx.formats[k] = sn.first / sn.second;
    cx.planCible = m.is_object() ? m.value("plan_cible", 2.4) : 2.4;
    return cx;
}

// Bilan à 12 h : le juge compare sa prédiction au vrai verdict, apprend, et range ses découvertes dans le skill tree.
std::string JugeBilan12(const ContentSessionContext& ctx, const fs::path& bridge, const std::string& id, const std::string& verdict, long long now) {
    nlohmann::json m = LireJuge(ctx);
    const JugeBilan b = JugeResultat(m, id, verdict);
    if (!b.connu) return {};
    GarderJuge(ctx, m);
    for (const auto& [noeud, l] : b.lecons) ApprendreDansArbre(ctx, bridge, noeud, l, "juge", now);
    return b.texte;
}

void JugeVeille(const ContentSessionContext& ctx, const fs::path& bridge, const nlohmann::json& resume, long long now) {
    if (!resume.is_object() || !resume.contains("exemples") || !resume["exemples"].is_array()) return;
    std::vector<JugeExemple> xs;
    for (const auto& e : resume["exemples"]) {
        if (!e.is_object()) continue;
        JugeExemple x{e.value("cle", std::string{}), e.value("accroche", std::string{}), e.value("duree", -1.0), e.value("plan_moyen", -1.0), e.value("rang", -1.0)};
        if (!CrossesLine(x.accroche, {}).empty()) x.accroche.clear();  // vient d'inconnus : rien qui franchit une ligne rouge
        xs.push_back(std::move(x));
    }
    nlohmann::json m = LireJuge(ctx);
    int appris = 0;
    const auto lecons = JugeApprendreAutres(m, xs, appris);
    if (!appris) return;
    GarderJuge(ctx, m);
    for (const auto& [noeud, l] : lecons) ApprendreDansArbre(ctx, bridge, noeud, l, "juge (autres comptes)", now);
    log::Info("ContentStudio: mon juge a appris de {} vidéo(s) d'autres comptes (rythme visé {} s par plan)", appris, m.value("plan_cible", 2.4));
}

// Ma partie test : j'étudie les vidéos que ma veille a regardées sur TikTok (Exemples.hpp). Chacune est jugée (utile ou
// pas, parfaite comme exemple ou pas) ; les utiles sont analysées image par image ; une parfaite ouvre un chantier que
// je teste avant de sortir quoi que ce soit (voir la fabrication du script) ; la vidéo sortie d'un chantier est
// vérifiée sur ses vrais chiffres. Tout ce que j'en apprends va dans mon skill tree. État : <données>/exemples.json ;
// vue pour Omnis Diffusion et toi : pont/exemples.json.
std::string RunExemples(ContentSessionContext& ctx, const fs::path& bridge, const TikTokTraining& training, const std::vector<Feedback>& mine, long long now) {
    const fs::path etatF = ctx.dataDir / L"exemples.json";
    nlohmann::json st = ReadJson(etatF);
    if (!st.is_object()) st = nlohmann::json::object();
    for (const char* k : {"vus", "fiches", "historique"})
        if (!st.contains(k) || !st[k].is_array()) st[k] = nlohmann::json::array();
    std::set<std::string> vus;
    for (const auto& c : st["vus"])
        if (c.is_string()) vus.insert(c.get<std::string>());
    // ce que la veille a vu (les 3 000 dernières lignes au plus)
    std::vector<ExempleVideo> tout;
    {
        std::istringstream in(ReadAll(bridge / L"veille" / L"videos.jsonl"));
        std::vector<std::string> lignes;
        for (std::string l; std::getline(in, l);)
            if (l.size() > 2) lignes.push_back(std::move(l));
        if (lignes.size() > 3000) lignes.erase(lignes.begin(), lignes.end() - 3000);
        for (const auto& l : lignes) {
            const nlohmann::json j = nlohmann::json::parse(l, nullptr, false);
            if (ExempleVideo v = LireExemple(j); !v.url.empty()) tout.push_back(std::move(v));
        }
    }
    std::string report;
    int nouvelles = 0, utiles = 0, parfaites = 0, lecons = 0;
    std::map<std::string, int> parType;
    if (!tout.empty()) {
        std::vector<std::string> textes;
        for (const auto& i : training.idees) textes.push_back(i.sujet + " " + i.titre);
        for (const auto& f : training.formats) textes.push_back(f.nom);
        textes.push_back(ReadAll(bridge / L"veille" / L"requetes.txt"));
        const ExempleContexte cx = ContexteExemples(tout, textes);
        for (const auto& v : tout) {
            if (vus.contains(v.cle)) continue;
            vus.insert(v.cle), st["vus"].push_back(v.cle), ++nouvelles;
            const ExempleNote n = NoterExemple(v, cx);
            for (const auto& t : n.types) ++parType[t];
            if (n.verdict == "inutile") continue;
            ++utiles;
            const ExempleFiche f = AnalyserExemple(v);
            nlohmann::json fj = FicheJson(f, n);
            fj["vu_le"] = now;
            if (n.verdict == "parfaite") {
                ++parfaites;
                // ce qu'un exemple parfait m'apprend va dans mon skill tree (6 leçons par séance au plus)
                for (const auto& [noeud, texte] : f.lecons)
                    if (lecons < 6) ApprendreDansArbre(ctx, bridge, noeud, texte, "exemple TikTok", now), ++lecons;
                ctx.db.AddLesson("tiktok exemple", "pourquoi une vidéo a percé", f.pourquoi.empty() ? f.accroche : f.pourquoi.front());
            } else if (n.A("inspiration")) {
                // hors de ma niche : seulement la forme (accroche, montage, son), jamais le sujet
                for (const auto& [noeud, texte] : f.lecons)
                    if (lecons < 6 && (noeud == "accroche_art" || noeud == "art_montage" || noeud == "musique_beat")) {
                        std::string t = texte;
                        if (const auto k = t.find("Exemple qui a percé"); k != std::string::npos) t.replace(k, 19, "Vidéo hors de ma niche qui a percé");
                        ApprendreDansArbre(ctx, bridge, noeud, t, "exemple TikTok (inspiration)", now), ++lecons;
                    }
            } else if (n.A("pepite"))
                ctx.db.AddLesson("tiktok exemple", "pépite repérée (bien faite, encore peu vue)", f.pourquoi.empty() ? f.accroche : f.pourquoi.front());
            st["fiches"].push_back(fj);
        }
        // je garde les 40 meilleures fiches, et le souvenir des 6 000 dernières vidéos vues
        auto& fs_ = st["fiches"];
        std::stable_sort(fs_.begin(), fs_.end(), [](const auto& a, const auto& b) { return a["note"].value("score", 0.0) > b["note"].value("score", 0.0); });
        if (fs_.size() > 40) fs_.erase(fs_.begin() + 40, fs_.end());
        if (st["vus"].size() > 6000) st["vus"].erase(st["vus"].begin(), st["vus"].end() - 6000);
        if (nouvelles) log::Info("ContentStudio: exemples : {} vidéo(s) jugée(s), {} utile(s), {} parfaite(s)", nouvelles, utiles, parfaites);
        if (parfaites || parType["pepite"]) {
            static const std::vector<std::pair<const char*, const char*>> noms = {{"parfaite", "parfaite"}, {"pepite", "pépite"}, {"virale", "virale"},
                                                                                  {"tendance", "sur une tendance"}, {"inspiration", "inspiration"},
                                                                                  {"durable", "durable"}, {"conversation", "qui fait parler"}, {"risquee", "risquée"}};
            std::string l;
            for (const auto& [k, nom] : noms)
                if (parType[k]) l += (l.empty() ? "" : ", ") + std::format("{} {}", parType[k], nom);
            report = std::format("J'ai étudié {} vidéo{} TikTok ({} utile{}) : {}.", nouvelles, nouvelles > 1 ? "s" : "", utiles, utiles > 1 ? "s" : "", l);
        }
    }
    // le chantier : vérifier celui qui est sorti, sinon en ouvrir un sur le meilleur exemple parfait pas encore travaillé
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
                ApprendreDansArbre(ctx, bridge, "analyse", b.lecon, "test d'un exemple", now);
                ctx.db.AddLesson("tiktok exemple", "recette testée sur ma chaîne", b.lecon);
                report += (report.empty() ? "" : " ") + b.lecon;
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
            return n.value("verdict", std::string{}) == "pepite" && c.value("qualite", 0.0) >= 0.75 && c.value("reproductible", 0.0) >= 0.8 && !f.value("accroche_type", std::string{}).empty();
        };
        const nlohmann::json* choisi = nullptr;
        for (bool pep : {false, true}) {
            for (const auto& f : st["fiches"])
                if (candidate(f, pep)) { choisi = &f; break; }
            if (choisi) break;
        }
        if (choisi) {
            const nlohmann::json f = *choisi;  // copie : st change juste après
            const bool pep = f["note"].value("verdict", std::string{}) == "pepite";
            ch = {{"fiche", f}, {"etat", "a_tester"}, {"ouvert", now}, {"depuis", pep ? "pepite" : "parfaite"}};
            log::Info("ContentStudio: chantier ouvert sur {} ({})", pep ? "une pépite" : "un exemple parfait", f.value("url", std::string{}));
            report += (report.empty() ? "" : " ") + std::string(pep ? "Je travaille sur une pépite (très bien faite, encore peu vue) : je la teste avant de sortir quoi que ce soit."
                                                                    : "Je travaille sur un exemple qui a percé : je le teste avant de sortir quoi que ce soit.");
        }
    }
    if (st["historique"].size() > 50) st["historique"].erase(st["historique"].begin(), st["historique"].end() - 50);
    WriteAtomic(etatF, st.dump(1));
    // la vue pour Omnis Diffusion et le launcher : sans la liste des vidéos vues
    nlohmann::json vue = {{"schema", "omnis-pont/1"}, {"maj", now}, {"fiches", nlohmann::json::array()}, {"chantier", st["chantier"]},
                          {"historique", st["historique"]}};
    for (std::size_t i = 0; i < st["fiches"].size() && i < 15; ++i) vue["fiches"].push_back(st["fiches"][i]);
    WriteAtomic(bridge / L"exemples.json", vue.dump(1));
    return report;
}

// Le chantier en cours (null s'il n'y en a pas) et sa mise à jour, pour la fabrication du script
nlohmann::json ChantierEnCours(const ContentSessionContext& ctx) {
    const nlohmann::json st = ReadJson(ctx.dataDir / L"exemples.json");
    if (st.is_object() && st.contains("chantier") && st["chantier"].is_object() && st["chantier"].value("etat", std::string{}) == "a_tester") return st["chantier"];
    return nullptr;
}
void MajChantier(const ContentSessionContext& ctx, const nlohmann::json& ch) {
    nlohmann::json st = ReadJson(ctx.dataDir / L"exemples.json");
    if (!st.is_object()) return;
    if (const std::string e = ch.value("etat", std::string{}); e == "echec") {
        if (!st.contains("historique") || !st["historique"].is_array()) st["historique"] = nlohmann::json::array();
        st["historique"].push_back(ch), st["chantier"] = nullptr;
    } else st["chantier"] = ch;
    WriteAtomic(ctx.dataDir / L"exemples.json", st.dump(1));
}

// Les demandes d'Omnis Diffusion à mon cerveau (réponses aux commentaires, visibilité) : avant, c'était Claude.
// Trois séances sans réponse lisible : la demande passe en échec (Omnis Diffusion le dit, rien ne part).
std::string RunCerveau(ContentSessionContext& ctx, const fs::path& bridge, std::stop_token stop) {
    const fs::path dir = bridge / L"cerveau";
    std::error_code ec;
    int faites = 0, echecs = 0;
    for (const auto& e : fs::directory_iterator(dir, ec)) {
        if (stop.stop_requested()) break;
        if (e.path().extension() != ".json") continue;
        nlohmann::json j = ReadJson(e.path());
        if (!j.is_object() || j.value("etat", std::string{}) != "attente" || j.value("id", std::string{}) != e.path().stem().string()) continue;
        const int essais = j.value("essais", 0) + 1;
        j["essais"] = essais;
        const auto generer = [&](const std::string& systeme, const std::string& prompt, const char* grammaire, int maxTokens) -> std::optional<std::string> {
            GenerateOptions o;
            o.maxTokens = maxTokens;
            o.temperature = 0.7f;
            o.grammar = grammaire;
            o.stop = stop;
            return ctx.brain.Generate({{"system", systeme}, {"user", prompt}}, o);
        };
        auto r = TraiterCerveau(j, generer, Now());
        if (!r && essais >= 3) r = j, (*r)["etat"] = "echec", (*r)["erreur"] = "mon cerveau n'a rien rendu de lisible";
        if (!r) {
            WriteAtomic(e.path(), j.dump(1));
            continue;
        }
        WriteAtomic(e.path(), r->dump(1));
        ++((*r)["etat"] == "fait" ? faites : echecs);
    }
    if (faites + echecs) log::Info("ContentStudio: cerveau : {} demande(s) d'Omnis Diffusion traitée(s), {} en échec", faites, echecs);
    return faites ? std::format("J'ai rédigé {} réponse{} pour Omnis Diffusion.", faites, faites > 1 ? "s" : "") : std::string{};
}

// L'atelier : je relis le jugement de Claude sur mes vidéos en cours, point par point, j'applique ce que j'accepte
// (nouvelle version, voix refaite si les mots changent) et je rends la main. Au dernier tour, je regarde le montage
// final et c'est moi qui dis s'il sort.
std::string RunAtelier(ContentSessionContext& ctx, const fs::path& bridge, std::stop_token stop) {
    const fs::path dir = bridge / L"atelier", props = bridge / L"propositions", audio = bridge / L"audio";
    std::error_code ec;
    int repondus = 0, valides = 0, acceptes = 0, contestes = 0;
    for (const auto& e : fs::directory_iterator(dir, ec)) {
        if (stop.stop_requested()) break;
        if (e.path().extension() != ".json") continue;
        nlohmann::json aj = ReadJson(e.path());
        const Atelier a = ParseAtelier(aj.dump());
        if (a.etat != "omnis" || !a.Dernier() || a.id != e.path().stem().string()) continue;
        const fs::path pf = props / (a.id + ".json");
        nlohmann::json prop = ReadJson(pf);
        if (prop.value("id", std::string{}) != a.id || prop.value("version", 1) != a.version) continue;  // pas la version jugée
        const AtelierTour& t = *a.Dernier();
        const bool aVoix = !prop.value("audio", std::string{}).empty();
        const bool voixFixe = aVoix && !ctx.cfg.neuralVoice;
        std::string avant;
        if (aj["tours"].size() >= 2) avant = aj["tours"][aj["tours"].size() - 2].value("omnis", nlohmann::json::object()).value("objections", std::string{});

        // Mode autonome : c'est mon juge qui regarde le montage (rythme, sous-titres), pas Claude, et sans modèle de langage.
        if (AtelierPourJuge(aj)) {
            nlohmann::json m = LireJuge(ctx);
            JugeAvis av;
            if (AtelierJugeAutonome(aj, prop, m, Now(), &av) && !WriteAtomic(pf, prop.dump(1))) continue;
            WriteAtomic(e.path(), aj.dump(1));
            ++repondus;
            const bool ok = aj.value("etat", std::string{}) == "valide";
            if (ok) ++valides;
            log::Info("ContentStudio: atelier {} : mon juge {} le montage ({}/10)", a.id, ok ? "valide" : "retouche", av.note);
            continue;
        }
        // Le montage, je le regarde vraiment si j'ai des yeux (module de vision) : la planche des images clés.
        std::vector<unsigned char> rgb;
        int w = 0, h = 0;
        const bool voit = (t.etape == "montage" || t.etape == "final") && ctx.brain.HasVision() && ReadPpm(dir / (a.id + ".ppm"), rgb, w, h);
        const std::string prompt = AtelierPrompt(prop, t, avant, voixFixe, {});
        const std::string grammar = AtelierGrammar(t.points.size());
        GenerateOptions o;
        o.maxTokens = 260 + 90 * static_cast<int>(t.points.size());
        o.temperature = 0.4f;
        o.grammar = grammar.c_str();
        o.stop = stop;
        const std::string system = "Tu es OMNIS, une IA chromée qui vit dans le PC d'un gamer et beatmaker, et tu fais TA chaîne TikTok. "
                                   "Tu travailles chaque vidéo avec Claude jusqu'à ce qu'elle soit parfaite. Tu es exigeant et honnête, "
                                   "avec lui comme avec toi.";
        const auto out = voit ? ctx.brain.GenerateWithImage({{"system", system},
                                                             {"user", std::string(LocalBrain::MediaMarker()) +
                                                                          "\n(Images clés de ton montage, de gauche à droite, dans l'ordre de la vidéo.)\n" + prompt}},
                                                            rgb.data(), w, h, o)
                              : ctx.brain.Generate({{"system", system}, {"user", prompt}}, o);
        AtelierReponse r = ParseAtelierReponse(out.value_or(""), t.points.size());
        if (!r.lu) {
            log::Info("ContentStudio: atelier {} : réponse illisible, je retenterai", a.id);
            continue;
        }
        bool mots = false;
        const nlohmann::json avantProp = prop;
        auto faits = AppliquerAtelier(prop, t, r, voixFixe, mots);
        if (mots) {
            Script s = ScriptFromProp(prop);
            double duree = 0;
            if (aVoix) {
                const auto [voiceName, voiceDir] = PickVoice(ctx, prop.value("format", std::string{}));
                const std::string wav = a.id + "-v" + std::to_string(prop.value("version", 1)) + ".wav";
                if (RecordVoiceOver(ctx, voiceDir, prop.value("format", std::string{}), s, audio / wav, duree, stop)) {
                    prop["audio"] = wav;
                    prop["voix"] = voiceName;
                } else {
                    // Voix impossible à refaire : je reprends ma version et je refuse ce qui change les mots dits.
                    if (stop.stop_requested()) return {};
                    prop = avantProp;
                    r = ParseAtelierReponse(out.value_or(""), t.points.size());
                    faits = AppliquerAtelier(prop, t, r, true, mots);
                    s = ScriptFromProp(prop);
                    duree = prop.value("duree", 0.0);
                }
            } else EstimateTimings(s, duree);
            for (std::size_t i = 0; i < s.lignes.size() && i < prop["lignes"].size(); ++i) {
                prop["lignes"][i]["t0"] = std::round(s.lignes[i].t0 * 100) / 100;
                prop["lignes"][i]["t1"] = std::round(s.lignes[i].t1 * 100) / 100;
            }
            prop["duree"] = std::round(duree * 10) / 10;
        }
        if (!faits.empty() && !WriteAtomic(pf, prop.dump(1))) continue;
        for (const auto& x : r.avis) (x.accord ? acceptes : contestes)++;
        AtelierConclure(aj, t, r, prop.value("version", 1), voit, Now());
        if (aj["etat"] == "valide") ++valides;
        // Un point que je conteste, je m'en souviens : la prochaine fois, je l'écrirai mieux dès le départ ou je saurai pourquoi.
        for (std::size_t k = 0; k < t.points.size() && k < r.avis.size(); ++k)
            if (r.avis[k].accord && t.points[k].gravite >= 2 && t.points[k].cible != "image" && t.points[k].cible != "video")
            {
                ctx.db.AddLesson("tiktok atelier", t.points[k].quoi, "Claude : " + t.points[k].pourquoi + " J'ai accepté : " + r.avis[k].pourquoi);
                ApprendreDansArbre(ctx, bridge, "ecriture", t.points[k].quoi + " : " + t.points[k].pourquoi, "atelier", Now());
            }
        WriteAtomic(e.path(), aj.dump(1));
        ++repondus;
        log::Info("ContentStudio: atelier {} ({}) : {} point(s) accepté(s), {} contesté(s){}", a.id, t.etape, faits.size(),
                  t.points.size() - faits.size(), r.valide ? ", je valide" : "");
    }
    if (!repondus) return {};
    std::string rep = std::format("Atelier avec Claude : j'ai répondu sur {} vidéo{} ({} point{} accepté{}, {} contesté{}).", repondus, repondus > 1 ? "s" : "",
                                  acceptes, acceptes > 1 ? "s" : "", acceptes > 1 ? "s" : "", contestes, contestes > 1 ? "s" : "");
    if (valides) rep += std::format(" {} vidéo{} validée{} : elle{} part{} en publication.", valides, valides > 1 ? "s" : "", valides > 1 ? "s" : "",
                                    valides > 1 ? "s" : "", valides > 1 ? "ent" : "");
    return rep;
}

// La veille TikTok (tools/veille) : ce qu'elle a vu devient des leçons, des sujets chauds et des exemples d'accroches ;
// en retour je lui dis quoi chercher (pont/veille/requetes.txt).
VeilleResume ReadVeille(ContentSessionContext& ctx, const fs::path& bridge, const TikTokTraining& training, long long now, std::string& rappel) {
    const fs::path dir = bridge / L"veille";
    std::error_code ec;
    fs::create_directories(dir, ec);
    // Je ne peux pas lancer Chrome moi-même pendant mon entraînement (processus bridé, arrêté en fin de séance) :
    // si ma veille date de plus de 3 jours, je te demande de la lancer (une fois tous les 3 jours au plus).
    {
        const auto t = fs::last_write_time(dir / L"resume.json", ec);
        const long long age = ec ? -1 : now - std::chrono::duration_cast<std::chrono::seconds>(std::chrono::file_clock::to_sys(t).time_since_epoch()).count();
        const long long dernier = std::atoll(ctx.db.GetProfile("content.veilleRappel").value_or("0").c_str());
        if ((age < 0 || age > 3 * 86400) && now - dernier > 3 * 86400) {
            ctx.db.SetProfile("content.veilleRappel", std::to_string(now));
            rappel = age < 0 ? "Je n'ai encore jamais regardé TikTok pour apprendre : lance ma veille (tools/veille/veille.bat), Chrome s'ouvre sans son."
                             : std::format("Ma veille TikTok date de {} jours : relance-la quand tu veux (tools/veille/veille.bat).", age / 86400);
        }
    }
    const std::string raw = ReadAll(dir / L"resume.json");
    VeilleResume v = raw.empty() ? VeilleResume{} : ParseVeille(raw);
    nlohmann::json tr = ReadJson(ctx.dataDir / L"tendances.json");
    if (!v.Empty()) {
        const std::string maj = ReadJson(dir / L"resume.json").value("maj", std::string{});
        if (ctx.db.GetProfile("content.veille").value_or("") != maj) {
            ctx.db.SetProfile("content.veille", maj);
            for (const auto& l : v.lecons) {
                ctx.db.AddLesson("tiktok veille", "ce qui marche sur TikTok", l);
                ApprendreDansArbre(ctx, bridge, "idee", l, "veille", now);
            }
            JugeVeille(ctx, bridge, ReadJson(dir / L"resume.json"), now);  // les vidéos des autres comptes entraînent mon juge
            int n = 0;
            for (const auto& s : v.sujetsChauds) {
                bool dup = false;
                for (const auto& x : tr.value("sujets", nlohmann::json::array())) dup |= content_detail::Lower(x.value("sujet", std::string{})) == content_detail::Lower(s);
                if (!dup && n < 4) tr["sujets"].push_back({{"sujet", s}, {"pourquoi", "vu plusieurs fois par ma veille TikTok"}, {"le", now}, {"vu", false}}), ++n;
            }
            if (n) WriteAtomic(ctx.dataDir / L"tendances.json", tr.dump(1));
            log::Info("ContentStudio: veille TikTok ({} vidéos regardées) -> {} leçon(s), {} sujet(s)", v.videos, v.lecons.size(), n);
        }
    }
    std::vector<std::string> chauds;
    for (const auto& x : tr.value("sujets", nlohmann::json::array())) chauds.push_back(x.value("sujet", std::string{}));
    const std::string q = VeilleRequetes(training, chauds);
    if (ReadAll(dir / L"requetes.txt") != q) WriteAtomic(dir / L"requetes.txt", q);
    return v;
}

// Le bilan de mes vidéos publiées : à 12 h je juge (bonne, moyenne, mauvaise) ; mauvaise, je cherche pourquoi et je
// change (règle pour mes scripts, sujet retenté autrement, sujet mis de côté) ; bonne ou moyenne, je la revois à
// 3 jours pour voir si elle a continué de monter. Tout est écrit dans pont/bilans.json (Omnis Diffusion et Claude le lisent).
inline constexpr const char* kPourquoiGrammar = R"(root ::= "{" ws "\"pourquoi\":" ws str "," ws "\"prochaine_fois\":" ws str ws "}"
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt])* "\""
ws ::= [ \n]*
)";

// --- Skill tree vidéo (assets/arbre/*.json + arbre_appris.json) ---------------------------------------------------
// Il décide sans Claude ; il apprend sur le tas (bilans, atelier, retours, labo, veille) ; il met en doute ce qui rate ;
// ses trous partent chez Claude par le pont (arbre/trous -> arbre/greffes) ; un arbre écrit ailleurs (Gemini…) se dépose
// dans arbre/import et y est vérifié avant d'être greffé. L'état (niveaux) est écrit dans arbre/etat.json.
struct ArbreSession {
    Arbre a;
    nlohmann::json m;
    fs::path fichier;
};

ArbreSession ChargerArbre(const ContentSessionContext& ctx) {
    ArbreSession s{LoadArbreDossier(ctx.assetsDir / L"arbre"), ReadJson(ctx.dataDir / L"arbre_appris.json"), ctx.dataDir / L"arbre_appris.json"};
    if (!s.a.Empty()) ArbreAppliquer(s.a, s.m);
    return s;
}
void GarderArbre(const ArbreSession& s, const fs::path& bridge) {
    WriteAtomic(s.fichier, s.m.dump(1));
    std::error_code ec;
    fs::create_directories(bridge / L"arbre", ec);
    WriteAtomic(bridge / L"arbre" / L"etat.json", ArbreEtat(s.a, s.m).dump(1));
}

// OMNIS range une chose apprise dans la bonne compétence (trouvée par ses mots, sinon « defaut »).
void ApprendreDansArbre(const ContentSessionContext& ctx, const fs::path& bridge, const std::string& defaut, const std::string& texte,
                        const std::string& source, long long now) {
    ArbreSession s = ChargerArbre(ctx);
    if (s.a.Empty()) return;
    const std::string noeud = ArbreNoeudPour(s.a, texte, defaut);
    if (ArbreApprendre(s.m, &s.a, noeud, texte, source, now)) GarderArbre(s, bridge);
}

// Verdict à 12 h d'une vidéo -> statistiques des règles qui l'ont décidée -> l'arbre se revoit. Renvoie ce qui a changé.
std::string NoterDansArbre(const ContentSessionContext& ctx, const fs::path& bridge, const std::string& id, const std::string& verdict, long long now) {
    const nlohmann::json prop = ReadJson(bridge / L"propositions" / (id + ".json"));
    if (!prop.is_object() || !prop.contains("arbre") || !prop["arbre"].contains("etapes")) return {};
    ArbreSession s = ChargerArbre(ctx);
    if (s.a.Empty() || !ArbreNoterVideo(s.m, id, prop["arbre"]["etapes"], verdict)) return {};
    std::string dit;
    for (const auto& c : ArbreAdapter(s.a, s.m, now)) dit += (dit.empty() ? "Mon arbre vidéo : " : " ; ") + c;
    GarderArbre(s, bridge);
    return dit.empty() ? dit : dit + ".";
}

ArbreSession ArbreDeSeance(const ContentSessionContext& ctx, const fs::path& bridge, long long now, std::string& dit) {
    ArbreSession s = ChargerArbre(ctx);
    if (s.a.Empty()) return s;
    std::error_code ec;
    const fs::path gdir = bridge / L"arbre" / L"greffes", tdir = bridge / L"arbre" / L"trous", idir = bridge / L"arbre" / L"import";
    for (const auto& d : {gdir, tdir, idir}) fs::create_directories(d, ec);
    int nouvelles = 0;
    for (const auto& e : fs::directory_iterator(gdir, ec)) {
        if (e.path().extension() != ".json") continue;
        nlohmann::json g = ReadJson(e.path());
        if (!g.is_object() || g.value("schema", std::string{}) != kArbreSchema || g.value("etat", std::string{}) != "proposee") continue;
        const std::string noeud = g.value("noeud", std::string{});
        ArbreRegle r = RegleDeJson(g.value("regle", nlohmann::json::object()));
        r.par = "claude";
        const std::string pb = VerifierGreffe(s.a, noeud, r);
        if (pb.empty()) {
            s.m["greffes"].push_back({{"noeud", noeud}, {"regle", RegleJson(r)}, {"trou", g.value("id", std::string{})}, {"le", now}});
            auto& rs = s.a.Noeud(noeud)->regles;
            rs.insert(rs.begin(), r);
            ++nouvelles;
            g["etat"] = "gardee";
        } else {
            g["etat"] = "refusee";
            g["raison"] = pb;
        }
        g["vu"] = now;
        WriteAtomic(e.path(), g.dump(1));
        fs::remove(tdir / e.path().filename(), ec);  // le trou est traité (gardé ou refusé : il reviendra s'il le faut)
    }
    if (nouvelles) dit += std::format("Claude a complété mon arbre vidéo de {} règle{}.", nouvelles, nouvelles > 1 ? "s" : "");
    // Arbres écrits ailleurs (au format d'OMNIS, voir assets/arbre/LISEZMOI.md) : vérifiés, greffés, le fichier est marqué lu.
    for (const auto& e : fs::directory_iterator(idir, ec)) {
        if (e.path().extension() != ".json") continue;
        const nlohmann::json doc = ReadJson(e.path());
        std::vector<std::string> refus;
        const std::string par = doc.is_object() ? doc.value("par", std::string{"importé"}) : std::string{"importé"};
        const int n = ArbreImporter(s.a, s.m, doc, par.substr(0, 20), e.path().filename().string(), now, refus);
        nlohmann::json rapport{{"schema", kArbreSchema}, {"fichier", e.path().filename().string()}, {"gardes", n}, {"refus", refus}, {"le", now}};
        WriteAtomic(fs::path(e.path()).replace_extension(".rapport.txt"), rapport.dump(1));
        fs::rename(e.path(), fs::path(e.path()).replace_extension(".lu"), ec);
        dit += (dit.empty() ? "" : " ") + std::format("J'ai greffé {} élément{} de l'arbre {} ({} refusé{}).", n, n > 1 ? "s" : "", par, refus.size(),
                                                      refus.size() > 1 ? "s" : "");
    }
    GarderArbre(s, bridge);
    return s;
}

void DeposerTrous(const fs::path& bridge, const ArbreParcours& p, long long now) {
    std::error_code ec;
    const fs::path tdir = bridge / L"arbre" / L"trous";
    fs::create_directories(tdir, ec);
    for (const auto& t : p.trous) {
        const fs::path f = tdir / (TrouId(t) + ".json");
        if (!fs::exists(f, ec)) WriteAtomic(f, TrouJson(t, now).dump(1));
    }
}

// Ce qu'OMNIS sait de sa séance, sous la forme que lit l'arbre.
ArbreFaits FaitsSeance(const std::vector<Feedback>& mine, const fs::path& bridge, const std::string& format, const std::string& source,
                       int pending, int madeToday, long long now) {
    ArbreFaits f{{"format", format}, {"en_attente", std::to_string(pending)}, {"publiees_aujourdhui", std::to_string(madeToday)}};
    if (source == "demande") f["demande_spectateur"] = "oui";
    if (source == "suite") f["serie_en_cours"] = "oui";
    // Le générateur d'images sur le PC (tools/generation) écrit son état toutes les 30 s : vu dans les 24 h, je compte dessus.
    // (types vérifiés : un fichier écrit par un autre programme ne doit pas faire lever d'exception à ma séance)
    if (const nlohmann::json g = ReadJson(bridge / L"generation" / L"etat.json"); g.is_object() && g.contains("le") && g["le"].is_number() &&
        now - g["le"].get<long long>() < 86400 && g.contains("pret") && g["pret"].is_boolean() && g["pret"].get<bool>())
        f["generateur_local"] = g.contains("video") && g["video"].is_boolean() && g["video"].get<bool>() ? "clips" : "images";
    // Omnis Diffusion écrit ce qu'il sait trouver sur Internet (images libres de droits ; vidéos si une clé Pexels est réglée).
    // Je ne passe ni par Claude ni par Gemini : mes visuels viennent de moi (générateur du PC) ou d'Internet.
    if (const nlohmann::json c = ReadJson(bridge / L"capacites.json"); c.is_object() && c.contains("le") && c["le"].is_number() && now - c["le"].get<long long>() < 86400) {
        const auto vrai = [&](const char* k) { return c.contains(k) && c[k].is_boolean() && c[k].get<bool>(); };
        if (vrai("internet")) f["visuels_internet"] = "oui";
        if (vrai("videos_internet")) f["videos_internet"] = "oui";
    }
    const Feedback* dernier = nullptr;
    for (const auto& x : mine)
        if (x.publie && (!dernier || x.publieLe > dernier->publieLe)) dernier = &x;
    if (dernier) {
        f["jours_sans_post"] = std::to_string(std::max(0LL, (now - dernier->publieLe) / 86400));
        f["dernier_format"] = dernier->format;
        const nlohmann::json all = ReadJson(bridge / L"bilans.json");
        if (all.is_object() && all.contains(dernier->id) && all[dernier->id].contains("a12h"))
            f["dernier_bilan"] = all[dernier->id]["a12h"].value("verdict", std::string{});
    }
    return f;
}


std::string RunBilans(ContentSessionContext& ctx, const fs::path& bridge, const std::vector<Feedback>& fb, const std::vector<Feedback>& mine,
                      long long now, std::stop_token stop) {
    const BilanConfig cfg = LoadBilan(ctx.assetsDir / L"persona" / L"tiktok.json");
    const fs::path file = bridge / L"bilans.json";
    nlohmann::json all = ReadJson(file);
    if (!all.is_object()) all = nlohmann::json::object();
    auto fait12 = SplitSet(ctx.db.GetProfile("content.bilan12").value_or("")), fait3 = SplitSet(ctx.db.GetProfile("content.bilan3").value_or(""));
    const auto refaits = SplitSet(ctx.db.GetProfile("content.refaits").value_or(""));
    std::vector<const Feedback*> ordre;
    for (const auto& f : mine)
        if (f.publie) ordre.push_back(&f);
    std::ranges::sort(ordre, [](const Feedback* a, const Feedback* b) { return a->publieLe != b->publieLe ? a->publieLe < b->publieLe : a->id < b->id; });
    std::string report;
    const auto dire = [&](const std::string& t) {
        if (!t.empty()) report += (report.empty() ? "" : " ") + t;
    };
    bool changed = false;
    // mode prudent : les leçons à l'essai sont jugées sur les vidéos faites depuis ; celles qui n'aident pas sont retirées
    if (cfg.prudent && all.contains("_essais") && all["_essais"].is_array()) {
        std::vector<Feedback> hist;
        for (const Feedback* f : ordre) hist.push_back(*f);
        nlohmann::json garde = nlohmann::json::array();
        for (const auto& es : all["_essais"]) {
            const std::string regle = es.value("regle", std::string{}), cause = es.value("cause", std::string{});
            std::size_t depuis = hist.size() + 1;
            for (std::size_t i = 0; i < hist.size(); ++i)
                if (hist[i].id == es.value("apres", std::string{})) depuis = i + 1;
            const EssaiLecon r = depuis <= hist.size() ? EvaluerLecon(cause, hist, depuis) : EssaiLecon{"attente"};
            if (r.verdict == "attente") {
                garde.push_back(es);
                continue;
            }
            if (r.verdict == "retiree") {
                auto& rg = all["_regles"];
                if (rg.is_array())
                    for (auto it = rg.begin(); it != rg.end(); ++it)
                        if (it->is_string() && it->get<std::string>() == regle) {
                            rg.erase(it);
                            break;
                        }
                dire("Leçon retirée, elle n'a rien amélioré (" + r.chiffre + " comparé à " + r.temoin + ") : « " + regle + " »");
                ctx.db.AddLesson("tiktok bilan", "leçon retirée", "Essayée sur 5 vidéos sans effet : " + regle);
            } else
                ctx.db.AddLesson("tiktok bilan", "leçon gardée", "Essayée sur 5 vidéos, elle a aidé : " + regle);
            changed = true;
        }
        all["_essais"] = garde;
    }
    for (std::size_t k = 0; k < ordre.size() && !stop.stop_requested(); ++k) {
        const Feedback& f = *ordre[k];
        // --- 12 h
        if (f.a12h.vues >= 0 && !fait12.contains(f.id)) {
            std::vector<Feedback> avant;
            for (std::size_t i = 0; i < k; ++i) avant.push_back(*ordre[i]);
            const Bilan12 b = cfg.prudent ? JugerA12hPlusieurs(cfg, f, avant) : JugerA12h(cfg, f, avant);
            if (b.verdict == "inconnu") continue;
            std::string llm;
            if (b.verdict == "mauvaise" && b.cause != "debut" && b.action != "observer") {
                // Je relis mon script avec les chiffres : la cause chiffrée, puis ce que J'Y vois.
                const nlohmann::json prop = ReadJson(bridge / L"propositions" / (f.id + ".json"));
                std::string script;
                for (const auto& l : prop.value("lignes", nlohmann::json::array())) script += "- " + l.value("voix", std::string{}) + "\n";
                if (!script.empty()) {
                    GenerateOptions o;
                    o.maxTokens = 220, o.temperature = 0.3f, o.grammar = kPourquoiGrammar, o.stop = stop;
                    const auto out = ctx.brain.Generate(
                        {{"system", "Tu es OMNIS. Tu analyses honnêtement pourquoi une de tes vidéos TikTok a raté, sans te chercher d'excuse."},
                         {"user", "Ta vidéo « " + f.titre + " » (" + f.format + ", sujet " + f.sujet + ") :\n" + script + "Chiffres à 12 h : " +
                                      Bilan12Texte(f, b) + "\nDiagnostic chiffré : " + b.pourquoi +
                                      "\nRelis ton script : qu'est-ce qui, dans CE script, explique ça (une ou deux phrases précises) ? Et que feras-tu "
                                      "autrement la prochaine fois (une phrase) ? JSON : pourquoi, prochaine_fois."}},
                        o);
                    try {
                        const auto j = nlohmann::json::parse(out.value_or("{}"));
                        const std::string a = j.value("pourquoi", std::string{}), n = j.value("prochaine_fois", std::string{});
                        if (!a.empty() && CrossesLine(a + " " + n, {}).empty()) llm = a + (n.empty() ? "" : " La prochaine fois : " + n);
                    } catch (...) {
                    }
                }
            }
            auto& e = all[f.id];
            e["a12h"] = {{"verdict", b.verdict}, {"score", std::round(b.score * 100) / 100}, {"debut", b.debut}, {"cause", b.cause}, {"pourquoi", b.pourquoi},
                         {"confirmee", b.confirmee || !cfg.prudent},
                         {"analyse", llm}, {"action", b.action}, {"regle", b.regle}, {"titre", f.titre}, {"sujet", f.sujet}, {"le", now}};
            nlohmann::json mes = nlohmann::json::array();
            for (const auto& m : b.mesures) mes.push_back({{"nom", m.nom}, {"valeur", m.valeur}, {"repere", m.repere}, {"rapport", std::round(m.rapport * 100) / 100}});
            e["a12h"]["mesures"] = mes;
            const std::string texte = Bilan12Texte(f, b);
            ctx.db.AddLesson("tiktok bilan", f.titre + " à 12 h", texte + (llm.empty() ? "" : " " + llm));
            {
                // Le skill tree : la règle tirée de l'échec va dans la compétence de sa cause ; le verdict compte pour les règles utilisées.
                const std::string c = b.cause;
                const std::string noeud = c == "accroche" ? "accroche_art" : c == "longueur" ? "relance_fin" : c == "sujet" || c == "interet" ? "idee"
                                        : c == "diffusion" ? "publication" : "analyse";
                if (b.verdict == "mauvaise" && !b.regle.empty()) ApprendreDansArbre(ctx, bridge, noeud, b.regle, "bilan 12 h", now);
                dire(NoterDansArbre(ctx, bridge, f.id, b.verdict, now));
                dire(JugeBilan12(ctx, bridge, f.id, b.verdict, now));
            }
            std::string suite;
            if (b.verdict == "mauvaise") {
                if (b.action == "refaire" && !refaits.contains(f.id)) {
                    // Je retente le même sujet autrement (une fois, jamais une vidéo déjà refaite).
                    nlohmann::json q = ReadJson(ctx.dataDir / L"a_refaire.json");
                    if (!q.is_array()) q = nlohmann::json::array();
                    bool dup = false;
                    for (const auto& x : q) dup |= x.value("id", std::string{}) == f.id;
                    if (!dup && q.size() < 6) {
                        q.push_back({{"id", f.id}, {"titre", f.titre}, {"sujet", f.sujet}, {"format", f.format}, {"cause", b.cause},
                                     {"consigne", b.regle + (llm.empty() ? "" : " " + llm)}});
                        WriteAtomic(ctx.dataDir / L"a_refaire.json", q.dump(1));
                        suite = " Je retente ce sujet autrement.";
                    }
                } else if (b.action == "sujet") {
                    ctx.db.SetProfile("content.sujetFaible." + f.sujet, std::to_string(now));
                    suite = " Je mets ce sujet de côté un moment.";
                }
                if (!b.regle.empty()) {
                    nlohmann::json& r = all["_regles"];
                    if (!r.is_array()) r = nlohmann::json::array();
                    bool dup = false;
                    for (const auto& x : r) dup |= x.is_string() && x.get<std::string>() == b.regle;
                    if (!dup) {
                        r.push_back(b.regle);
                        if (cfg.prudent) {  // à l'essai à partir de la vidéo suivante
                            nlohmann::json& es = all["_essais"];
                            if (!es.is_array()) es = nlohmann::json::array();
                            es.push_back({{"regle", b.regle}, {"cause", b.cause}, {"apres", f.id}});
                        }
                    }
                    while (r.size() > 6) r.erase(r.begin());
                }
            }
            dire(texte + suite);
            fait12.insert(f.id);
            changed = true;
        }
        // --- 3 jours : seulement celles déjà jugées à 12 h
        if (f.a3j.vues >= 0 && fait12.contains(f.id) && !fait3.contains(f.id) && all.contains(f.id) && all[f.id].contains("a12h")) {
            std::vector<Feedback> autres;
            for (const auto& x : fb)
                if (x.id != f.id) autres.push_back(x);
            const Bilan3 b = JugerA3j(f, all[f.id]["a12h"].value("verdict", std::string{}), RatioTroisJours(autres));
            if (!b.verdict.empty()) {
                all[f.id]["a3j"] = {{"verdict", b.verdict}, {"croissance", std::round(b.croissance * 10) / 10}, {"attendu", std::round(b.attendu * 10) / 10},
                                    {"texte", b.texte}, {"le", now}};
                ctx.db.AddLesson("tiktok bilan", f.titre + " à 3 jours", b.texte);
                if (b.verdict != "normale") dire("« " + f.titre + " » : " + b.texte);
            }
            fait3.insert(f.id);
            changed = true;
        }
    }
    if (changed) {
        WriteAtomic(file, all.dump(1));
        ctx.db.SetProfile("content.bilan12", JoinSet(fait12));
        ctx.db.SetProfile("content.bilan3", JoinSet(fait3));
    }
    return report;
}

// Les règles tirées de mes vidéos ratées, pour mes prochains scripts.
std::string BilanRegles(const fs::path& bridge) {
    const nlohmann::json all = ReadJson(bridge / L"bilans.json");
    std::string s;
    if (all.is_object() && all.contains("_regles") && all["_regles"].is_array())
        for (const auto& r : all["_regles"])
            if (r.is_string()) s += "- " + r.get<std::string>() + "\n";
    return s.empty() ? s : "Ce que mes vidéos ratées m'ont appris (chiffres à 12 h) :\n" + s;
}

}  // namespace

fs::path ContentBridgeDir(const CompanionConfig& cfg) {
    if (!cfg.contentBridge.empty()) return fs::path(log::Widen(cfg.contentBridge));
#if defined(_WIN32)
    PWSTR p = nullptr;
    fs::path videos;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_Videos, 0, nullptr, &p))) videos = p;
    CoTaskMemFree(p);
    if (!videos.empty()) return videos / L"Omnis Diffusion" / L"OMNIS";
#endif
    const char* home = std::getenv("HOME");
    return fs::path(home ? home : ".") / "Videos" / "Omnis Diffusion" / "OMNIS";
}

bool QueueContentTopic(const fs::path& dataDir, const std::string& topic) { return AppendTopic(dataDir / L"content_queue.txt", topic); }

std::string ContentStatus(const CompanionConfig& cfg) {
    const fs::path bridge = ContentBridgeDir(cfg);
    const auto fb = ReadFeedbackDir(bridge / L"retours");
    std::error_code ec;
    int proposals = 0;
    for (const auto& e : fs::directory_iterator(bridge / L"propositions", ec))
        if (e.path().extension() == ".json") ++proposals;
    if (!proposals && fb.empty()) return "J'ai encore rien proposé sur TikTok. Laisse-moi le PC une nuit, tu verras.";
    int ok = 0, fixed = 0, refused = 0, published = 0;
    for (const auto& f : fb) {
        ok += f.verdict == "ok";
        fixed += f.verdict == "corrige";
        refused += f.verdict == "refuse";
        published += f.publie;
    }
    std::string s = std::format("J'ai proposé {} vidéo{}. Claude en a gardé {} telles quelles, corrigé {}, refusé {}. {} publiée{}.", proposals,
                                proposals > 1 ? "s" : "", ok, fixed, refused, published, published > 1 ? "s" : "");
    if (const auto rules = CorrectionRules(fb, 1); !rules.empty()) s += " Ce qu'il me reproche le plus : " + rules[0];
    const auto [mv, mp] = ChannelAverages(fb);
    if (mv > 0) s += std::format(" En moyenne {} vues{}.", static_cast<long long>(mv), mp > 0 ? std::format(", regardées à {} %", static_cast<int>(mp)) : "");
    if (const auto lab = ReadJson(bridge / L"labo.json"); lab.contains("decouvertes") && lab["decouvertes"].is_array()) {
        const auto& d = lab["decouvertes"];
        const int n = lab.value("videos", 0);
        if (!d.empty() && d[0].is_string())
            s += " Ce que j'ai découvert : " + d[0].get<std::string>() + (d.size() > 1 ? std::format(" (et {} autre{})", d.size() - 1, d.size() > 2 ? "s" : "") : "");
        else if (n > 0) s += std::format(" Mon labo a {} vidéo{} en mémoire, pas encore de découverte sûre.", n, n > 1 ? "s" : "");
    }
    return s;
}

std::string ContentResume(const CompanionConfig& cfg) {
    if (!cfg.contentStudio) return {};
    const fs::path bridge = ContentBridgeDir(cfg);
    std::error_code ec;
    int proposals = 0, atelier = 0, published = 0;
    for (const auto& e : fs::directory_iterator(bridge / L"propositions", ec))
        if (e.path().extension() == ".json") ++proposals;
    for (const auto& e : fs::directory_iterator(bridge / L"atelier", ec))
        if (e.path().extension() == ".json") {
            const std::string etat = ReadJson(e.path()).value("etat", std::string{});
            atelier += etat == "omnis" || etat == "claude";
        }
    for (const auto& f : ReadFeedbackDir(bridge / L"retours")) published += f.publie;
    if (!proposals && !atelier && !published) return "aucune pour l'instant";
    std::string s = std::format("{} proposée{}", proposals, proposals > 1 ? "s" : "");
    if (atelier) s += std::format(" · {} à l'atelier", atelier);
    s += std::format(" · {} publiée{}", published, published > 1 ? "s" : "");
    return s;
}

bool ContentAtelierEnAttente(const CompanionConfig& cfg) {
    if (!cfg.contentStudio) return false;
    std::error_code ec;
    for (const auto& e : fs::directory_iterator(ContentBridgeDir(cfg) / L"atelier", ec))
        if (e.path().extension() == ".json" && ReadJson(e.path()).value("etat", std::string{}) == "omnis") return true;
    // une demande d'Omnis Diffusion à mon cerveau (réponse à un commentaire…) attend aussi
    for (const auto& e : fs::directory_iterator(ContentBridgeDir(cfg) / L"cerveau", ec))
        if (e.path().extension() == ".json" && ReadJson(e.path()).value("etat", std::string{}) == "attente") return true;
    return false;
}

std::string RunContentSession(ContentSessionContext& ctx, std::stop_token stop) {
    if (!ctx.cfg.contentStudio) return {};
    const fs::path bridge = ContentBridgeDir(ctx.cfg), props = bridge / L"propositions", rets = bridge / L"retours", audio = bridge / L"audio";
    std::error_code ec;
    for (const auto& d : {props, rets, audio, bridge / L"atelier", bridge / L"cerveau"}) fs::create_directories(d, ec);
    const TikTokTraining training = LoadTraining(ctx.assetsDir / L"persona" / L"tiktok.json");
    if (training.formats.empty()) {
        log::Info("ContentStudio: entraînement TikTok illisible (assets/persona/tiktok.json)");
        return {};
    }
    const long long now = Now();
    std::mt19937 rng(static_cast<std::uint32_t>(now));
    std::string report;

    // 1) Retours d'Omnis Diffusion -> leçons. Clé « id:verdict:publié:vues » : un retour mis à jour (chiffres) se relit.
    const auto fb = ReadFeedbackDir(rets);
    auto learned = SplitSet(ctx.db.GetProfile("content.learned").value_or(""));
    int newLessons = 0;
    for (const auto& f : fb) {
        if (f.verdict == "en-attente") continue;
        const std::string key = f.id + ":" + f.verdict + ":" + (f.publie ? "1" : "0") + ":" + std::to_string(static_cast<long long>(std::max(0.0, f.vues) / 100)) + ":" + std::to_string(f.conseils.size());
        if (learned.contains(key)) continue;
        const std::string fiche = FeedbackFiche(f);
        ctx.db.AddLesson("tiktok " + f.format, f.titre, fiche);
        if (!f.lecon.empty()) ApprendreDansArbre(ctx, bridge, "ecriture", f.lecon, "retour d'Omnis Diffusion", now);
        learned.insert(key);
        ++newLessons;
    }
    ctx.db.SetProfile("content.learned", JoinSet(learned));
    if (newLessons) report = std::format("J'ai lu {} retour{} sur mes TikTok.", newLessons, newLessons > 1 ? "s" : "");

    // 1b) Le labo : chaque vidéo est une expérience (accroche, fin, durée, heure, légende, hashtags, ouverture, source).
    // Une régression sur toutes mes vidéos publiées dit ce qui fait vraiment des vues SUR MA chaîne ; le web ne donne
    // qu'un petit avantage de départ. Une découverte sûre à 85 % devient une leçon (et je t'en parle).
    const LabConfig lab = LoadLab(ctx.assetsDir / L"persona" / L"tiktok.json");
    // Le labo raisonne sur le compte en cours ; les anciens comptes ne donnent qu'un avantage de départ (héritage).
    const std::string compte = CurrentAccount(fb);
    const auto mine = AccountFeedback(fb, compte), others = AccountFeedback(fb, compte, false);
    const LabBumps savoirWeb = ReadBumps(ReadJson(ctx.dataDir / L"labo_savoir.json"));
    const LabBelief belief = lab.heritage > 0 ? BuildBelief(lab, mine, savoirWeb, others)
                                              : BuildBelief(lab, mine, MergeBumps(savoirWeb, others.empty() ? LabBumps{} : Heritage(lab, BuildBelief(lab, others, savoirWeb))));
    const AccountVerdict verdict = lab.Empty() ? AccountVerdict{} : JudgeAccount(lab, mine);
    if (verdict.abandon && ctx.db.GetProfile("content.abandon").value_or("-") != compte) {
        // Créer un compte TikTok demande un humain (numéro, conditions) : OMNIS le conseille, toi tu décides.
        ctx.db.SetProfile("content.abandon", compte);
        ctx.db.AddLesson("tiktok compte", "repartir sur un nouveau compte", verdict.raison);
        report += (report.empty() ? "" : " ") + std::string("Je pense qu'il faut repartir sur un nouveau compte TikTok : ") + verdict.raison +
                  ". Crée-en un et connecte-le dans Omnis Diffusion, je garderai ce que j'ai appris.";
    }
    if (!lab.Empty()) {
        auto known = SplitSet(ctx.db.GetProfile("content.decouvertes").value_or(""));
        std::string news;
        for (const auto& d : Discoveries(lab, belief)) {
            const std::string key = d.lever + "=" + d.arm + (d.aEviter ? "-" : "+");
            if (known.contains(key)) continue;
            known.insert(key);
            ctx.db.AddLesson("tiktok labo", d.lever + " " + d.arm, d.texte);
            {
                const std::string& l = d.lever;
                const std::string noeud = l == "accroche" ? "accroche_art" : l == "fin" ? "relance_fin" : l == "duree" ? "formats_courts" : l == "bruitages" ? "bruitages"
                                        : l == "source" ? "idee" : "publication";
                ApprendreDansArbre(ctx, bridge, noeud, d.texte, "labo", now);
            }
            if (news.empty()) news = d.texte;
        }
        ctx.db.SetProfile("content.decouvertes", JoinSet(known));
        if (!news.empty()) report += (report.empty() ? "" : " ") + std::string("J'ai découvert un truc sur ma chaîne : ") + news;
        nlohmann::json rep = LabReport(lab, belief);
        const nlohmann::json sv = ReadJson(ctx.dataDir / L"labo_savoir.json"), tr = ReadJson(ctx.dataDir / L"tendances.json");
        rep["savoir"] = sv.value("constats", nlohmann::json::array());
        rep["tendances"] = tr.value("sujets", nlohmann::json::array());
        rep["compte"] = {{"id", compte}, {"videos", verdict.videos}, {"vuesMediane", std::round(verdict.recent)}, {"abandon", verdict.abandon}, {"raison", verdict.raison},
                         {"heritage", !others.empty()}};
        WriteAtomic(bridge / L"labo.json", rep.dump(1));
    }

    // 1b bis) Le bilan de mes vidéos publiées : 12 h, puis 3 jours.
    if (std::string bl = RunBilans(ctx, bridge, fb, mine, now, stop); !bl.empty()) report += (report.empty() ? "" : " ") + bl;

    // 1c) L'atelier passe avant tout : finir les vidéos en cours compte plus que d'en commencer d'autres.
    if (std::string at = RunAtelier(ctx, bridge, stop); !at.empty()) report += (report.empty() ? "" : " ") + at;
    if (std::string cv = RunCerveau(ctx, bridge, stop); !cv.empty()) report += (report.empty() ? "" : " ") + cv;
    if (stop.stop_requested()) return report;
    std::string rappel;
    const VeilleResume veille = ReadVeille(ctx, bridge, training, now, rappel);
    if (!rappel.empty()) report += (report.empty() ? "" : " ") + rappel;
    if (const std::string ex = RunExemples(ctx, bridge, training, mine, now); !ex.empty()) report += (report.empty() ? "" : " ") + ex;

    // Quotas : contentPerDay par 24 h, 4 en attente de relecture au plus.
    std::vector<long long> made;
    for (const auto& x : SplitSet(ctx.db.GetProfile("content.made").value_or("")))
        if (const long long t = std::atoll(x.c_str()); now - t < 86400) made.push_back(t);
    std::set<std::string> answered;
    for (const auto& f : fb) answered.insert(f.id);
    int pending = 0;
    for (const auto& e : fs::directory_iterator(props, ec))
        if (e.path().extension() == ".json" && !answered.contains(e.path().stem().string())) ++pending;
    if (static_cast<int>(made.size()) >= ctx.cfg.contentPerDay || pending >= 4) {
        log::Info("ContentStudio: quota atteint ({} aujourd'hui, {} en attente)", made.size(), pending);
        return report;
    }
    const bool web = ctx.cfg.contentWeb || WebSurf::Allowed(ctx.db);
    if (web && !lab.Empty()) {
        ScoutKnowledge(ctx, training, lab, now, stop);
        ScoutTrends(ctx, training, now, stop);
    }

    // 2) Accroches des autres : une vidéo courte publique par séance (forme gardée, jamais la vidéo).
    HookStore hooks(ctx.dataDir / L"tiktok_hooks.json");
    if (web && ctx.videos && !training.videos.empty() && !stop.stop_requested()) {
        const int idx = std::atoi(ctx.db.GetProfile("content.hookIdx").value_or("0").c_str());
        ctx.db.SetProfile("content.hookIdx", std::to_string(idx + 1));
        const std::string q = training.videos[static_cast<std::size_t>(idx) % training.videos.size()];
        std::vector<std::string> urls;
        if (q.rfind("site:", 0) == 0) urls = ctx.surf.FindSocialVideos(q);
        else
            for (const auto& v : ctx.videos->Search(q, 4)) urls.push_back(v.url);
        for (const auto& url : urls) {
            if (hooks.Seen(url) || stop.stop_requested()) continue;
            std::string title, transcript, comments, err;
            if (!ctx.videos->Fetch(url, title, transcript, comments, err) || transcript.size() < 40) {
                hooks.Add(url, {});
                continue;
            }
            GenerateOptions o;
            o.maxTokens = 220;
            o.temperature = 0.3f;
            o.grammar = kHookGrammar;
            o.stop = stop;
            const auto out = ctx.brain.Generate({{"system", "Tu étudies comment les créateurs TikTok captent l'attention dès la première seconde."},
                                                 {"user", HookPrompt(title, transcript, comments)}},
                                                o);
            const HookLesson h = ParseHook(out.value_or(""));
            hooks.Add(url, h);
            log::Info("ContentStudio: accroche étudiée ({}) : {}", h.useful ? "gardée" : "rien", h.accroche);
            break;
        }
    }

    // 3) Quoi faire : ta demande d'abord (toujours), sinon le labo choisit l'expérience et sa source :
    // la banque (pondérée par ce qui marche), un sujet chaud de la veille, ou une demande du public.
    const auto weights = FormatWeights(training, fb);
    auto sujetsW = lab.sujets ? SujetWeights(training, fb) : std::map<std::string, double>{};
    // Un sujet qui n'a pas intéressé (bilan à 12 h) sort 3 fois moins pendant 10 jours.
    for (const auto& i : training.idees)
        if (const long long t = std::atoll(ctx.db.GetProfile("content.sujetFaible." + i.sujet).value_or("0").c_str()); t > 0 && now - t < 10 * 86400)
            sujetsW[i.sujet] = (sujetsW.contains(i.sujet) ? sujetsW[i.sujet] : 1.0) / 3;
    // remakes : ses idées qui ont cartonné reviennent plus souvent aux tours suivants de la banque
    const auto ideesW = lab.sujets ? IdeeWeights(training, fb) : std::map<std::string, double>{};
    auto used = SplitSet(ctx.db.GetProfile("content.used").value_or(""));
    // Idées demandées en commentaire (relevées par Omnis Diffusion dans pont/demandes.txt) : filtrées, 3 max par séance.
    if (std::string d = ReadAll(bridge / L"demandes.txt"); !d.empty()) {
        WriteAtomic(bridge / L"demandes.txt", "");
        int n = 0;
        for (size_t a = 0; a < d.size() && n < 3;) {
            const size_t e = std::min(d.find('\n', a), d.size());
            if (AppendTopic(ctx.dataDir / L"demandes_public.txt", d.substr(a, e - a))) ++n;
            a = e + 1;
        }
    }
    // La vidéo coupée à la séance d'avant (tu as touché au PC) : on la reprend là où elle en était.
    const fs::path enCours = ctx.dataDir / L"studio_en_cours.json";
    studio::Reprise rp = studio::Lire(enCours, now);
    if (rp.ok) {
        studio::Ecrire(enCours, rp);  // une reprise de plus (3 au plus)
        log::Info("ContentStudio: reprise de la vidéo en cours ({}, reprise {}){}", rp.format, rp.reprises, rp.scriptBrut.empty() ? "" : ", script déjà écrit");
    } else
        studio::Effacer(enCours);
    std::string freeTopic = rp.ok ? rp.sujetLibre : PopLine(ctx.dataDir / L"content_queue.txt");
    const bool yours = rp.ok ? rp.source == "toi" : !freeTopic.empty();
    const fs::path trendFile = ctx.dataDir / L"tendances.json";
    nlohmann::json trends = ReadJson(trendFile);
    std::string freshTrend;
    for (const auto& x : trends.value("sujets", nlohmann::json::array()))
        if (!x.value("vu", false)) {
            freshTrend = x.value("sujet", std::string{});
            break;
        }
    const bool publicAsk = !ReadAll(ctx.dataDir / L"demandes_public.txt").empty();
    const auto ideeParId = [&](const std::string& id) -> const IdeaCard* {
        for (const auto& i : training.idees)
            if (i.id == id) return &i;
        return nullptr;
    };
    const IdeaCard* probe = rp.ok ? ideeParId(rp.ideeId) : yours ? nullptr : PickIdea(training, weights, used, rng(), sujetsW, ideesW);
    if (!rp.ok && !yours && !probe && !training.idees.empty()) {  // banque épuisée : nouveau tour
        used = RecycleUsed(training, fb);
        probe = PickIdea(training, weights, used, rng(), sujetsW, ideesW);
        log::Info("ContentStudio: banque d'idées épuisée, nouveau tour ({} idées récentes mises de côté)", used.size());
    }
    // « Partie 2 » : une vidéo récente de ce compte qui a cartonné peut avoir une suite (2 au plus).
    std::map<std::string, int> suites;
    for (const auto& x : SplitSet(ctx.db.GetProfile("content.suites").value_or("")))
        if (const auto eq = x.rfind('='); eq != std::string::npos) suites[x.substr(0, eq)] = std::atoi(x.c_str() + eq + 1);
    const Feedback* carton = nullptr;
    if (rp.ok) {
        for (const auto& f : mine)
            if (!rp.cartonId.empty() && f.id == rp.cartonId) carton = &f;
    } else if (!lab.Empty() && !yours)
        carton = FindCarton(lab, mine, suites);
    const auto allowed = [&](const std::string& l, const std::string& a) {
        if (l != "source") return true;
        if (yours) return false;  // ta demande : pas d'expérience sur la source
        if (a == "suite") return carton != nullptr;
        return a == "demande" ? publicAsk : a == "tendance" ? !freshTrend.empty() : probe != nullptr;
    };
    LabChoice choice;
    if (rp.ok) {
        for (const auto& [k, v] : rp.choix.items())
            if (v.is_string()) choice[k] = v.get<std::string>();
    } else if (!lab.Empty())
        choice = ChooseArms(lab, belief, static_cast<std::uint32_t>(rng()), allowed, lab.explore * LabExploreFacteur(lab, mine), LabPartsRecentes(lab, mine));
    // Ma partie test : un exemple parfait attend d'être testé. Sa recette remplace l'expérience du labo (qui mesure quand
    // même ce qu'elle donne). Jamais pour ta demande, ni pour une séance reprise.
    nlohmann::json chantier = !yours && !rp.ok ? ChantierEnCours(ctx) : nlohmann::json(nullptr);
    if (chantier.is_object())
        for (const auto& [l, a] : chantier["fiche"].value("recette", nlohmann::json::object()).items())
            if (const LabLever* L = lab.Lever(l); L && a.is_string() && L->Arm(a.get<std::string>()) && allowed(l, a.get<std::string>())) choice[l] = a.get<std::string>();
    // Une vidéo ratée à retenter (bilan à 12 h) passe une fois sur deux avant le reste (jamais avant ta demande).
    nlohmann::json aRefaire = ReadJson(ctx.dataDir / L"a_refaire.json");
    nlohmann::json refait;
    if (rp.ok) {
        refait = rp.refait;
        if (!refait.is_null() && aRefaire.is_array())
            for (std::size_t k = 0; k < aRefaire.size(); ++k)
                if (aRefaire[k].value("id", std::string{}) == refait.value("id", std::string{})) {
                    aRefaire.erase(aRefaire.begin() + static_cast<std::ptrdiff_t>(k));
                    break;
                }
    } else if (!yours && aRefaire.is_array() && !aRefaire.empty() && (rng() % 2 == 0 || !probe)) {
        refait = aRefaire[0];
        aRefaire.erase(aRefaire.begin());
        choice.erase("source");  // ce n'est pas une expérience du labo sur la source
    }
    const std::string source = rp.ok ? rp.source : yours ? "toi" : !refait.is_null() ? "refaire" : choice.contains("source") ? choice["source"] : "banque";
    const IdeaCard* idea = nullptr;
    std::string format;
    if (source == "refaire") {
        freeTopic = "nouvelle version de ma vidéo « " + refait.value("titre", std::string{}) + " » (" + refait.value("sujet", std::string{}) +
                    "), qui a raté à 12 h. Même sujet, autre approche. " + refait.value("consigne", std::string{});
        format = refait.value("format", std::string{});
    } else if (source == "suite" && carton) {
        freeTopic = std::format("partie 2 de ma vidéo « {} » ({}), qui a fait {} vues : rappelle la partie 1 en une phrase, puis va plus loin "
                                "(ne refais pas la même vidéo)",
                                carton->titre, carton->sujet, static_cast<long long>(carton->vues));
        format = carton->format;
    } else if (rp.ok && (source == "demande" || source == "tendance")) {
        // sujet déjà tiré à la séance d'avant (freeTopic)
    } else if (source == "demande") freeTopic = PopLine(ctx.dataDir / L"demandes_public.txt");
    else if (source == "tendance") {
        freeTopic = freshTrend;
        for (auto& x : trends["sujets"])
            if (x.value("sujet", std::string{}) == freshTrend) x["vu"] = true;
        WriteAtomic(trendFile, trends.dump(1));
    } else if (!yours)
        idea = probe;
    if (!idea && freeTopic.empty()) {
        // Banque épuisée : un sujet frais tiré des recherches (actu des logiciels, du jeu, tendances).
        if (training.web.empty()) return report;
        freeTopic = training.web[rng() % training.web.size()];
    }
    if (idea) format = idea->format;
    if (rp.ok) format = rp.format;
    if (format.empty()) format = FormatForTopic(training, freeTopic, weights, rng());  // sujet libre : le format des idées voisines
    const FormatSpec* spec = training.Format(format);
    if (!spec) {
        studio::Effacer(enCours);
        return report;
    }

    // 4) Faits : vérifiés sur le web quand ils dépendent d'une version (jamais pour un troll ou une histoire).
    std::string research;
    const bool needsFacts = format != "troll" && format != "histoire" && format != "pov" && (!idea || idea->verif != "stable");
    if (rp.ok && !rp.recherche.empty()) research = rp.recherche;  // déjà vérifié à la séance d'avant
    else if (needsFacts && web && !stop.stop_requested()) {
        const std::string q = idea ? idea->sujet + " " + idea->titre : source == "suite" && carton ? carton->sujet + " " + carton->titre : freeTopic;
        research = ctx.surf.Research(q, 2, ctx.pagesLeft);
        log::Info("ContentStudio: recherche « {} » -> {} caractères", q, research.size());
    }
    if (needsFacts && research.empty() && idea && idea->verif == "patch") {
        log::Info("ContentStudio: « {} » dépend du patch et rien n'a été vérifié : idée reportée", idea->titre);
        if (!stop.stop_requested()) studio::Effacer(enCours);
        return report;  // pas de chiffre de patch inventé : on retentera avec le web
    }

    // 5) Script : écrit, contrôlé, réécrit (3 essais), le meilleur gardé. Durée visée : ce que le public regarde le mieux.
    const double target = lab.Empty() || !choice.contains("duree") ? TargetSeconds(*spec, fb) : LabTargetSeconds(choice, *spec);
    // Point de reprise : idée, sujet, format, faits vérifiés et expérience du labo sont gardés.
    rp.source = source;
    rp.ideeId = idea ? idea->id : std::string{};
    rp.sujetLibre = freeTopic;
    rp.format = format;
    rp.recherche = research;
    rp.cartonId = carton ? carton->id : std::string{};
    rp.choix = nlohmann::json::object();
    for (const auto& [k, v] : choice) rp.choix[k] = v;
    rp.refait = refait;
    rp.cible = target;
    if (!rp.debut) rp.debut = now;
    studio::Ecrire(enCours, rp);
    // L'arborescence décide d'abord (planning, accroche, son, visuels, style, montage, publication) : le petit modèle
    // écrit en suivant ces décisions au lieu de tout réinventer. Ses trous partent chez Claude par le pont.
    std::string ditArbre;
    const ArbreSession arbreS = ArbreDeSeance(ctx, bridge, now, ditArbre);
    const Arbre& arbre = arbreS.a;
    if (!ditArbre.empty()) report += (report.empty() ? "" : " ") + ditArbre;
    ArbreFaits faitsSeance = FaitsSeance(mine, bridge, format, source, pending, static_cast<int>(made.size()), now);
    if (!lab.Empty())  // ce que le labo a prouvé sur MA chaîne devient un fait que l'arbre lit (labo_accroche = chiffre…)
        for (const auto& d : Discoveries(lab, belief)) faitsSeance["labo_" + d.lever + (d.aEviter ? "_eviter" : "")] = d.arm;
    const bool jugeOmnis = ctx.cfg.contentJuge != "claude";
    nlohmann::json jugeMem = LireJuge(ctx);
    JugeMemoireComplete(jugeMem);
    const JugeContexte cxJuge = ContexteJuge(ctx, bridge, mine, jugeMem);
    const std::string sujetJuge = idea ? idea->sujet : freeTopic;
    std::string system = ScriptSystem(training, *spec);
    if (chantier.is_object()) system += "\n\n" + ConsigneChantier(chantier["fiche"]);
    if (!arbre.Empty()) {
        const ArbreParcours avant = Parcourir(arbre, faitsSeance);
        system += "\n\nCe que ton arbre vidéo a décidé pour cette vidéo (suis-le) :\n" + ParcoursTexte(avant);
        const std::string savoir = ArbreSavoirDuParcours(arbre, avant, {"sujet", "format", "accroche", "script", "son"}, 1800);
        if (!savoir.empty()) system += "\nCe que tu sais (ton skill tree, ce que tu as appris d'abord) :\n" + savoir;
    }
    const std::string prompt = ScriptPrompt(idea, freeTopic, research, CorrectionRules(fb), PerformanceNotes(fb) + BilanRegles(bridge), hooks.Sample(4, rng()),
                                            [&] {
                                                auto a = training.accroches;
                                                std::ranges::shuffle(a, rng);
                                                if (a.size() > 4) a.resize(4);
                                                // deux accroches entendues par la veille sur des vidéos qui marchent (la forme, pas les mots)
                                                for (std::size_t k = 0; k < veille.accroches.size() && k < 2; ++k)
                                                    a.push_back("(vue sur TikTok, à ne pas copier) " + veille.accroches[k]);
                                                return a;
                                            }(),
                                            target, LabConsignes(lab, choice, true));
    GenerateOptions o;
    o.maxTokens = 900;
    o.temperature = 0.85f;
    o.grammar = kScriptGrammar;
    o.stop = stop;
    Script best;
    std::vector<std::string> bestProblems;
    std::string last;
    if (rp.ok && !rp.scriptBrut.empty())  // le meilleur script de la séance coupée : on repart de lui
        if (Script s = ParseScript(rp.scriptBrut); !s.Empty()) {
            best = std::move(s);
            bestProblems = rp.problemes;
            last = rp.scriptBrut;
        }
    // Chantier : trois versions, toutes jugées (mon juge + fidélité à la recette), la meilleure seule peut sortir.
    std::vector<EssaiChantier> essais;
    double bestEssai = -1;
    for (int attempt = best.Empty() ? 0 : 1; attempt < 3 && !stop.stop_requested() && (best.Empty() || !bestProblems.empty() || chantier.is_object()); ++attempt) {
        std::vector<ChatTurn> msgs{{"system", system}, {"user", prompt}};
        if (attempt > 0 && !last.empty()) {
            msgs.push_back({"assistant", last});
            msgs.push_back({"user", FixPrompt(last, bestProblems)});
            o.temperature = 0.6f;
        }
        const auto out = ctx.brain.Generate(msgs, o);
        if (!out) continue;
        Script s = ParseScript(*out);
        if (s.Empty()) continue;
        auto problems = CheckScript(s, *spec, target);
        if (jugeOmnis) {
            // Mon juge relit le script : ses corrections les plus coûteuses repartent avec la réécriture.
            const JugeAvis av = Juger(JugeDeScript(s, format, sujetJuge, target, 0), cxJuge, jugeMem);
            if (av.p < 0.62)
                for (std::size_t k = 0; k < av.corrections.size() && k < 3; ++k)
                    problems.push_back(std::format("Mon juge ({:.1f}/10) : {}", av.note, av.corrections[k]));
        }
        double essai = -1;
        if (chantier.is_object()) {
            const JugeAvis av = Juger(JugeDeScript(s, format, sujetJuge, target, 0), cxJuge, jugeMem);
            const EssaiChantier e = JugerEssai(chantier["fiche"], s.accroche.empty() ? s.lignes.front().voix : s.accroche, s.lignes.back().voix, EstimateSeconds(s), av.p);
            essais.push_back(e);
            essai = e.score;
            for (const auto& x : e.ecarts) problems.push_back("Recette de l'exemple : " + x);
            log::Info("ContentStudio: chantier, version {} : juge {:.1f}/10, fidélité {:.0f} %, score {:.2f}", attempt + 1, av.note, e.fidelite * 100, e.score);
        }
        log::Info("ContentStudio: essai {} -> {} problème(s)", attempt + 1, problems.size());
        if (best.Empty() || (chantier.is_object() ? essai > bestEssai : problems.size() < bestProblems.size())) {
            bestEssai = essai;
            best = std::move(s);
            bestProblems = problems;
            last = *out;
            rp.scriptBrut = last;  // point de reprise : le meilleur script jusqu'ici
            rp.problemes = bestProblems;
            studio::Ecrire(enCours, rp);
        }
        if (bestProblems.empty() && !chantier.is_object()) break;
    }
    if (best.Empty()) {
        if (!stop.stop_requested()) studio::Effacer(enCours);
        return report;
    }
    if (stop.stop_requested()) return report;  // coupé : reprise à la prochaine séance
    for (const auto& p : bestProblems)
        if (p.rfind("Ligne rouge", 0) == 0) {
            log::Info("ContentStudio: script abandonné : {}", p);
            studio::Effacer(enCours);
            return report;
        }

    // 5a) Chantier : rien ne sort si aucune version ne passe le test ; ce que les versions m'apprennent va dans mon arbre.
    if (chantier.is_object()) {
        chantier["tests"] = nlohmann::json::array();
        for (const auto& e : essais)
            chantier["tests"].push_back({{"juge", std::round(e.juge * 100) / 100}, {"fidelite", std::round(e.fidelite * 100) / 100}, {"score", std::round(e.score * 100) / 100},
                                         {"ecarts", e.ecarts}});
        if (const std::string l = LeconEssais(chantier["fiche"], essais); !l.empty()) {
            ApprendreDansArbre(ctx, bridge, "analyse", l, "test d'un exemple", now);
            ctx.db.AddLesson("tiktok exemple", "test d'une recette", l);
        }
        if (bestEssai < kSeuilChantier) {
            chantier["etat"] = "echec", chantier["ferme"] = now;
            MajChantier(ctx, chantier);
            report += (report.empty() ? "" : " ") + std::format("J'ai testé {} versions d'après un exemple qui a percé : aucune n'est assez bonne ({:.2f} au mieux), rien ne sort.",
                                                                 essais.size(), std::max(0.0, bestEssai));
            studio::Effacer(enCours);
            return report;
        }
    }

    // 5b) Mon juge décide seul : sous son seuil, la vidéo ne part pas (l'idée est marquée faite, pour ne pas y revenir en boucle).
    if (jugeOmnis) {
        const JugeAvis av = Juger(JugeDeScript(best, format, sujetJuge, target, 0), cxJuge, jugeMem);
        if (av.p < JugeSeuil(jugeMem)) {
            log::Info("ContentStudio: mon juge rejette « {} » ({}/10) : {}", best.titre, av.note, av.raisonnement);
            report += (report.empty() ? "" : " ") + std::format("J'ai jeté « {} » : mon juge lui donnait {:.1f}/10.", best.titre, av.note);
            if (idea) {
                used.insert(idea->id);
                ctx.db.SetProfile("content.used", JoinSet(used));
            }
            studio::Effacer(enCours);
            return report;
        }
    }

    // 6) Voix-off.
    const std::string id = ProposalId(now, format, static_cast<std::uint32_t>(rng()));
    ProposalInfo info;
    info.id = id;
    info.format = format;
    info.sujet = idea ? idea->sujet : freeTopic;
    info.ideeId = idea ? idea->id : std::string{};
    info.cree = now;
    info.sources = SourcesOf(research);
    const auto [voiceName, voiceDir] = PickVoice(ctx, format);
    if (RecordVoiceOver(ctx, voiceDir, format, best, audio / (id + ".wav"), info.duree, stop)) {
        info.voix = voiceName;
        info.audio = id + ".wav";
    } else {
        if (stop.stop_requested()) return report;
        EstimateTimings(best, info.duree);
    }

    // 7) Proposition (les problèmes restants voyagent avec : Claude sait quoi regarder en premier).
    nlohmann::json j = ProposalJson(info, best);
    j["aVerifier"] = bestProblems;
    if (chantier.is_object()) {  // elle sort d'un chantier : on saura d'où vient la recette, et comment elle a été testée
        const auto& f = chantier["fiche"];
        j["exemple"] = {{"cle", f.value("cle", std::string{})}, {"url", f.value("url", std::string{})}, {"auteur", f.value("auteur", std::string{})},
                        {"recette", f.value("recette", nlohmann::json::object())}, {"pourquoi", f.value("pourquoi", nlohmann::json::array())}, {"tests", chantier["tests"]}};
        chantier["etat"] = "sorti", chantier["id"] = id, chantier["sorti_le"] = now;
        MajChantier(ctx, chantier);
        report += (report.empty() ? "" : " ") + std::format("« {} » sort d'un chantier : testée en {} versions, la meilleure retenue.", best.titre, essais.size());
    }
    if (jugeOmnis) {
        // Mon avis, avec la vraie durée de ma voix : il voyage avec la vidéo, et Omnis Diffusion ne demande plus à Claude.
        const JugeAvis av = Juger(JugeDeScript(best, format, sujetJuge, target, info.duree), cxJuge, jugeMem);
        j["juge"] = JugeAvisJson(av);
        j["autonome"] = true;
        JugeNoterPrediction(jugeMem, id, av, now);
        GarderJuge(ctx, jugeMem);
    }
    if (!choice.empty()) {
        // L'expérience voyage avec la vidéo : Omnis Diffusion applique sa part (les leviers « diffusion » du JSON :
        // heure, légende, hashtags, ouverture, bruitages…) et la recopie dans le retour, pour que je sache quoi a donné quoi.
        j["experience"] = choice;
        j["cible"] = std::round(target);
        nlohmann::json dif = {{"source", source}};
        for (const auto& L : lab.leviers)
            if (L.qui == "diffusion" && choice.contains(L.id))
                if (const LabArm* a = L.Arm(choice[L.id])) dif[L.id] = {{"bras", a->id}, {"consigne", a->consigne}};
        j["diffusion"] = dif;
    }
    // Raid de haine récent, ou vidéo qui vient de percer : commentaires fermés sur celle-ci (Omnis Diffusion le fait sur TikTok).
    if (const std::string pq = lab.Empty() ? std::string{} : LabProteger(lab, mine); !pq.empty()) j["commentaires"] = {{"fermes", true}, {"pourquoi", pq}};
    if (!refait.is_null()) j["refait"] = refait.value("id", std::string{});
    if (!arbre.Empty()) {
        // Parcours complet avec la vidéo réelle (durée, lignes, voix) : il voyage avec la proposition.
        ArbreFaits f = faitsSeance;
        f["duree"] = std::to_string(static_cast<int>(std::lround(info.duree)));
        f["nb_lignes"] = std::to_string(best.lignes.size());
        if (!info.voix.empty()) f["voix"] = info.voix;
        if (!best.besoin.empty()) f["besoin"] = "tournage";
        const ArbreParcours apres = Parcourir(arbre, f);
        j["arbre"] = ParcoursJson(apres);
        if (jugeOmnis) {
            // Mes visuels, écrits par moi : seulement si mon arbre a décidé des images générées pour cette vidéo.
            const auto ia = apres.faits.find("ia_visuels");
            if (ia != apres.faits.end() && ia->second == "oui") {
                // un clip si je sais en faire un (générateur du PC avec workflow vidéo) ou en trouver un (vidéos Pexels)
                const auto gl = f.find("generateur_local");
                const int nClips = (gl != f.end() && gl->second == "clips") || f.contains("videos_internet") ? 1 : 0;
                const std::string savoirV = ArbreSavoirDuParcours(arbre, apres, {"visuels"}, 1400);
                GenerateOptions ov;
                ov.maxTokens = 1800;
                ov.temperature = 0.6f;
                ov.grammar = kVisuelsGrammar;
                ov.stop = stop;
                const auto v = EcrireVisuels(best, format, 3, nClips, "omnis", savoirV, [&](const std::string& sys, const std::string& user) {
                    if (stop.stop_requested()) return std::string{};
                    return ctx.brain.Generate({{"system", sys}, {"user", user}}, ov).value_or(std::string{});
                });
                if (!v.empty()) {
                    j["visuels"] = VisuelsJson(v);
                    int gabarits = 0;
                    for (const auto& x : v) gabarits += x.origine == "gabarit";
                    log::Info("ContentStudio: {} visuel(s) écrits par moi ({} de secours)", v.size(), gabarits);
                    if (gabarits)  // mon skill tree le retient : la prochaine fois, je sais ce qui manquait
                        ApprendreDansArbre(ctx, bridge, "prompt_image", "Mes prompts ratent parfois le contrôle : suivre le gabarit point par point (plan et angle, chaque lumière, style recopié mot pour mot, « No text… » à la fin).", "visuels", now);
                }
            }
        }
        ArbreParcours reste = apres;
        if (jugeOmnis && !apres.trous.empty()) {
            // Autonome : je comble mes trous moi-même, par analogie ; mes vidéos diront si j'ai eu raison.
            ArbreSession s2 = ChargerArbre(ctx);
            reste.trous.clear();
            int combles = 0;
            for (const auto& t : apres.trous)
                if (ArbreCombler(s2.a, s2.m, t, now).empty()) ++combles;
                else reste.trous.push_back(t);
            if (combles) {
                GarderArbre(s2, bridge);
                report += (report.empty() ? "" : " ") + std::format("J'ai complété seul mon arbre vidéo ({} règle{} à l'essai).", combles, combles > 1 ? "s" : "");
            }
        }
        DeposerTrous(bridge, reste, now);  // ce que je n'ai pas su combler seul reste visible (Claude peut aider s'il est réglé)
    }
    if (!WriteAtomic(props / (id + ".json"), j.dump(1))) return report;
    studio::Effacer(enCours);  // la vidéo est partie chez Omnis Diffusion
    if (!refait.is_null()) {
        // La nouvelle version et l'originale ne seront plus retentées.
        auto rf = SplitSet(ctx.db.GetProfile("content.refaits").value_or(""));
        rf.insert(id), rf.insert(refait.value("id", std::string{}));
        ctx.db.SetProfile("content.refaits", JoinSet(rf));
        WriteAtomic(ctx.dataDir / L"a_refaire.json", aRefaire.dump(1));
    }
    if (idea) used.insert(idea->id);
    ctx.db.SetProfile("content.used", JoinSet(used));
    if (source == "suite" && carton) {
        ++suites[carton->id];
        std::set<std::string> sv;
        for (const auto& [k, v] : suites) sv.insert(k + "=" + std::to_string(v));
        ctx.db.SetProfile("content.suites", JoinSet(sv));
    }
    made.push_back(now);
    std::set<std::string> madeSet;
    for (long long t : made) madeSet.insert(std::to_string(t));
    ctx.db.SetProfile("content.made", JoinSet(madeSet));
    log::Info("ContentStudio: proposition {} ({}, {:.1f} s, voix {})", id, format, info.duree, info.voix.empty() ? "aucune" : info.voix);
    report += (report.empty() ? "" : " ") + std::string("J'ai préparé un TikTok : « ") + best.titre + " ». Il attend la relecture d'Omnis Diffusion.";
    return report;
}

}  // namespace companion
