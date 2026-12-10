// CompanionAI — point d'entrée.
//
// Étape 1 : ResourceGovernor, voix (STT/TTS + VoiceFX 8-bit), overlay transparent + avatar
//           (personnage 2D anime x cartoon à 24 i/s, décrit dans assets/avatar/rig.json).
// Étape 2 : cerveau local d'abord — AgentOrchestrator (niveaux 0 / 1 / web local / Claude),
//           LocalBrain (llama.cpp), MemoryDB (SQLite), PermissionGate, coach LoL (API locale Riot).
// Étape 3 : studio (WasapiLoopback + OmnisAnalyzer), vision (capture DXGI, locale puis Claude),
//           SystemControl (volume, musique, applis ; aucune touche simulée en jeu).
//
// Raccourcis globaux (RegisterHotKey : API officielle, aucun hook clavier) :
//   Ctrl+Alt+C : push-to-talk (bascule : appuyer pour parler, ré-appuyer pour envoyer)
//   Ctrl+Alt+V : bascule Push-to-Talk <-> détection de voix (VAD)
//   Ctrl+Alt+H : afficher / masquer l'avatar
//   Ctrl+Alt+O : réglages du personnage (aussi : « ouvre les réglages »)
//   Ctrl+Alt+Q : quitter
// Pas besoin de les retenir : l'icône près de l'horloge et la fenêtre « Omnis » (le lanceur) font tout ça à la
// souris. Relancer le raccourci du bureau alors qu'Omnis tourne rouvre le lanceur. « --demarrage » (lancement
// avec Windows) : pas de lanceur à l'ouverture, juste l'icône.

#include "audio/DiscordBridge.hpp"
#include "audio/OmnisAnalyzer.hpp"
#include "audio/VoiceEngine.hpp"
#include "audio/TurnModels.hpp"
#include "audio/WasapiLoopback.hpp"
#include "core/AgentOrchestrator.hpp"
#include "core/Config.hpp"
#include "core/LocalBrain.hpp"
#include "core/Log.hpp"
#include "core/MemoryDB.hpp"
#include "core/PermissionGate.hpp"
#include "core/HardwareProbe.hpp"
#include "core/ModelPlanner.hpp"
#include "core/Phrases.hpp"
#include "core/ResourceGovernor.hpp"
#include "modules/GameCoach.hpp"
#include "modules/SelfTrainer.hpp"
#include "modules/Soundboard.hpp"
#include "modules/SystemControl.hpp"
#include "network/ClaudeClient.hpp"
#include "network/HttpClient.hpp"
#include "network/WebResearcher.hpp"
#include "render/OverlayWindow.hpp"
#include "core/Persona.hpp"
#include "core/BaitBank.hpp"
#include "core/GpuGuard.hpp"
#if defined(_MSC_VER)
#include <intrin.h>
#else
#include <cpuid.h>
#endif
#if COMPANION_WITH_LLAMA
#include "llama.h"
#endif
#if COMPANION_WITH_ESPEAK
#include <espeak-ng/speak_lib.h>
#endif
#include "render/CartoonAvatar.hpp"
#include "render/CaptionBar.hpp"
#include "render/StudioBoard.hpp"
#include "modules/ContentStudio.hpp"
#include "modules/Validations.hpp"
#include "ui/ConfigWindow.hpp"
#include "ui/LauncherWindow.hpp"
#include "ui/TrayIcon.hpp"

#include <windows.h>
#include <objbase.h>
#include <shellapi.h>
#include <shlobj.h>

#include <algorithm>
#include <atomic>
#include <cctype>
#include <csignal>
#include <exception>
#include <cstdint>
#include <cstring>
#include <chrono>
#include <filesystem>
#include <format>
#include <fstream>
#include <ranges>
#include <tuple>
#include <mutex>
#include <vector>
#include <string>
#include <string_view>

using namespace companion;

namespace {

enum HotkeyId : int { kHotkeyTalk = 1, kHotkeyToggle = 2, kHotkeyQuit = 3, kHotkeyVad = 4, kHotkeySettings = 5 };
constexpr UINT WM_APP_OPEN_SETTINGS = WM_APP + 2;
constexpr UINT WM_APP_MODELS_READY = WM_APP + 3;  // téléchargement des modèles terminé (wParam = 1 si tout est là)

// Commandes de l'avatar émises par les threads de travail, appliquées par le thread de rendu.
struct AvatarCommands {
    std::mutex mutex;
    std::vector<std::string> expressions;
    std::string mood = "idle";
};

std::filesystem::path ExeDir() {
    wchar_t buf[MAX_PATH];
    GetModuleFileNameW(nullptr, buf, MAX_PATH);
    return std::filesystem::path(buf).parent_path();
}

// --- Lanceur -------------------------------------------------------------------------------------
// « Lancer avec Windows » : la même valeur que celle de l'installateur (HKCU\...\Run, « Omnis »).
constexpr wchar_t kRunKey[] = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";

bool AutostartEnabled() {
    DWORD size = 0;
    return RegGetValueW(HKEY_CURRENT_USER, kRunKey, L"Omnis", RRF_RT_REG_SZ, nullptr, nullptr, &size) == ERROR_SUCCESS;
}

void SetAutostart(bool on) {
    if (!on) {
        RegDeleteKeyValueW(HKEY_CURRENT_USER, kRunKey, L"Omnis");
        return;
    }
    wchar_t exe[MAX_PATH];
    GetModuleFileNameW(nullptr, exe, MAX_PATH);
    const std::wstring cmd = L"\"" + std::wstring(exe) + L"\" --demarrage";
    RegSetKeyValueW(HKEY_CURRENT_USER, kRunKey, L"Omnis", REG_SZ, cmd.c_str(), static_cast<DWORD>((cmd.size() + 1) * sizeof(wchar_t)));
}

std::wstring RegString(HKEY root, const std::wstring& key, const wchar_t* value) {
    wchar_t buf[1024];
    DWORD size = sizeof(buf);
    if (RegGetValueW(root, key.c_str(), value, RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ, nullptr, buf, &size) != ERROR_SUCCESS) return {};
    return buf;
}

// Omnis Diffusion.exe : chemin de companion.json (« diffusionExe »), sinon la désinstallation inscrite par son
// installateur (dossier choisi à l'installation), sinon les dossiers par défaut d'electron-builder.
std::filesystem::path FindDiffusionExe(const CompanionConfig& cfg) {
    std::error_code ec;
    if (!cfg.diffusionExe.empty()) {
        const std::filesystem::path p = log::Widen(cfg.diffusionExe);
        if (std::filesystem::exists(p, ec)) return p;
    }
    const std::wstring uninstall = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
    for (HKEY root : {HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE}) {
        HKEY key = nullptr;
        if (RegOpenKeyExW(root, uninstall.c_str(), 0, KEY_READ, &key) != ERROR_SUCCESS) continue;
        wchar_t name[256];
        for (DWORD i = 0;; ++i) {
            DWORD len = 256;
            if (RegEnumKeyExW(key, i, name, &len, nullptr, nullptr, nullptr, nullptr) != ERROR_SUCCESS) break;
            const std::wstring sub = uninstall + L"\\" + name;
            if (!RegString(root, sub, L"DisplayName").starts_with(L"Omnis Diffusion")) continue;
            if (const std::wstring dir = RegString(root, sub, L"InstallLocation"); !dir.empty())
                if (const auto p = std::filesystem::path(dir) / L"Omnis Diffusion.exe"; std::filesystem::exists(p, ec)) {
                    RegCloseKey(key);
                    return p;
                }
        }
        RegCloseKey(key);
    }
    std::vector<std::filesystem::path> bases;
    if (wchar_t* local = nullptr; SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &local))) {
        bases.push_back(std::filesystem::path(local) / L"Programs");
        CoTaskMemFree(local);
    }
    if (wchar_t* pf = nullptr; SUCCEEDED(SHGetKnownFolderPath(FOLDERID_ProgramFiles, 0, nullptr, &pf))) {
        bases.push_back(pf);
        CoTaskMemFree(pf);
    }
    for (const auto& base : bases)
        for (const wchar_t* dir : {L"omnis-diffusion", L"Omnis Diffusion"})
            if (const auto p = base / dir / L"Omnis Diffusion.exe"; std::filesystem::exists(p, ec)) return p;
    return {};
}

// %LOCALAPPDATA%\CompanionAI : données utilisateur (base SQLite), inscriptible sans droits admin.
std::filesystem::path DataDir() {
    PWSTR path = nullptr;
    std::filesystem::path dir = ExeDir() / L"data";
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &path))) dir = std::filesystem::path(path) / L"CompanionAI";
    CoTaskMemFree(path);
    return dir;
}

void SetEcoQoS(bool on) {
    PROCESS_POWER_THROTTLING_STATE s{};
    s.Version = PROCESS_POWER_THROTTLING_CURRENT_VERSION;
    s.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
    s.StateMask = on ? PROCESS_POWER_THROTTLING_EXECUTION_SPEED : 0;
    SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &s, sizeof(s));
}

