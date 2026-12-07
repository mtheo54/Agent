#include "modules/ContentStudio.hpp"

#include "audio/NeuralVoice.hpp"
#include "core/LocalBrain.hpp"
#include "core/Log.hpp"
#include "core/MemoryDB.hpp"
#include "modules/ContentPlan.hpp"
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

bool QueueContentTopic(const fs::path& dataDir, const std::string& topic) {
    std::string t = content_detail::Trim(topic);
    if (t.size() < 3 || t.size() > 200 || !CrossesLine(t, {}).empty()) return false;
    for (auto& c : t)
        if (c == '\n' || c == '\r') c = ' ';
    std::ofstream(dataDir / L"content_queue.txt", std::ios::app | std::ios::binary) << t << "\n";
    return true;
}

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
    return s;
}

std::string RunContentSession(ContentSessionContext& ctx, std::stop_token stop) {
    if (!ctx.cfg.contentStudio) return {};
    const fs::path bridge = ContentBridgeDir(ctx.cfg), props = bridge / L"propositions", rets = bridge / L"retours", audio = bridge / L"audio";
    std::error_code ec;
    for (const auto& d : {props, rets, audio}) fs::create_directories(d, ec);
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
        const std::string key = f.id + ":" + f.verdict + ":" + (f.publie ? "1" : "0") + ":" + std::to_string(static_cast<long long>(std::max(0.0, f.vues) / 100));
        if (learned.contains(key)) continue;
        std::string fiche = "Verdict de Claude : " + f.verdict + (f.raison.empty() ? "" : " (" + f.raison + ")") + ".";
        for (const auto& c : f.corrections)
            fiche += " Correction (" + c.quoi + ") : « " + c.avant + " » devient « " + c.apres + " », parce que " + c.pourquoi + ".";
        if (f.publie && f.vues >= 0)
            fiche += std::format(" Résultat : {} vues", static_cast<long long>(f.vues)) +
                     (f.pctVu >= 0 ? std::format(", regardée à {} %", static_cast<int>(f.pctVu)) : "") +
                     (f.partages >= 0 ? std::format(", {} partages", static_cast<long long>(f.partages)) : "") + ".";
        if (!f.lecon.empty()) fiche += " Leçon : " + f.lecon;
        ctx.db.AddLesson("tiktok " + f.format, f.titre, fiche);
        learned.insert(key);
        ++newLessons;
    }
    ctx.db.SetProfile("content.learned", JoinSet(learned));
    if (newLessons) report = std::format("J'ai lu {} retour{} sur mes TikTok.", newLessons, newLessons > 1 ? "s" : "");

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

    // 3) Quoi faire : ta demande d'abord, sinon la banque (pondérée par ce qui marche).
    const auto weights = FormatWeights(training, fb);
    auto used = SplitSet(ctx.db.GetProfile("content.used").value_or(""));
    std::string freeTopic;
    // Idées demandées en commentaire (relevées par Omnis Diffusion dans pont/demandes.txt) : après les tiennes, 3 max.
    if (std::string d = ReadAll(bridge / L"demandes.txt"); !d.empty()) {
        WriteAtomic(bridge / L"demandes.txt", "");
        int n = 0;
        for (size_t a = 0; a < d.size() && n < 3;) {
            const size_t e = std::min(d.find('\n', a), d.size());
            if (QueueContentTopic(ctx.dataDir, d.substr(a, e - a))) ++n;
            a = e + 1;
        }
    }
    if (std::string q = ReadAll(ctx.dataDir / L"content_queue.txt"); !q.empty()) {
        const auto e = q.find('\n');
        freeTopic = content_detail::Trim(q.substr(0, e));
        WriteAtomic(ctx.dataDir / L"content_queue.txt", e == std::string::npos ? "" : q.substr(e + 1));
    }
    const IdeaCard* idea = freeTopic.empty() ? PickIdea(training, weights, used, rng()) : nullptr;
    if (!idea && freeTopic.empty()) {
        // Banque épuisée : un sujet frais tiré des recherches (actu des logiciels, du jeu, tendances).
        if (training.web.empty()) return report;
        freeTopic = training.web[rng() % training.web.size()];
    }
    std::string format = idea ? idea->format : std::string{};
    if (format.empty()) {  // sujet libre : format tiré selon les poids, parmi les piliers de la chaîne
        std::vector<std::string> ids;
        std::vector<double> w;
        for (const auto& f : training.formats) ids.push_back(f.id), w.push_back(weights.contains(f.id) ? weights.at(f.id) : 1.0);
        std::discrete_distribution<std::size_t> d(w.begin(), w.end());
        format = ids[d(rng)];
        const std::string lt = content_detail::Lower(freeTopic);
        if (lt.find("tuto") != std::string::npos || lt.find("raccourci") != std::string::npos || lt.find("astuce") != std::string::npos)
            format = "tuto-logiciel";
    }
    const FormatSpec* spec = training.Format(format);
    if (!spec) return report;

    // 4) Faits : vérifiés sur le web quand ils dépendent d'une version (jamais pour un troll ou une histoire).
    std::string research;
    const bool needsFacts = format != "troll" && format != "histoire" && format != "pov" && (!idea || idea->verif != "stable");
    if (needsFacts && web && !stop.stop_requested()) {
        const std::string q = idea ? idea->sujet + " " + idea->titre : freeTopic;
        research = ctx.surf.Research(q, 2, ctx.pagesLeft);
        log::Info("ContentStudio: recherche « {} » -> {} caractères", q, research.size());
    }
    if (needsFacts && research.empty() && idea && idea->verif == "patch") {
        log::Info("ContentStudio: « {} » dépend du patch et rien n'a été vérifié : idée reportée", idea->titre);
        return report;  // pas de chiffre de patch inventé : on retentera avec le web
    }

    // 5) Script : écrit, contrôlé, réécrit (3 essais), le meilleur gardé.
    const std::string system = ScriptSystem(training, *spec);
    const std::string prompt = ScriptPrompt(idea, freeTopic, research, CorrectionRules(fb), PerformanceNotes(fb), hooks.Sample(4, rng()),
                                            [&] {
                                                auto a = training.accroches;
                                                std::ranges::shuffle(a, rng);
                                                if (a.size() > 4) a.resize(4);
                                                return a;
                                            }());
    GenerateOptions o;
    o.maxTokens = 900;
    o.temperature = 0.85f;
    o.grammar = kScriptGrammar;
    o.stop = stop;
    Script best;
    std::vector<std::string> bestProblems;
    std::string last;
    for (int attempt = 0; attempt < 3 && !stop.stop_requested(); ++attempt) {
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
        auto problems = CheckScript(s, *spec);
        log::Info("ContentStudio: essai {} -> {} problème(s)", attempt + 1, problems.size());
        if (best.Empty() || problems.size() < bestProblems.size()) {
            best = std::move(s);
            bestProblems = problems;
            last = *out;
        }
        if (bestProblems.empty()) break;
    }
    if (best.Empty()) return report;
    for (const auto& p : bestProblems)
        if (p.rfind("Ligne rouge", 0) == 0) {
            log::Info("ContentStudio: script abandonné : {}", p);
            return report;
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
    if (!WriteAtomic(props / (id + ".json"), j.dump(1))) return report;
    if (idea) used.insert(idea->id);
    ctx.db.SetProfile("content.used", JoinSet(used));
    made.push_back(now);
    std::set<std::string> madeSet;
    for (long long t : made) madeSet.insert(std::to_string(t));
    ctx.db.SetProfile("content.made", JoinSet(madeSet));
    log::Info("ContentStudio: proposition {} ({}, {:.1f} s, voix {})", id, format, info.duree, info.voix.empty() ? "aucune" : info.voix);
    report += (report.empty() ? "" : " ") + std::string("J'ai préparé un TikTok : « ") + best.titre + " ». Il attend la relecture d'Omnis Diffusion.";
    return report;
}

}  // namespace companion
