#include "core/Config.hpp"

#include "core/Log.hpp"

#include <cmath>

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <fstream>

namespace companion {

CompanionConfig LoadConfig(const std::filesystem::path& jsonFile) {
    CompanionConfig cfg;
    std::ifstream f(jsonFile);
    if (!f) return cfg;
    try {
        const auto j = nlohmann::json::parse(f, nullptr, true, /*ignore_comments=*/true);
        cfg.name = j.value("name", cfg.name);
        cfg.avatarScale = j.value("avatarScale", cfg.avatarScale);
        cfg.avatarOpacity = j.value("avatarOpacity", cfg.avatarOpacity);
        cfg.avatarCorner = j.value("avatarCorner", cfg.avatarCorner);
        cfg.expressiveness = j.value("expressiveness", cfg.expressiveness);
        cfg.fxIntensity = j.value("fxIntensity", cfg.fxIntensity);
        cfg.speechRate = j.value("speechRate", cfg.speechRate);
        cfg.voiceTempo = std::clamp(j.value("voiceTempo", cfg.voiceTempo), 0.8f, 1.5f);
        if (std::abs(cfg.voiceTempo - 1.18f) < 1e-3f) cfg.voiceTempo = 1.08f;  // ancien défaut (trop rapide) des installs existantes
        cfg.tone = std::clamp(j.value("tone", cfg.tone), 0, 2);
        cfg.backchannels = j.value("backchannels", cfg.backchannels);
        cfg.neuralVoice = j.value("neuralVoice", cfg.neuralVoice);
        cfg.voiceQuirks = std::clamp(j.value("voiceQuirks", cfg.voiceQuirks), 0.f, 1.f);
        cfg.micEffect = std::clamp(j.value("micEffect", cfg.micEffect), 0.f, 1.f);
        if (j.contains("soundEvents") && j["soundEvents"].is_object())
            for (const auto& [k, v] : j["soundEvents"].items())
                if (v.is_string()) cfg.soundEvents[k] = v.get<std::string>();
        cfg.pitchLife = std::clamp(j.value("pitchLife", cfg.pitchLife), 0.f, 1.f);
        cfg.neuralVoiceInGame = j.value("neuralVoiceInGame", cfg.neuralVoiceInGame);
        cfg.neuralVoiceDevice = j.value("neuralVoiceDevice", cfg.neuralVoiceDevice);
        cfg.bargeIn = j.value("bargeIn", cfg.bargeIn);
        cfg.emotionDetection = j.value("emotionDetection", cfg.emotionDetection);
        cfg.voiceActivity = j.value("voiceActivity", cfg.voiceActivity);
        if (j.contains("llmModel")) {
            const auto utf8 = j["llmModel"].get<std::string>();
            cfg.llmModel = std::filesystem::path(std::u8string(utf8.begin(), utf8.end()));
        }
        if (j.contains("llmGamingModel")) {
            const auto utf8 = j["llmGamingModel"].get<std::string>();
            cfg.llmGamingModel = std::filesystem::path(std::u8string(utf8.begin(), utf8.end()));
        }
        cfg.avatarInGame = std::clamp(j.value("avatarInGame", cfg.avatarInGame), 0, 2);
        cfg.gameIsolation = j.value("gameIsolation", cfg.gameIsolation);
        cfg.montageCerveau = j.value("montageCerveau", cfg.montageCerveau);
        if (cfg.montageCerveau != "0.8b" && cfg.montageCerveau != "2b" && cfg.montageCerveau != "4b" && cfg.montageCerveau != "off") cfg.montageCerveau = "2b";
        cfg.montageCarte = j.value("montageCarte", cfg.montageCarte);
        if (j.contains("llmMmproj")) {
            const auto utf8 = j["llmMmproj"].get<std::string>();
            cfg.llmMmproj = std::filesystem::path(std::u8string(utf8.begin(), utf8.end()));
        }
        cfg.autoTraining = j.value("autoTraining", cfg.autoTraining);
        cfg.autoTrainingEveryMinutes = j.value("autoTrainingEveryMinutes", cfg.autoTrainingEveryMinutes);
        cfg.atelierEveryMinutes = j.value("atelierEveryMinutes", cfg.atelierEveryMinutes);
        cfg.trainerMemoryLimitMb = j.value("trainerMemoryLimitMb", cfg.trainerMemoryLimitMb);
        cfg.studioProcess = j.value("studioProcess", cfg.studioProcess);
        cfg.studioAlerts = j.value("studioAlerts", cfg.studioAlerts);
        if (j.contains("apps")) {
            cfg.apps.clear();
            for (const auto& a : j["apps"])
                cfg.apps.push_back({a.at("name").get<std::string>(), a.value("aliases", std::vector<std::string>{}),
                                    a.at("target").get<std::string>(), a.value("args", std::string{})});
        }
        cfg.llmContext = j.value("llmContext", cfg.llmContext);
        cfg.llmGpuLayers = j.value("llmGpuLayers", cfg.llmGpuLayers);
        cfg.llmThreads = j.value("llmThreads", cfg.llmThreads);
        cfg.llmThreadsGaming = j.value("llmThreadsGaming", cfg.llmThreadsGaming);
        cfg.gamingPreset = j.value("gamingPreset", cfg.gamingPreset);
        if (j.contains("gamePresets") && j["gamePresets"].is_object())
            for (const auto& [k, v] : j["gamePresets"].items())
                if (v.is_string()) {
                    std::string key = k;
                    for (auto& c : key) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
                    cfg.gamePresets[key] = v.get<std::string>();
                }
        cfg.perfMonitor = j.value("perfMonitor", cfg.perfMonitor);
        cfg.pilotEnabled = j.value("pilotEnabled", cfg.pilotEnabled);
        cfg.discordBridge = j.value("discordBridge", cfg.discordBridge);
        cfg.discordCableDevice = j.value("discordCableDevice", cfg.discordCableDevice);
        cfg.discordMicDevice = j.value("discordMicDevice", cfg.discordMicDevice);
        cfg.callBaitChance = std::clamp(j.value("callBaitChance", cfg.callBaitChance), 0.f, 1.f);
        if (j.contains("callBaitSounds") && j["callBaitSounds"].is_array()) cfg.callBaitSounds = j["callBaitSounds"].get<std::vector<std::string>>();
        cfg.earrape = j.value("earrape", cfg.earrape);
        cfg.callBaitSoundChance = std::clamp(j.value("callBaitSoundChance", cfg.callBaitSoundChance), 0.f, 1.f);
        cfg.callPunchSoundChance = std::clamp(j.value("callPunchSoundChance", cfg.callPunchSoundChance), 0.f, 1.f);
        cfg.videoStudy = j.value("videoStudy", cfg.videoStudy);
        cfg.videoStudyPerSession = std::clamp(j.value("videoStudyPerSession", cfg.videoStudyPerSession), 1, 10);
        if (j.contains("videoStudyQueries") && j["videoStudyQueries"].is_array())
            cfg.videoStudyQueries = j["videoStudyQueries"].get<std::vector<std::string>>();
        cfg.discordMyName = j.value("discordMyName", cfg.discordMyName);
        cfg.contentStudio = j.value("contentStudio", cfg.contentStudio);
        cfg.contentPerDay = std::clamp(j.value("contentPerDay", cfg.contentPerDay), 1, 6);
        cfg.contentVoice = j.value("contentVoice", cfg.contentVoice);
        if (cfg.contentVoice != "omnis" && cfg.contentVoice != "moi") cfg.contentVoice = "auto";
        cfg.contentJuge = j.value("contentJuge", cfg.contentJuge) == "claude" ? "claude" : "omnis";
        cfg.contentWeb = j.value("contentWeb", cfg.contentWeb);
        cfg.contentBridge = j.value("contentBridge", cfg.contentBridge);
        cfg.diffusionExe = j.value("diffusionExe", cfg.diffusionExe);
        cfg.substituteMaxMinutes = std::clamp(j.value("substituteMaxMinutes", cfg.substituteMaxMinutes), 10, 60);
        cfg.perfAutoAdjust = j.value("perfAutoAdjust", cfg.perfAutoAdjust);
        cfg.perfMaxFpsDropPct = std::clamp(j.value("perfMaxFpsDropPct", cfg.perfMaxFpsDropPct), 0.5, 50.0);
        cfg.perfMaxLowDropPct = std::clamp(j.value("perfMaxLowDropPct", cfg.perfMaxLowDropPct), 0.5, 80.0);
        cfg.llmGamingTokensPerSecond = std::clamp(j.value("llmGamingTokensPerSecond", cfg.llmGamingTokensPerSecond), 0, 1000);
        cfg.llmUnloadAfterMinutes = j.value("llmUnloadAfterMinutes", cfg.llmUnloadAfterMinutes);
        cfg.userAgent = j.value("userAgent", cfg.userAgent);
        cfg.knowledgeMaxAgeDays = j.value("knowledgeMaxAgeDays", cfg.knowledgeMaxAgeDays);
        cfg.cloudEnabled = j.value("cloudEnabled", cfg.cloudEnabled);
        cfg.cloudAsksPermission = j.value("cloudAsksPermission", cfg.cloudAsksPermission);
        cfg.captions = j.value("captions", cfg.captions);
        cfg.expertAuto = j.value("expertAuto", cfg.expertAuto);
        cfg.studioInput = j.value("studioInput", cfg.studioInput);
        cfg.avatarX = j.value("avatarX", cfg.avatarX);
        cfg.avatarY = j.value("avatarY", cfg.avatarY);
        cfg.claudeModel = j.value("claudeModel", cfg.claudeModel);
        cfg.claudeEffort = j.value("claudeEffort", cfg.claudeEffort);
        if (j.contains("wikis")) {
            cfg.wikis.clear();
            for (const auto& w : j["wikis"])
                cfg.wikis.push_back({w.at("host").get<std::string>(), w.value("apiPath", std::string{"/api.php"}),
                                     w.value("keywords", std::vector<std::string>{})});
        }
        log::Info("Config: {} chargée", log::Narrow(jsonFile.wstring()));
    } catch (const std::exception& e) {
        log::Info("Config: companion.json invalide ({}), valeurs par défaut", e.what());
    }
    return cfg;
}

}  // namespace companion