// Isolation en jeu (rapport : 0 % de FPS perdus) :
//  - CPU : le processus est confiné au DERNIER cœur physique (ses 2 threads SMT) via les « CPU sets » de
//    Windows 10+ ; sur un CPU hybride, un cœur de la classe la plus économe. Le jeu garde tous les autres.
//  - priorité « inférieure à la normale » (le fil audio garde MMCSS pour ne pas craquer) ;
//  - mémoire en priorité basse + rognage du working set : sous pression, ce sont nos pages qui partent.
//  - carte graphique en priorité d'ordonnancement basse : le jeu passe devant nos calculs.
// API résolues dynamiquement (absentes des vieux en-têtes MinGW, et de Windows < 10) : sinon, ignoré.
void SetGameIsolation(bool on) {
    using GetInfoFn = BOOL(WINAPI*)(void*, ULONG, PULONG, HANDLE, ULONG);
    using SetDefaultFn = BOOL(WINAPI*)(HANDLE, const ULONG*, ULONG);
    HMODULE k32 = GetModuleHandleW(L"kernel32.dll");
    const auto getInfo = reinterpret_cast<GetInfoFn>(reinterpret_cast<void*>(GetProcAddress(k32, "GetSystemCpuSetInformation")));
    const auto setDefault = reinterpret_cast<SetDefaultFn>(reinterpret_cast<void*>(GetProcAddress(k32, "SetProcessDefaultCpuSets")));
    if (getInfo && setDefault) {
        if (on) {
            ULONG len = 0;
            getInfo(nullptr, 0, &len, GetCurrentProcess(), 0);
            std::vector<BYTE> buf(len);
            std::vector<ULONG> ids;
            if (len && getInfo(buf.data(), len, &len, GetCurrentProcess(), 0)) {
                // SYSTEM_CPU_SET_INFORMATION (disposition documentée) : Size@0, Type@4, Id@8, Group@12,
                // CoreIndex@15, EfficiencyClass@18. On vise le cœur d'indice max dans la classe la plus basse.
                struct Entry { ULONG id; BYTE core, eff; WORD group; };
                std::vector<Entry> all;
                for (ULONG off = 0; off + 24 <= len;) {
                    const BYTE* e = buf.data() + off;
                    DWORD size = 0, type = 0;
                    std::memcpy(&size, e, 4);
                    std::memcpy(&type, e + 4, 4);
                    if (size < 24) break;
                    if (type == 0) {  // CpuSetInformation
                        Entry x{};
                        std::memcpy(&x.id, e + 8, 4);
                        std::memcpy(&x.group, e + 12, 2);
                        x.core = e[15];
                        x.eff = e[18];
                        all.push_back(x);
                    }
                    off += size;
                }
                if (!all.empty()) {
                    BYTE minEff = 255;
                    for (const auto& x : all) minEff = std::min(minEff, x.eff);
                    int bestCore = -1;
                    WORD bestGroup = 0;
                    for (const auto& x : all)
                        if (x.eff == minEff && (x.group > bestGroup || (x.group == bestGroup && x.core > bestCore))) {
                            bestGroup = x.group;
                            bestCore = x.core;
                        }
                    for (const auto& x : all)
                        if (x.eff == minEff && x.group == bestGroup && x.core == bestCore) ids.push_back(x.id);
                    // Machine à 1 ou 2 cœurs : on ne confine pas (rien à protéger, tout à perdre).
                    if (all.size() <= 2) ids.clear();
                }
            }
            if (!ids.empty()) setDefault(GetCurrentProcess(), ids.data(), static_cast<ULONG>(ids.size()));
        } else {
            setDefault(GetCurrentProcess(), nullptr, 0);  // retour à tous les cœurs
        }
    }
    SetPriorityClass(GetCurrentProcess(), on ? BELOW_NORMAL_PRIORITY_CLASS : NORMAL_PRIORITY_CLASS);
    MEMORY_PRIORITY_INFORMATION mp{};
    mp.MemoryPriority = on ? MEMORY_PRIORITY_LOW : MEMORY_PRIORITY_NORMAL;
    SetProcessInformation(GetCurrentProcess(), ProcessMemoryPriority, &mp, sizeof(mp));
    if (on) SetProcessWorkingSetSize(GetCurrentProcess(), static_cast<SIZE_T>(-1), static_cast<SIZE_T>(-1));  // rend la RAM inutilisée
    // Carte graphique : classe d'ordonnancement GPU « sous la normale » pour tout le processus (cerveau, voix,
    // avatar). Quand le jeu et nous voulons la carte au même moment, le planificateur de Windows sert le jeu
    // d'abord. Baisser sa propre priorité ne demande aucun droit. gdi32, résolu dynamiquement (Windows 10+).
    using SetGpuClassFn = LONG(APIENTRY*)(HANDLE, int);
    if (const auto setGpuClass = reinterpret_cast<SetGpuClassFn>(reinterpret_cast<void*>(
            GetProcAddress(GetModuleHandleW(L"gdi32.dll"), "D3DKMTSetProcessSchedulingPriorityClass"))))
        setGpuClass(GetCurrentProcess(), on ? 1 /*BELOW_NORMAL*/ : 2 /*NORMAL*/);
}

// Build « zen4 » (l'installateur) : le cerveau utilise AVX-512. Sur un processeur sans, on prévient au lieu de planter.
[[maybe_unused]] bool CpuHasAvx512() {
#if defined(_MSC_VER)
    int r[4]{};
    __cpuidex(r, 7, 0);
    const bool cpu = (r[1] >> 16) & 1;  // AVX512F
    __cpuid(r, 1);
    const bool osx = (r[2] >> 27) & 1;  // OSXSAVE
    return cpu && osx && (_xgetbv(0) & 0xE6) == 0xE6;  // registres zmm sauvegardés par Windows
#else
    unsigned a = 0, b = 0, c = 0, d = 0;
    if (!__get_cpuid_count(7, 0, &a, &b, &c, &d) || !((b >> 16) & 1)) return false;
    __get_cpuid(1, &a, &b, &c, &d);
    if (!((c >> 27) & 1)) return false;
    unsigned lo = 0, hi = 0;
    __asm__ volatile("xgetbv" : "=a"(lo), "=d"(hi) : "c"(0));
    return (lo & 0xE6) == 0xE6;
#endif
}

// Plantage : on note le code, l'adresse et le module fautif dans %LOCALAPPDATA%\CompanionAI\crash.txt (ajout).
LONG WINAPI OnCrash(EXCEPTION_POINTERS* e) {
    const auto* r = e->ExceptionRecord;
    HMODULE mod = nullptr;
    wchar_t name[MAX_PATH] = L"?";
    GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                       static_cast<LPCWSTR>(r->ExceptionAddress), &mod);
    if (mod) GetModuleFileNameW(mod, name, MAX_PATH);
    SYSTEMTIME t{};
    GetLocalTime(&t);
    const std::string line = std::format("{:04}-{:02}-{:02} {:02}:{:02}:{:02}  code 0x{:08X}  module {} + 0x{:X}  ligne de commande : {}\n",
                                         t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond, static_cast<unsigned>(r->ExceptionCode),
                                         log::Narrow(std::filesystem::path(name).filename().wstring()),
                                         reinterpret_cast<std::uintptr_t>(r->ExceptionAddress) - reinterpret_cast<std::uintptr_t>(mod),
                                         log::Narrow(GetCommandLineW()));
    std::error_code ec;
    std::filesystem::create_directories(DataDir(), ec);
    if (std::ofstream f(DataDir() / L"crash.txt", std::ios::binary | std::ios::app); f) f << line;
    log::Raw("PLANTAGE " + line);
    return EXCEPTION_CONTINUE_SEARCH;  // Windows affiche/enregistre le plantage comme d'habitude
}

// abort() (ggml s'arrête ainsi, par exemple si le pilote de la carte a « perdu » le périphérique) : noté aussi.
void OnAbort(int) {
    std::error_code ec;
    std::filesystem::create_directories(DataDir(), ec);
    SYSTEMTIME t{};
    GetLocalTime(&t);
    if (std::ofstream f(DataDir() / L"crash.txt", std::ios::binary | std::ios::app); f)
        f << std::format("{:04}-{:02}-{:02} {:02}:{:02}:{:02}  abort() (souvent : carte graphique perdue par le pilote)\n", t.wYear,
                         t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond);
}

// --selftest : vérifie que tout ce qui est livré marche sur CE PC, sans modèle et sans rien télécharger.
// Rapport dans %LOCALAPPDATA%\CompanionAI\selftest.txt (et dans la console qui l'a lancé). Code 0 = tout va bien.
int RunSelfTest() {
    const auto root = ExeDir();
    std::string report = "Omnis — auto-test\n";
    int failures = 0;
    namespace fs = std::filesystem;
    // Rapport écrit après CHAQUE étape (+ l'étape en cours) : si quelque chose plante, la dernière ligne dit où.
    std::error_code dirErr;
    fs::create_directories(DataDir(), dirErr);
    auto save = [&](const std::string& next) {
        if (std::ofstream f(DataDir() / L"selftest.txt", std::ios::binary | std::ios::trunc); f)
            f << report << (next.empty() ? "" : "  ...   en cours : " + next + " (si le test s'arrête ici, c'est cette étape qui plante)\n");
    };
    auto check = [&](bool ok, bool critical, const std::string& what) {
        report += (ok ? "  OK    " : critical ? "  ÉCHEC " : "  (info) ") + what + "\n";
        if (!ok && critical) ++failures;
        save({});
    };
    check(fs::exists(root / L"assets" / L"avatar" / L"rig.json"), true, "personnage (assets/avatar/rig.json)");
    check(fs::exists(root / L"assets" / L"knowledge" / L"playbooks.json"), false, "méthodes de pro (assets/knowledge/playbooks.json)");
    check(fs::exists(root / L"assets" / L"arbre" / L"video.json"), false, "arborescence vidéo (assets/arbre/video.json)");
    check(fs::exists(root / L"espeak-ng-data" / L"phondata") && fs::exists(root / L"espeak-ng-data" / L"fr_dict"), true,
          "données de phonèmes (espeak-ng-data, français)");
    const CompanionConfig cfg = LoadConfig(root / L"companion.json");
    check(true, false, "réglages : " + std::string(fs::exists(root / L"companion.json") ? "companion.json" : "par défaut"));

    BaitBank bank;
    const bool baits = bank.Load(root / L"assets" / L"persona" / L"baits.json", DataDir() / L"baits_learned.json");
    check(baits && bank.Size() > 0, true, std::format("banque de vannes ({} formes)", bank.Size()));

    save("sonde du matériel");
    const HardwareInfo hw = ProbeHardware();
    check(!hw.gpuName.empty(), false, std::format("carte graphique : {} ({:.1f} Go), RAM {:.0f} Go", hw.gpuName, hw.vramGiB, hw.ramGiB));
    const VoicePlan vplan = ModelPlanner::PlanVoice(hw, cfg.neuralVoice);
    const BrainChoice normal = ModelPlanner::PlanNormal(hw, vplan.neural);
    check(normal.model != nullptr, true, "plan des modèles : " + normal.why);
    std::uint64_t total = 0;
    for (const auto& dl : ModelPlanner::Required(hw, cfg.neuralVoice && vplan.neural)) total += dl.bytes;
    check(true, false, std::format("à télécharger au 1er lancement : {:.1f} Go", static_cast<double>(total) / 1e9));

#if COMPANION_WITH_ESPEAK
    save("espeak-ng");
    const bool esp = espeak_Initialize(AUDIO_OUTPUT_SYNCHRONOUS, 0, nullptr, 0) > 0 && espeak_SetVoiceByName("fr") == EE_OK;
    check(esp, true, "espeak-ng (voix Piper) : français chargé");
    if (esp) espeak_Terminate();
#endif
#if COMPANION_WITH_QWENTTS
    save("chargement de qwen.dll");
    HMODULE qwen = LoadLibraryW((root / L"qwen.dll").c_str());
    if (!qwen) qwen = LoadLibraryW((root / L"libqwen.dll").c_str());
    check(qwen && GetProcAddress(qwen, "qt_init"), false,
          std::format("voix neuronale (qwen.dll){}", qwen ? "" : std::format(" : erreur {}", GetLastError())));
    if (qwen) FreeLibrary(qwen);
#endif
    {
        const fs::path tmp = fs::temp_directory_path() / L"omnis-selftest.db";
        {
            MemoryDB db;
            check(db.Open(tmp), true, "mémoire (SQLite + FTS5)");
        }
        std::error_code ec;
        for (const wchar_t* ext : {L"", L"-wal", L"-shm"}) fs::remove(fs::path(tmp.wstring() + ext), ec);
    }
#if COMPANION_WITH_LLAMA
    save("llama.cpp + Vulkan (carte graphique)");
    llama_backend_init();
    std::string devices;
    for (size_t i = 0; i < ggml_backend_dev_count(); ++i) {
        ggml_backend_dev_t d = ggml_backend_dev_get(i);
        devices += std::format("{}{} ({})", devices.empty() ? "" : ", ", ggml_backend_dev_name(d), ggml_backend_dev_description(d));
    }
    const bool gpuBrain = std::ranges::any_of(std::views::iota(size_t{0}, ggml_backend_dev_count()), [](size_t i) {
        return ggml_backend_dev_type(ggml_backend_dev_get(i)) == GGML_BACKEND_DEVICE_TYPE_GPU;
    });
    check(!devices.empty(), true, "cerveau (llama.cpp) : " + devices);
    check(gpuBrain, false, gpuBrain ? "cerveau sur la carte graphique possible (Vulkan)" : "pas de carte Vulkan vue : cerveau sur le processeur");
    llama_backend_free();
#endif
    report += failures ? std::format("{} problème(s).\n", failures) : "Tout est prêt.\n";
    save({});
    if (AttachConsole(ATTACH_PARENT_PROCESS)) {
        const std::wstring w = log::Widen(report);
        DWORD written = 0;
        WriteConsoleW(GetStdHandle(STD_OUTPUT_HANDLE), w.c_str(), static_cast<DWORD>(w.size()), &written, nullptr);
    }
    return failures ? 2 : 0;
}

}  // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR cmdLine, int) {
    SetUnhandledExceptionFilter(OnCrash);
    std::signal(SIGABRT, OnAbort);
    {
        std::error_code ec;
        std::filesystem::create_directories(DataDir(), ec);
        const bool child = cmdLine && (std::wstring_view(cmdLine).find(L"--trainer") != std::wstring_view::npos ||
                                       std::wstring_view(cmdLine).find(L"--selftest") != std::wstring_view::npos);
        if (!child) log::OpenFile((DataDir() / L"omnis.log").wstring());  // le journal du compagnon, pas celui des tests
        log::Info("Omnis démarre ({})", log::Narrow(GetCommandLineW()));
    }
    // Exception C++ jamais rattrapée : on écrit laquelle avant de quitter.
    std::set_terminate([] {
        std::string what = "exception inconnue";
        try {
            if (auto e = std::current_exception()) std::rethrow_exception(e);
        } catch (const std::exception& e) {
            what = e.what();
        } catch (...) {
        }
        log::Info("PLANTAGE : exception C++ non rattrapée : {}", what);
        if (std::ofstream f(DataDir() / L"crash.txt", std::ios::binary | std::ios::app); f) f << "exception C++ non rattrapée : " << what << "\n";
        std::abort();
    });
#if defined(COMPANION_REQUIRES_AVX512)
    if (!CpuHasAvx512()) {
        if (cmdLine && std::wstring_view(cmdLine).find(L"--selftest") != std::wstring_view::npos) return 3;  // pas de fenêtre en test
        MessageBoxW(nullptr,
                    L"Cette version d'Omnis est optimisée pour les processeurs Ryzen 7000/9000 (AVX-512).\n"
                    L"Ton processeur ne les a pas : installe la version « avx2 ».",
                    L"Omnis", MB_ICONWARNING);
        return 1;
    }