namespace companion {

bool SaveConfig(const CompanionConfig& cfg, const std::filesystem::path& jsonFile) {
    nlohmann::json j = nlohmann::json::object();
    if (std::ifstream in(jsonFile); in) {
        try {
            j = nlohmann::json::parse(in, nullptr, true, /*ignore_comments=*/true);
        } catch (const std::exception&) {
            j = nlohmann::json::object();  // fichier illisible : on repart propre
        }
    }
    j["name"] = cfg.name;
    j["avatarScale"] = cfg.avatarScale;
    j["avatarOpacity"] = cfg.avatarOpacity;
    j["avatarCorner"] = cfg.avatarCorner;
    j["expressiveness"] = cfg.expressiveness;
    j["fxIntensity"] = cfg.fxIntensity;
    j["neuralVoice"] = cfg.neuralVoice;
    j["voiceQuirks"] = cfg.voiceQuirks;
    j["micEffect"] = cfg.micEffect;
    j["soundEvents"] = cfg.soundEvents;
    j["pitchLife"] = cfg.pitchLife;
    j["neuralVoiceInGame"] = cfg.neuralVoiceInGame;
    j["speechRate"] = cfg.speechRate;
    j["tone"] = cfg.tone;
    j["backchannels"] = cfg.backchannels;
    j["bargeIn"] = cfg.bargeIn;
    j["emotionDetection"] = cfg.emotionDetection;
    j["voiceActivity"] = cfg.voiceActivity;
    j["autoTraining"] = cfg.autoTraining;
    j["cloudEnabled"] = cfg.cloudEnabled;
    j["cloudAsksPermission"] = cfg.cloudAsksPermission;
    j["captions"] = cfg.captions;
    j["expertAuto"] = cfg.expertAuto;
    j["studioInput"] = cfg.studioInput;
    j["avatarX"] = cfg.avatarX;
    j["avatarY"] = cfg.avatarY;
    std::ofstream out(jsonFile, std::ios::binary | std::ios::trunc);
    if (!out) return false;
    out << j.dump(2) << "\n";
    log::Info("Config: réglages enregistrés");
    return static_cast<bool>(out);
}

}  // namespace companion