#endif
    if (cmdLine && std::wstring_view(cmdLine).find(L"--selftest") != std::wstring_view::npos) {
        if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return 1;
        const int code = RunSelfTest();
        CoUninitialize();
        return code;
    }
    // Processus enfant d'auto-entraînement (lancé par SelfTrainer dans un Job Object, priorité IDLE).
    if (cmdLine && std::wstring_view(cmdLine).find(L"--trainer") != std::wstring_view::npos) {
        SetPriorityClass(GetCurrentProcess(), PROCESS_MODE_BACKGROUND_BEGIN);  // E/S et mémoire basses
        if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return 1;
        const auto root = ExeDir();
        CompanionConfig cfg = LoadConfig(root / L"companion.json");
        if (cfg.llmModel.filename() == L"auto") {  // même cerveau que le compagnon (plan matériel)
            const HardwareInfo hw = ProbeHardware();
            cfg.llmModel = root / L"assets" / L"models" / ModelPlanner::PlanNormal(hw, ModelPlanner::PlanVoice(hw, cfg.neuralVoice).neural).model->file;
        }
        if (cfg.llmModel.is_relative()) cfg.llmModel = root / cfg.llmModel;
        if (cfg.loraAdapter.is_relative()) cfg.loraAdapter = root / cfg.loraAdapter;
        bool gpu = std::wstring_view(cmdLine).find(L"--gpu") != std::wstring_view::npos;
        // Séance légère (Omnis Diffusion ouvert) : le cerveau du mode montage, sur le processeur, sans LoRA du gros modèle.
        if (std::wstring_view(cmdLine).find(L"--leger") != std::wstring_view::npos && cfg.montageCerveau != "off") {
            const auto petit = root / L"assets" / L"models" / ModelPlanner::MontageBrain(cfg.montageCerveau)->file;
            if (std::filesystem::exists(petit)) {
                cfg.llmModel = petit;
                cfg.loraAdapter.clear();
                gpu = false;
            }
        }
        const int code = RunTrainerSession(cfg, DataDir(), gpu, root / L"assets");
        CoUninitialize();
        return code;
    }

    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    SetEcoQoS(false);  // activé dynamiquement en mode Gaming
    if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) return 1;

    HANDLE singleInstance = CreateMutexW(nullptr, TRUE, L"Local\\CompanionAI.SingleInstance");
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        // Déjà lancé : on lui demande d'ouvrir son lanceur (sinon le raccourci du bureau ne ferait rien).
        TrayIcon::SignalRunningInstance();
        if (singleInstance) CloseHandle(singleInstance);
        CoUninitialize();
        return 0;
    }
    const bool silentStart = cmdLine && std::wstring_view(cmdLine).find(L"--demarrage") != std::wstring_view::npos;

    const auto root = ExeDir();
    CompanionConfig cfg = LoadConfig(root / L"companion.json");
    if (cfg.llmModel.is_relative()) cfg.llmModel = root / cfg.llmModel;
    if (!cfg.llmMmproj.empty() && cfg.llmMmproj.is_relative()) cfg.llmMmproj = root / cfg.llmMmproj;
    if (cfg.llmGamingModel.is_relative()) cfg.llmGamingModel = root / cfg.llmGamingModel;
    if (cfg.loraAdapter.is_relative()) cfg.loraAdapter = root / cfg.loraAdapter;

    // --- Plan matériel : quel cerveau et quelle voix pour CE PC ------------------
    // Hors jeu : moitié de la VRAM au plus (cerveau + voix) ; en jeu : un quart au plus, moins si le jeu
    // en prend beaucoup (remesuré à chaque chargement). « auto » dans companion.json = choix automatique.
    const auto modelsDir = root / L"assets" / L"models";
    const HardwareInfo hw = ProbeHardware();
    const VoicePlan vplan = ModelPlanner::PlanVoice(hw, cfg.neuralVoice);
    const bool brainAuto = cfg.llmModel.filename() == L"auto";
    cfg.llmGamingAuto = cfg.llmGamingModel.filename() == L"auto";
    const BrainChoice normalPlan = ModelPlanner::PlanNormal(hw, vplan.neural);
    if (brainAuto) {
        cfg.llmModel = modelsDir / normalPlan.model->file;
        cfg.llmGpuLayers = normalPlan.gpu ? 99 : 0;
    }
    if (cfg.llmGamingAuto) {
        HardwareInfo calm = hw;
        calm.vramFreeGiB = -1.0;
        cfg.llmGamingModel = modelsDir / ModelPlanner::PlanGaming(calm).model->file;
    }
    cfg.neuralVoice = cfg.neuralVoice && vplan.neural;  // petite carte : Piper, la VRAM va au cerveau
    if (cfg.llmMmproj.empty())  // module de vision déjà téléchargé (« regarde avec moi ») : il voit les images
        if (const auto v = ModelPlanner::VisionFor(log::Narrow(cfg.llmModel.filename().wstring()));
            v && std::filesystem::exists(cfg.llmModel.parent_path() / log::Widen(v->file)))
            cfg.llmMmproj = cfg.llmModel.parent_path() / log::Widen(v->file);
    log::Info("Matériel : {} ({:.1f} Go de VRAM, {:.0f} Go de RAM). {}", hw.gpuName, hw.vramGiB, hw.ramGiB, normalPlan.why);

    {  // Entrées audio : pour « studioInput » (FL en ASIO natif -> canal loopback de la carte son)
        std::string inputs;
        for (const auto& n : WasapiLoopback::InputNames()) inputs += (inputs.empty() ? "" : " | ") + log::Narrow(n);
        log::Info("Entrées audio : {}{}", inputs.empty() ? "aucune" : inputs,
                  cfg.studioInput.empty() ? "" : " ; studioInput = « " + cfg.studioInput + " »");
    }
    // Mode prudent si la session d'avant a été tuée (pilote de la carte réinitialisé, par exemple). Avant tout ggml.
    GpuGuard gpuGuard(DataDir());
    cfg.gpuSafeStage = gpuGuard.Begin();
    // Cartes AMD : plantage confirmé dans amdvlk64.dll (RX 9060 XT, 1re réponse du 9B) avec les optimisations Vulkan
    // coopmat / produit scalaire entier ; sans elles, le 9B tourne sur la carte sans souci. Cran 1 d'office.
    if (cfg.gpuSafeStage < 1 && (hw.gpuName.find("AMD") != std::string::npos || hw.gpuName.find("Radeon") != std::string::npos)) {
        cfg.gpuSafeStage = 1;
        log::Info("Carte AMD : optimisations Vulkan instables coupées d'office");
    }
    if (cfg.gpuSafeStage >= 1) {
        for (const char* v : {"GGML_VK_DISABLE_COOPMAT", "GGML_VK_DISABLE_COOPMAT2", "GGML_VK_DISABLE_INTEGER_DOT_PRODUCT"}) {
            _putenv_s(v, "1");
            SetEnvironmentVariableA(v, "1");
        }
    }
    if (cfg.gpuSafeStage >= 2) cfg.llmGpuLayers = 0;
    if (cfg.gpuSafeStage >= 3) cfg.neuralVoice = false;
    if (cfg.gpuSafeStage) log::Info("Mode prudent {} (session précédente interrompue)", cfg.gpuSafeStage);

    // Premier lancement : les modèles ne sont pas livrés avec le programme, on télécharge ceux de CE PC.
    std::vector<Download> missing;
    for (const auto& dl : ModelPlanner::Required(hw, cfg.neuralVoice)) {
        const bool brainFile = ModelPlanner::FindByFile(dl.file) != nullptr;
        if (brainFile && !brainAuto && !cfg.llmGamingAuto) continue;  // modèles imposés : on n'y touche pas
        if (!std::filesystem::exists(modelsDir / std::filesystem::path(std::u8string(dl.file.begin(), dl.file.end())))) missing.push_back(dl);
    }
    std::atomic<bool> downloading{false};
    std::jthread downloader;
    const DWORD uiThread = GetCurrentThreadId();
    if (!missing.empty()) {
        std::uint64_t total = 0;
        for (const auto& dl : missing) total += dl.bytes;
        const std::wstring msg = std::format(
            L"Je télécharge les modèles qui manquent pour ton PC ({:.1f} Go), par exemple la reconnaissance vocale plus précise.\n\n"
            L"Carte graphique : {} ({:.1f} Go)\nCerveau hors jeu : {} ({})\nCerveau en jeu : choisi selon la mémoire libre\n"
            L"Voix : {}\n\nLe téléchargement se fait en arrière-plan ; tu peux jouer pendant ce temps.\nOn y va ?",
            static_cast<double>(total) / 1e9, std::wstring(hw.gpuName.begin(), hw.gpuName.end()), hw.vramGiB,
            std::wstring(normalPlan.model->name, normalPlan.model->name + std::strlen(normalPlan.model->name)),
            normalPlan.gpu ? L"carte graphique" : L"processeur", cfg.neuralVoice ? L"neuronale" : L"Piper (légère)");
        if (MessageBoxW(nullptr, msg.c_str(), L"Omnis — installation", MB_YESNO | MB_ICONINFORMATION) == IDYES) {
            downloading = true;
            // Ordre : la reconnaissance vocale d'abord (c'est elle qui fait qu'il te comprend), le reste ensuite, Whisper turbo
            // (sous-titres After Effects) en dernier. Vu sur le terrain : turbo passait avant et le téléchargement a calé à 18 %,
            // Omnis est resté sur le vieux Whisper sans le dire.
            auto ordered = missing;
            const auto rank = [](const Download& d) {
                if (d.file == SileroVad::kFile || d.file == SmartTurn::kFile) return 0;  // 11 Mo : fin de phrase intelligente
                if (d.file.starts_with("Qwen3-ASR-1.7B")) return 1;
                if (d.file.starts_with("Qwen3-ASR")) return 2;
                if (d.file == "ggml-large-v3-turbo-q5_0.bin") return 4;
                return 3;
            };
            std::ranges::stable_sort(ordered, {}, rank);
            const bool asrMissing = std::ranges::any_of(ordered, [](const Download& d) { return d.file.starts_with("Qwen3-ASR"); });
            downloader = std::jthread([&, ordered, total, asrMissing, ua = cfg.userAgent](std::stop_token st) {
                log::SetCurrentThreadName(L"Companion.Downloads");
                SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL);
                // Il le dit à voix haute (après le chargement de sa voix) : sinon on croit qu'il a déjà ses nouvelles oreilles.
                if (asrMissing) {
                    for (int i = 0; i < 100 && !st.stop_requested(); ++i) Sleep(100);
                    PostThreadMessageW(uiThread, WM_APP_MODELS_READY, 3, 0);
                }
                HttpClient net(ua);
                std::uint64_t before = 0;
                bool allOk = true, asrAnnounced = false;
                for (size_t k = 0; k < ordered.size(); ++k) {
                    const auto& dl = ordered[k];
                    bool ok = false;
                    // Jusqu'à 4 essais : chaque essai reprend où le précédent s'est arrêté (fichier .part).
                    for (int attempt = 1; attempt <= 4 && !ok && !st.stop_requested(); ++attempt) {
                        std::string err;
                        int lastPct = -1;
                        auto lastLog = std::chrono::steady_clock::now();
                        std::uint64_t lastDone = 0;
                        ok = net.DownloadToFile(dl.url, modelsDir / std::filesystem::path(std::u8string(dl.file.begin(), dl.file.end())),
                            [&](std::uint64_t done, std::uint64_t) {
                                const int pct = static_cast<int>(100.0 * static_cast<double>(before + done) / static_cast<double>(total));
                                const auto now = std::chrono::steady_clock::now();
                                // Toutes les 5 s au moins, avec le débit : un téléchargement qui rame se voit dans le journal.
                                if (pct != lastPct || now - lastLog > std::chrono::seconds(5)) {
                                    const double secs = std::chrono::duration<double>(now - lastLog).count();
                                    log::Info("Téléchargement : {} % ({}, {:.1f} Mo/s)", pct, dl.file,
                                              secs > 0.05 ? static_cast<double>(done - lastDone) / 1e6 / secs : 0.0);
                                    lastPct = pct;
                                    lastLog = now;
                                    lastDone = done;
                                }
                                return !st.stop_requested();
                            }, &err);
                        if (!ok && !st.stop_requested()) {
                            log::Info("Téléchargement de {} interrompu (essai {}/4) : {}", dl.file, attempt, err);
                            for (int i = 0; i < attempt * 50 && !st.stop_requested(); ++i) Sleep(100);
                        }
                    }
                    if (!ok) allOk = false;
                    before += dl.bytes;
                    if (st.stop_requested()) return;
                    // Les nouvelles oreilles sont là (les deux fichiers du 1.7B, ou du 0.6B) : chargées tout de suite.
                    const bool asrDone = asrMissing && !asrAnnounced && std::ranges::none_of(ordered, [&](const Download& d) {
                        return d.file.starts_with("Qwen3-ASR") && !std::filesystem::exists(
                            modelsDir / std::filesystem::path(std::u8string(d.file.begin(), d.file.end())));
                    });
                    if (asrDone && k + 1 < ordered.size()) {
                        asrAnnounced = true;
                        PostThreadMessageW(uiThread, WM_APP_MODELS_READY, 2, 0);
                    }
                }
                downloading = false;
                PostThreadMessageW(uiThread, WM_APP_MODELS_READY, allOk ? 1 : 0, asrMissing && !asrAnnounced ? 1 : 0);
            });
        }
    }

    // --- Overlay + avatar ---------------------------------------------------
    OverlayWindow overlay;
    OverlayWindow::Desc overlayDesc;
    overlayDesc.height += static_cast<int>(CaptionBar::kHeight);  // sous-titres sous le personnage
    if (!overlay.Create(instance, overlayDesc)) {
        MessageBoxW(nullptr, L"Impossible de créer l'overlay DirectX 11.", L"CompanionAI", MB_ICONERROR);
        return 1;
    }
    CartoonAvatar avatar;
    CaptionBar captionBar;
    StudioBoard studioBoard;
    float swingAngle = 0.f, swingVel = 0.f;
    D2D1_POINT_2F swingPivot{160.f, 60.f};
    bool wasHeld = false;
    std::string shownCaption;
    float shownCaptionAlpha = 0.f;
    if (!avatar.Load(root / L"assets" / L"avatar" / L"rig.json")) {
        MessageBoxW(nullptr, L"assets/avatar/rig.json introuvable ou invalide.", L"CompanionAI", MB_ICONERROR);
        return 1;
    }

    // --- Voix -----------------------------------------------------------------
    VoiceEngine voice;
    VoiceEngineConfig vcfg;
    vcfg.whisperModel = modelsDir / vplan.whisperFile;
    vcfg.whisperModelGaming = modelsDir / vplan.whisperGamingFile;
    vcfg.sttGpu = vplan.whisperGpu && cfg.gpuSafeStage < 2;  // mode prudent « processeur » : Whisper aussi
    if (*vplan.asrFile) {
        vcfg.asrModel = modelsDir / vplan.asrFile;
        vcfg.asrMmproj = modelsDir / vplan.asrMmproj;
        vcfg.asrModelGaming = modelsDir / vplan.asrGamingFile;
        vcfg.asrMmprojGaming = modelsDir / vplan.asrGamingMmproj;
        vcfg.asrGpu = vplan.whisperGpu && cfg.gpuSafeStage < 2 && vplan.asrFile != vplan.asrGamingFile;
    }
    // Gros modèle pas encore téléchargé : le léger en attendant ; LoadMissing le remplace dès qu'il arrive.
    vcfg.piperModel = root / L"assets" / L"models" / L"fr_FR-siwis-medium.onnx";
    vcfg.espeakDataDir = root / L"espeak-ng-data";
    vcfg.neural.library = root / L"qwen.dll";
    vcfg.vadModel = root / L"assets" / L"models" / SileroVad::kFile;
    vcfg.turnModel = root / L"assets" / L"models" / SmartTurn::kFile;
    {  // grande carte : le talker 1.7B (voix plus juste et plus nuancée), sinon 0.6B ; absent = l'autre en attendant
        const auto models = root / L"assets" / L"models";
        const std::filesystem::path big = models / vplan.talkerFile;
        vcfg.neural.talker = std::filesystem::exists(big) ? big : models / L"qwen-talker-0.6b-base-Q8_0.gguf";
        if (!std::filesystem::exists(vcfg.neural.talker)) vcfg.neural.talker = big;
    }
    vcfg.neural.codec = root / L"assets" / L"models" / L"qwen-tokenizer-12hz-Q8_0.gguf";
    vcfg.neural.voiceDir = root / L"assets" / L"voice" / L"omnis";
    // « Prends ma voix » : prises de l'utilisateur (enregistrées par lui, sur ce PC) si actives.
    if (const auto mine = DataDir() / L"voice" / L"toi"; std::filesystem::exists(mine / L"active") && std::filesystem::exists(mine / L"normal.wav"))
        vcfg.neural.voiceDir = mine;
    vcfg.neural.device = cfg.neuralVoiceDevice;
    vcfg.neuralEnabled = cfg.neuralVoice;
    vcfg.neuralInGame = cfg.neuralVoiceInGame;
    voice.Initialize(vcfg);
    voice.SetMood(cfg.fxIntensity);  // 0,5 = 9 bits, 35 % wet (rapport §4.B)
    voice.SetBaseSpeechRate(cfg.speechRate);
    voice.SetVoiceTempo(cfg.voiceTempo);
    voice.SetEmotionDetection(cfg.emotionDetection);
    voice.SetQuirks(vcfg.neural.voiceDir.filename() == L"toi" ? cfg.voiceQuirks * 0.3f : cfg.voiceQuirks);  // ta voix : moins de « bugs »
    voice.SetEmotionIntensity(0.4f + cfg.expressiveness);  // EXPRESSIVITÉ : gestes ET émotion dans la voix
    voice.SetMicEffect(cfg.micEffect);
    voice.SetPitchLife(cfg.pitchLife);
    Phrases phrases;  // répliques par ton (assets/persona/phrases.json)
    phrases.Load(root / L"assets" / L"persona" / L"phrases.json");
    phrases.SetTone(static_cast<Tone>(cfg.tone));
    const auto backchannels = [&phrases] {
        auto bank = BackchannelPhrases();
        for (auto& [kind, list] : bank)
            if (auto mine = phrases.All("backchannel." + kind); !mine.empty()) list = std::move(mine);
        return bank;
    };
    voice.PrepareBackchannels(backchannels());  // relances jouées sans latence

    // --- Cerveau --------------------------------------------------------------
    MemoryDB db;
    const auto dataDir = DataDir();
    db.Open(dataDir / L"companion.db");
    if (auto baseline = db.GetProfile("voice.baseline")) voice.LoadVoiceBaseline(*baseline);  // ta voix habituelle
    HttpClient http(cfg.userAgent);
    LocalBrain brain;
    brain.SetStateCacheDir(dataDir / L"brain-cache");  // photos d'état : réponses instantanées dès la 1re question
    PermissionGate gate(db, [&voice](const std::string& question) { voice.Speak(question); });
    WebResearcher web(http, cfg.wikis);
    // Soundboard : sons téléchargés à la demande, gardés sur ce PC seulement (jamais livrés avec le programme).
    Soundboard soundboard(http, dataDir / L"soundboard", NeuralVoice::kSampleRate);
    voice.SetSoundResolver([&soundboard](const std::string& name) { return soundboard.Get(name); });
    ClaudeClient claude(http, cfg.claudeModel, cfg.claudeEffort);
    GameCoach coach(http);
    ResourceGovernor governor;
    // « Ouvre Omnis Diffusion » / « lance le monteur » : OMNIS l'ouvre, puis passe tout seul en mode montage (petit cerveau).
    if (const auto od = FindDiffusionExe(cfg); !od.empty() && std::ranges::none_of(cfg.apps, [](const AppShortcut& a) { return a.name == "omnis diffusion"; }))
        cfg.apps.push_back({"omnis diffusion", {"diffusion", "monteur"}, log::Narrow(od.wstring()), ""});
    SystemControl system(governor, cfg.apps);
    WasapiLoopback loopback;
    OmnisAnalyzer analyzer;
    SelfTrainer trainer(cfg, dataDir);
    // Discord par ton micro : relais micro (+ sa voix) vers le câble virtuel, écoute du son de Discord.
    DiscordBridge discord;
    AgentOrchestrator orchestrator({cfg, governor, voice, db, brain, gate, web, claude, coach, system, loopback, analyzer, trainer,
                                    phrases, soundboard, dataDir, root / L"assets", &ProbeHardware, &discord, &http});

    std::atomic<SystemMode> mode{SystemMode::Interactive};
    governor.SetModeListener([&](SystemMode previous, SystemMode current) {
        mode = current;
        if (previous == SystemMode::Idle && current != SystemMode::Idle) orchestrator.OnComeback();
        voice.SetGamingMode(ModeLeger(current));  // jeu ou montage : voix et reconnaissance légères, carte rendue
        orchestrator.OnModeChanged(current);
        SetEcoQoS(current == SystemMode::Gaming);
        if (cfg.gameIsolation) SetGameIsolation(current == SystemMode::Gaming);
    });
    // Réactions et humeurs décidées par l'orchestrateur -> personnage (thread de rendu).
    AvatarCommands avatarCmds;
    orchestrator.SetAvatarCallbacks(
        [&avatarCmds](const std::string& clip) {
            std::scoped_lock lock(avatarCmds.mutex);
            avatarCmds.expressions.push_back(clip);
        },
        [&avatarCmds](const std::string& clip) {
            std::scoped_lock lock(avatarCmds.mutex);
            avatarCmds.mood = clip;
        });
    voice.SetBargeIn(cfg.bargeIn, [&orchestrator] { orchestrator.OnBargeIn(); });
    if (cfg.voiceActivity) voice.SetListenMode(ListenMode::VoiceActivity);
    overlay.SetLayout(cfg.avatarScale, cfg.avatarCorner);
    if (cfg.avatarX >= 0) overlay.SetPosition(cfg.avatarX, cfg.avatarY);  // là où tu l'as posé la dernière fois
    avatar.SetOpacity(cfg.avatarOpacity);

    const DWORD mainThread = GetCurrentThreadId();
    orchestrator.SetOpenSettingsCallback([mainThread] { PostThreadMessageW(mainThread, WM_APP_OPEN_SETTINGS, 0, 0); });
    // « Ferme-toi », « cache-toi » : comme les raccourcis Ctrl+Alt+Q / Ctrl+Alt+H.
    orchestrator.SetUiCommandCallback([mainThread](int hotkey) { PostThreadMessageW(mainThread, WM_HOTKEY, static_cast<WPARAM>(hotkey), 0); });

    bool userVisible = true;  // Ctrl+Alt+H ; en jeu, avatarInGame décide en plus
    bool running = true;

    // Fenêtre de réglages : enregistrement dans companion.json et application immédiate.
    ConfigWindow settings;
    const auto applySettings = [&](const CompanionConfig& edited) {
        // Seuls les champs de la fenêtre sont recopiés (les chemins résolus restent ceux de cfg).
        cfg.name = edited.name;
        cfg.avatarScale = edited.avatarScale;
        cfg.avatarOpacity = edited.avatarOpacity;
        if (cfg.avatarCorner != edited.avatarCorner) cfg.avatarX = cfg.avatarY = -1;  // nouveau coin choisi : il y retourne
        cfg.avatarCorner = edited.avatarCorner;
        cfg.expressiveness = edited.expressiveness;
        cfg.fxIntensity = edited.fxIntensity;
        cfg.speechRate = edited.speechRate;
        const bool toneChanged = cfg.tone != edited.tone;
        cfg.tone = edited.tone;
        cfg.backchannels = edited.backchannels;
        cfg.neuralVoice = edited.neuralVoice;
        cfg.voiceQuirks = edited.voiceQuirks;
        cfg.bargeIn = edited.bargeIn;
        cfg.emotionDetection = edited.emotionDetection;
        cfg.voiceActivity = edited.voiceActivity;
        cfg.autoTraining = edited.autoTraining;
        cfg.cloudEnabled = edited.cloudEnabled;
        cfg.cloudAsksPermission = edited.cloudAsksPermission;
        cfg.captions = edited.captions;
        cfg.expertAuto = edited.expertAuto;
        // Clé Claude : coffre de Windows (jamais companion.json) ; une clé saisie active le recours à Claude.
        if (!edited.claudeKeyEntry.empty()) {
            claude.SetApiKey(edited.claudeKeyEntry);
            cfg.cloudEnabled = true;
        } else if (edited.claudeKeyRemove) {
            claude.SetApiKey({});
        }
        SaveConfig(cfg, root / L"companion.json");
        voice.SetMood(cfg.fxIntensity);
        voice.SetBaseSpeechRate(cfg.speechRate);
        voice.SetEmotionDetection(cfg.emotionDetection);
        voice.SetNeuralVoice(cfg.neuralVoice, cfg.neuralVoiceInGame);
        voice.SetQuirks(cfg.voiceQuirks);
        voice.SetEmotionIntensity(0.4f + cfg.expressiveness);
        if (toneChanged) {
            phrases.SetTone(static_cast<Tone>(cfg.tone));
            voice.PrepareBackchannels(backchannels());
        }
        voice.SetBargeIn(cfg.bargeIn, [&orchestrator] { orchestrator.OnBargeIn(); });
        voice.SetListenMode(cfg.voiceActivity ? ListenMode::VoiceActivity : ListenMode::PushToTalk);
        overlay.SetLayout(cfg.avatarScale, cfg.avatarCorner);
        overlay.SetPosition(cfg.avatarX, cfg.avatarY);
        avatar.SetOpacity(cfg.avatarOpacity);
        orchestrator.UpdateConfig(cfg);
    };
    const auto settingsStatus = [&]() {
        ConfigStatus st;
        st.brainReady = std::filesystem::exists(cfg.llmModel);
        st.sttReady = voice.HasStt();
        st.ttsReady = voice.HasTts();
        st.neuralVoice = voice.HasNeuralVoice();
        st.claudeKey = claude.HasCredentials();
        const std::string baseline = voice.VoiceBaseline();
        st.voiceSamples = std::atoi(baseline.substr(0, baseline.find(';')).c_str());
        const EmotionEstimate e = orchestrator.LastEmotion();
        st.emotion = ToString(e.label);
        st.arousal = e.arousal;
        for (const auto& m : db.RecentMessages(60))
            if (m.role == "user" || m.role == "assistant") st.conversation.emplace_back(m.role, m.content);
        return st;
    };
    const auto openSettings = [&] {
        settings.Open(instance, cfg, root / L"assets" / L"fonts", root / L"assets" / L"avatar" / L"rig.json", applySettings,
                      settingsStatus);
    };

    // --- Lanceur : icône près de l'horloge + fenêtre « Omnis » --------------------------------
    // Les boutons font exactement ce que font les raccourcis (rien à retenir).
    LauncherWindow launcher;
    TrayIcon tray;
    std::filesystem::path diffusionExe;
    std::wstring videosLine;
    std::vector<validations::Attente> feux;  // ce qui attend ta réponse (pont/validations.json)
    auto launcherCacheAt = std::chrono::steady_clock::time_point{};
    const auto refreshLauncherCache = [&](bool force) {  // disque et registre : toutes les 10 s au plus
        const auto now = std::chrono::steady_clock::now();
        if (!force && now - launcherCacheAt < std::chrono::seconds(10)) return;
        launcherCacheAt = now;
        diffusionExe = FindDiffusionExe(cfg);
        videosLine = log::Widen(ContentResume(cfg));
        feux = cfg.contentStudio ? validations::Lire(ContentBridgeDir(cfg)) : std::vector<validations::Attente>{};
    };
    const auto launcherStatus = [&]() {
        refreshLauncherCache(false);
        LauncherStatus st;
        st.name = log::Widen(cfg.name);
        st.brainReady = std::filesystem::exists(cfg.llmModel);
        st.downloading = downloading.load();
        st.stt = voice.HasStt();
        st.tts = voice.HasTts();
        st.neural = voice.HasNeuralVoice();
        st.claudeKey = claude.HasCredentials();
        st.listening = voice.IsListening();
        st.speaking = voice.IsSpeaking();
        st.voiceActivity = voice.GetListenMode() == ListenMode::VoiceActivity;
        st.training = governor.Snapshot().backgroundWorkActive;
        st.avatarVisible = userVisible;
        st.autostart = AutostartEnabled();
        st.diffusionFound = !diffusionExe.empty();
        const SystemMode m = mode.load();
        st.mode = m == SystemMode::Gaming ? 1 : m == SystemMode::Studio ? 2 : m == SystemMode::Idle ? 3 : m == SystemMode::Montage ? 4 : 0;
        st.videos = videosLine;
        if (!feux.empty()) {  // la plus ancienne d'abord
            const auto& f = *std::min_element(feux.begin(), feux.end(), [](const auto& a, const auto& b) { return a.depuis < b.depuis; });
            st.feuN = static_cast<int>(feux.size());
            st.feuTitre = log::Widen(f.titre);
            st.feuQuestion = log::Widen(validations::Question(f.etape));
            st.feuSans = validations::SansPossible(f.etape);
            st.feuConversation = !validations::Conversation(ContentBridgeDir(cfg), f.id).empty();
        }
        return st;
    };
    const auto launcherAction = [&](LauncherView::Action a) {
        using A = LauncherView::Action;
        switch (a) {
            case A::Talk:
                if (voice.IsListening()) voice.EndListening();
                else voice.BeginListening();
                break;
            case A::ToggleAvatar: userVisible = !userVisible; break;
            case A::Settings: openSettings(); break;
            case A::Diffusion:
                refreshLauncherCache(true);
                if (!diffusionExe.empty())
                    ShellExecuteW(nullptr, L"open", diffusionExe.c_str(), nullptr, diffusionExe.parent_path().c_str(), SW_SHOWNORMAL);
                else
                    voice.Speak("Je trouve pas Omnis Diffusion sur ce PC. Installe-le, ou mets son chemin dans diffusionExe.");
                break;
            case A::Help: {
                const auto help = root / L"assets" / L"Aide.html";
                ShellExecuteW(nullptr, L"open", help.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
                break;
            }
            case A::Autostart: SetAutostart(!AutostartEnabled()); break;
            case A::FeuOui:
            case A::FeuSans:
            case A::FeuNon:
            case A::Conversation: {
                // Même vidéo que celle affichée : la plus ancienne qui attend ta réponse.
                if (feux.empty()) break;
                const auto f = *std::min_element(feux.begin(), feux.end(), [](const auto& x, const auto& y) { return x.depuis < y.depuis; });
                const std::filesystem::path pont = ContentBridgeDir(cfg);
                if (a == A::Conversation) {
                    const std::filesystem::path c = validations::Conversation(pont, f.id);
                    if (!c.empty()) ShellExecuteW(nullptr, L"open", c.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
                    break;
                }
                const char* rep = a == A::FeuOui ? "ok" : a == A::FeuSans ? "sans" : "non";
                const long long now = std::chrono::duration_cast<std::chrono::seconds>(std::chrono::system_clock::now().time_since_epoch()).count();
                if (validations::Repondre(pont, f.id, f.etape, rep, now))
                    log::Info("Launcher : ta réponse « {} » pour « {} » ({}) est dans le pont", rep, f.titre, f.etape);
                refreshLauncherCache(true);  // la suivante s'affiche tout de suite
                break;
            }
            case A::Quit:
                running = false;
                launcher.Close();
                break;
            default: break;
        }
    };
    const auto openLauncher = [&] { launcher.Open(instance, root / L"assets" / L"fonts", launcherAction, launcherStatus); };
    tray.Create(
        instance, openLauncher, launcherAction,
        [&] {
            refreshLauncherCache(false);
            return TrayMenuState{userVisible, voice.IsListening(), !diffusionExe.empty()};
        });

    std::atomic<bool> waveRequested{true};  // il salue au démarrage
    voice.SetTranscriptCallback([&orchestrator, &waveRequested](std::string text, EmotionEstimate emotion) {
        std::string lower(text);
        std::transform(lower.begin(), lower.end(), lower.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        if (lower.find("salut") != std::string::npos || lower.find("bonjour") != std::string::npos ||
            lower.find("coucou") != std::string::npos || lower.find("hello") != std::string::npos)
            waveRequested = true;  // il te rend ton salut
        orchestrator.OnTranscript(std::move(text), std::move(emotion));
    });

    orchestrator.Start();
    if (cfg.discordBridge) {
        DiscordBridgeConfig dc;
        dc.cableDevice = log::Widen(cfg.discordCableDevice);
        dc.micDevice = log::Widen(cfg.discordMicDevice);
        // Phrases des autres -> Whisper (file du moteur de voix) -> orchestrateur.
        // La phrase audio sert aussi à savoir QUI parle (empreinte de voix) : une copie suit la transcription.
        discord.Start(dc, [&voice, &orchestrator](std::vector<float> pcm, std::chrono::steady_clock::time_point end) {
            std::vector<float> copy = pcm;
            voice.TranscribeExternal(std::move(pcm), [&orchestrator, copy = std::move(copy), end](std::string text) mutable {
                orchestrator.OnCallSpeech(std::move(text), std::move(copy), end);
            });
        });
        voice.SetVoiceTap(&discord);  // sa voix (et ses bruitages) part dans le call quand il l'a rejoint
    }
    coach.Start();
    governor.Start();

    RegisterHotKey(nullptr, kHotkeyTalk, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 'C');
    RegisterHotKey(nullptr, kHotkeyToggle, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 'H');
    RegisterHotKey(nullptr, kHotkeyQuit, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 'Q');
    RegisterHotKey(nullptr, kHotkeyVad, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 'V');
    RegisterHotKey(nullptr, kHotkeySettings, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 'O');

    if (const auto it = cfg.soundEvents.find("greeting"); it != cfg.soundEvents.end() && soundboard.Has(it->second))
        voice.PlaySound(it->second);
    if (gpuGuard.Escalated()) {
        static const char* kSafe[] = {"",
            "La dernière fois, j'ai planté en utilisant ta carte graphique. Je passe en mode prudent : calculs plus courts sur la carte.",
            "J'ai encore planté sur la carte graphique. Cette fois, je réfléchis avec le processeur : un peu plus lent, mais stable.",
            "Toujours instable : je laisse complètement ta carte graphique tranquille, et je prends ma voix de secours."};
        voice.Speak(kSafe[cfg.gpuSafeStage]);
    } else if (!db.GetProfile("tour.done")) {
        // Premier lancement : trois choses à savoir, pas plus.
        voice.Speak("Salut, moi c'est Omnis ! Trois trucs à savoir. Un : parle-moi normalement, je comprends même si tu le dis "
                    "à ta façon. Deux : si t'es perdu, dis « qu'est-ce que tu sais faire ». Trois : tu peux m'attraper à la souris "
                    "pour me poser où tu veux.");
        db.SetProfile("tour.done", "1");
    } else {
        voice.Speak(phrases.Pick("greeting", {}, "Salut. Je suis en ligne."));
    }

    if (!silentStart) openLauncher();  // lancé à la main : la fenêtre « Omnis » ; avec Windows : l'icône seulement

    // --- Boucle principale : messages + rendu cadencé -------------------------
    using clock = std::chrono::steady_clock;
    auto last = clock::now();
    auto lastTalk = clock::time_point{};
    while (running) {
        const SystemMode m = mode.load();
        // L'animation est à 24 i/s (12 en jeu) : on se réveille au rythme de 24 Hz et l'avatar
        // dit lui-même quand une nouvelle image est due. Rien n'est redessiné entre deux images.
        // Avatar caché (jeu, ou Ctrl+Alt+H) : réveil 10 fois par seconde seulement, rien n'est dessiné.
        const auto frameBudget = overlay.IsVisible() ? std::chrono::microseconds(41'667) : std::chrono::microseconds(100'000);
        const auto waitMs =
            std::chrono::duration_cast<std::chrono::milliseconds>(frameBudget - (clock::now() - last)).count();
        MsgWaitForMultipleObjectsEx(0, nullptr, static_cast<DWORD>(std::max<long long>(0, waitMs)), QS_ALLINPUT,
                                    MWMO_INPUTAVAILABLE);

        MSG msg;
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
            if (msg.message == WM_QUIT) { running = false; break; }
            if (msg.message == WM_HOTKEY) {
                switch (static_cast<int>(msg.wParam)) {
                    case kHotkeyTalk:
                        if (voice.IsListening()) voice.EndListening();
                        else voice.BeginListening();
                        break;
                    case kHotkeyToggle: userVisible = !userVisible; break;
                    case kHotkeyQuit: running = false; break;
                    case kHotkeySettings: openSettings(); break;
                    case kHotkeyVad:
                        voice.SetListenMode(voice.GetListenMode() == ListenMode::PushToTalk ? ListenMode::VoiceActivity
                                                                                            : ListenMode::PushToTalk);
                        voice.Speak(voice.GetListenMode() == ListenMode::VoiceActivity ? "Je t'écoute en continu."
                                                                                       : "Retour au push-to-talk.");
                        break;
                }
                continue;
            }
            if (msg.message == WM_APP_OPEN_SETTINGS) {
                openSettings();
                continue;
            }
            if (msg.message == WM_APP_MODELS_READY) {  // modèles téléchargés : on les charge sans redémarrer
                if (msg.wParam == 3) {  // début : il prévient qu'il comprend moins bien en attendant
                    voice.Speak("Je télécharge mes nouvelles oreilles. En attendant, je risque de mal comprendre certains mots.");
                    continue;
                }
                voice.LoadMissing(cfg.neuralVoice);
                if (msg.wParam == 2) {  // la reconnaissance vocale est arrivée (le reste continue)
                    voice.Speak("Mes nouvelles oreilles sont prêtes, je te comprends beaucoup mieux maintenant.");
                    continue;
                }
                voice.PrepareBackchannels(backchannels());
                voice.Speak(msg.wParam ? (msg.lParam ? "Mes nouvelles oreilles sont prêtes, et j'ai tout ce qu'il me faut. On y va."
                                                     : "C'est bon, j'ai tout ce qu'il me faut. On y va.")
                                       : "Il me manque encore des fichiers, je réessaierai au prochain démarrage.");
                continue;
            }
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        if (!running) break;

        const auto now = clock::now();
        if (now - last < frameBudget) continue;
        const float dt = std::chrono::duration<float>(now - last).count();
        last = now;

        // État visuel : interaction en cours d'abord, puis contexte système. Un seul instantané par image.
        const SystemSnapshot sys = governor.Snapshot();
        voice.SetSystemLoad(sys.cpuLoad);  // atomique relâché : coût nul
        const AgentActivity activity = orchestrator.Activity();
        AvatarState state = AvatarState::Idle;
        if (voice.IsListening()) state = AvatarState::Listening;
        else if (downloading.load()) state = AvatarState::Training;  // il « télécharge son cerveau » (bandeau)
        else if (activity == AgentActivity::Researching || activity == AgentActivity::Cloud) state = AvatarState::Escalating;
        else if (sys.backgroundWorkActive) state = AvatarState::Training;
        else if (m == SystemMode::Gaming) state = AvatarState::Gaming;
        else if (m == SystemMode::Studio) state = AvatarState::Studio;
        avatar.SetState(state);
        if (waveRequested.exchange(false)) avatar.Wave();
        const bool sleeping = m == SystemMode::Idle && state == AvatarState::Idle;
        {
            std::scoped_lock lock(avatarCmds.mutex);
            for (const auto& clip : avatarCmds.expressions) avatar.Express(clip);
            avatarCmds.expressions.clear();
            // PC inactif depuis 5 min (et pas d'entraînement) : il pique du nez.
            avatar.SetMood(sleeping ? std::string("sleep") : avatarCmds.mood);
        }
        // Il écoute ta prod : il sort son tableau (vu-mètre) de derrière lui, et danse quand il y a vraiment du son.
        const float boardOut = studioBoard.Step(orchestrator.MeterVisible(), dt);
        const bool boardOn = !studioBoard.Hidden();
        float meterRms = -90.f, meterPeak = -90.f;
        if (boardOn) {
            std::tie(meterRms, meterPeak) = orchestrator.MeterLevels();
            if (meterRms > -30.f && !sleeping) avatar.SetMood("dance");
        }
        // Accessoires selon le contexte : jeu en cours, studio, entraînement, recherche, Claude, sommeil.
        {
            std::vector<std::string> contexts;
            const std::wstring game = governor.ActiveGame();
            if (game == L"cyberpunk2077.exe") contexts.push_back("cyberpunk");
            else if (game == L"league of legends.exe") contexts.push_back("lol");
            else if (!game.empty()) contexts.push_back("fps");
            if (m == SystemMode::Studio) contexts.push_back("studio");
            if (state == AvatarState::Training) contexts.push_back("train");
            if (activity == AgentActivity::Researching) contexts.push_back("research");
            if (activity == AgentActivity::Cloud) contexts.push_back("cloud");
            if (sleeping) contexts.push_back("sleep");
            avatar.SetContexts(contexts);
        }
        settings.Tick(dt);
        launcher.Tick(dt);
        {  // infobulle de l'icône : ce qu'il fait en ce moment
            const wchar_t* tip = voice.IsListening() ? L"Omnis — je t'écoute"
                                 : downloading.load() ? L"Omnis — je télécharge mes modèles"
                                 : sys.backgroundWorkActive ? L"Omnis — je m'entraîne"
                                 : m == SystemMode::Gaming ? L"Omnis — mode jeu"
                                 : m == SystemMode::Montage ? L"Omnis — mode montage (petit cerveau)"
                                                           : L"Omnis — en ligne";
            tray.SetTooltip(tip);
        }
        // En jeu, une fenêtre posée sur le jeu peut le sortir du « flip indépendant » (latence, FPS) :
        // l'avatar n'apparaît que quand il parle ou t'écoute (avatarInGame = 1), et disparaît 2 s après.
        const bool talking = voice.IsSpeaking() || voice.IsListening();
        if (talking) lastTalk = now;
        bool wantVisible = userVisible;
        if (m == SystemMode::Gaming)
            wantVisible = userVisible && (cfg.avatarInGame == 2 || (cfg.avatarInGame == 1 && now - lastTalk < std::chrono::seconds(2)));
        bool forceFrame = false;
        if (wantVisible != overlay.IsVisible()) {
            overlay.SetVisible(wantVisible);
            forceFrame = wantVisible;  // réapparition : une image tout de suite
        }
        // --- Le déplacer à la souris, comme un Mii sur la Wii ------------------------------------
        // Cliquable seulement quand le curseur est sur son corps et hors jeu (sinon les clics traversent).
        {
            POINT cur{};
            GetCursorPos(&cur);
            const RECT wr = overlay.ScreenRect();
            const float s = overlay.Scale();
            const float lx = static_cast<float>(cur.x - wr.left) / s, ly = static_cast<float>(cur.y - wr.top) / s;
            const bool onBody = lx > 70.f && lx < 250.f && ly > 20.f && ly < 412.f;
            overlay.SetInteractive(overlay.IsVisible() && m != SystemMode::Gaming && (onBody || overlay.Dragging()));
            // Balancier : il pend sous la main et part dans le sens inverse du mouvement, puis se calme en oscillant.
            const bool held = overlay.Dragging();
            const float target = held ? std::clamp(overlay.DragVelocityX() * 0.018f, -38.f, 38.f) : 0.f;
            swingVel += (-(swingAngle - target) * 70.f - swingVel * (held ? 9.f : 4.5f)) * std::min(dt, 0.05f);
            swingAngle += swingVel * std::min(dt, 0.05f);
            if (!held && std::abs(swingAngle) < 0.05f && std::abs(swingVel) < 0.5f) swingAngle = swingVel = 0.f;
            if (held) swingPivot = overlay.GrabPoint();
            avatar.SetSwing(swingAngle, swingPivot);
            avatar.SetHeld(held);  // bras en l'air, jambes qui gigotent
            if (held != wasHeld) {
                if (held) voice.PlaySound("woosh");  // bruitage s'il est installé, sinon rien
                wasHeld = held;
            }
            int dropX = 0, dropY = 0;
            if (overlay.TakeDropped(dropX, dropY)) {
                avatar.Express("land");  // il se pose : petit écrasement, rebond
                cfg.avatarX = dropX;
                cfg.avatarY = dropY;
                SaveConfig(cfg, root / L"companion.json");
            }
            if (held || swingAngle != 0.f) forceFrame = true;
        }
        // Sous-titres : ce qu'il dit, visible 2,5 s après la fin puis estompé en 0,6 s.
        const VoiceEngine::Caption caption = cfg.captions ? voice.CurrentCaption() : VoiceEngine::Caption{};
        const float captionAlpha = caption.text.empty() ? 0.f
                                   : caption.speaking  ? 1.f
                                                       : std::clamp(1.f - (caption.silentSeconds - 2.5f) / 0.6f, 0.f, 1.f);
        const bool captionChanged = caption.text != shownCaption || std::abs(captionAlpha - shownCaptionAlpha) > 0.02f;
        const bool newFrame = avatar.Update(dt, voice.VoiceRms()) || forceFrame || captionChanged || boardOn;

        if (newFrame && overlay.IsVisible()) {
            if (ID2D1DeviceContext* ctx = overlay.BeginFrame()) {
                studioBoard.Render(ctx, overlay.Scale(), boardOut, meterRms, meterPeak);  // avant lui : il sort de derrière
                avatar.Render(ctx, overlay.D2DFactory(), overlay.Scale());
                captionBar.Render(ctx, overlay.Scale(), {6.f, 424.f, 314.f, 420.f + CaptionBar::kHeight}, caption.text, captionAlpha);
                shownCaption = caption.text;
                shownCaptionAlpha = captionAlpha;
                if (!overlay.EndFrame()) {
                    avatar.ReleaseDeviceResources();
                    captionBar.ReleaseDeviceResources();
                    studioBoard.ReleaseDeviceResources();
                }
            }
        }
    }

    for (int id : {kHotkeyTalk, kHotkeyToggle, kHotkeyQuit, kHotkeyVad, kHotkeySettings}) UnregisterHotKey(nullptr, id);
    settings.Close();
    launcher.Close();
    tray.Destroy();
    governor.Stop();      // révoque un éventuel bail d'entraînement
    orchestrator.Stop();  // interrompt la génération en cours
    voice.SetVoiceTap(nullptr);
    discord.Stop();
    coach.Stop();
    voice.Shutdown();
    brain.Unload();
    db.Close();
    overlay.Destroy();
    if (singleInstance) CloseHandle(singleInstance);
    gpuGuard.End();  // fermeture propre : pas de mode prudent au prochain démarrage
    CoUninitialize();
    return 0;
}
