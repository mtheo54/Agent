#pragma once
// TurnSegmenter : découpe le micro en tours de parole, comme un humain qui attend que tu aies FINI ta phrase.
//
// Ancienne méthode (énergie + 700 ms de silence) : coupée net à la moindre hésitation (« euh… »), déclenchée par un
// clavier, un ventilo ou de la musique. Ici, l'état de l'art des assistants vocaux (Pipecat, LiveKit) :
//   1. Silero VAD (réseau de neurones, MIT) : probabilité de PAROLE toutes les 32 ms, insensible aux bruits non vocaux ;
//   2. Smart Turn v3 (Pipecat, BSD-2, 23 langues dont le français) : à chaque pause, il écoute l'intonation et les
//      derniers mots pour dire si la phrase est FINIE (« … tu peux m'aider ? ») ou pas (« et du coup je voulais… »).
//      Finie : réponse dès 250 ms de silence (plus rapide qu'avant). Pas finie : il attend, jusqu'à 2 s.
// Sans les modèles : repli sur l'énergie (plancher de bruit adaptatif) et 700 ms de silence, comme avant.
// Logique pure : les modèles sont passés en fonctions (testable sans ONNX).

#include <algorithm>
#include <chrono>
#include <cmath>
#include <functional>
#include <future>
#include <optional>
#include <span>
#include <vector>

namespace companion {

class TurnSegmenter {
public:
    static constexpr int kRate = 16000;
    static constexpr size_t kChunk = 512;  // 32 ms (taille imposée par Silero à 16 kHz)
    static constexpr int kChunkMs = 32;

    struct Params {
        float startProb = 0.5f;     // parole sûre
        float stopProb = 0.35f;     // en dessous : silence (hystérésis)
        int startChunks = 3;        // ~96 ms de parole pour démarrer
        int preRollMs = 320;        // gardé avant le démarrage (début des mots)
        int quickEndMs = 256;       // pause courte : on demande à Smart Turn
        int recheckMs = 800;        // pause plus longue : on redemande (le silence final change l'avis)
        int maxPauseMs = 2000;      // phrase « pas finie » : on coupe quand même après 2 s
        int fallbackEndMs = 700;    // sans Smart Turn
        float completeProb = 0.5f;
        size_t maxSamples = kRate * 30;
    };

    // vad(32 ms) -> probabilité de parole ; turn(segment) -> probabilité que la phrase soit finie. Vides = repli.
    using VadFn = std::function<float(std::span<const float>)>;
    using TurnFn = std::function<float(std::vector<float>)>;

    TurnSegmenter() = default;
    explicit TurnSegmenter(Params p) : p_(p) {}
    void SetModels(VadFn vad, TurnFn turn) {
        vad_ = std::move(vad);
        turn_ = std::move(turn);
        Reset();
    }
    void SetAsync(bool async) { async_ = async; }  // tests : appel direct

    // Renvoie le segment complet quand un tour de parole se termine.
    std::optional<std::vector<float>> Feed(std::span<const float> in) {
        std::optional<std::vector<float>> done;
        for (float v : in) {
            chunk_.push_back(v);
            if (chunk_.size() == kChunk) {
                if (auto seg = ProcessChunk()) done = std::move(seg);
                chunk_.clear();
            }
        }
        return done;
    }

    void Reset() {
        inSpeech_ = false;
        above_ = silenceMs_ = 0;
        asked_ = 0;
        incomplete_ = false;
        stale_ = false;
        pending_ = {};
        preRoll_.clear();
        segment_.clear();
        chunk_.clear();
        if (vadReset_) vadReset_();
    }
    void SetVadReset(std::function<void()> f) { vadReset_ = std::move(f); }
    [[nodiscard]] bool InSpeech() const noexcept { return inSpeech_; }
    [[nodiscard]] float LastProb() const noexcept { return lastProb_; }
    // Pourquoi le dernier tour s'est terminé (journal) : 'T' Smart Turn, 'P' pause max, 'S' silence (repli), 'L' longueur.
    [[nodiscard]] char LastEnd() const noexcept { return lastEnd_; }
    [[nodiscard]] float LastTurnProb() const noexcept { return lastTurnProb_; }

    // Probabilité de parole d'un bloc quelconque (interruption pendant qu'Omnis parle), sans toucher au découpage.
    // -1 : pas encore 32 ms d'audio.
    float Probe(std::span<const float> in) {
        float best = -1.f;
        for (float v : in) {
            probe_.push_back(v);
            if (probe_.size() == kChunk) {
                best = std::max(best, vad_ ? vad_(probe_) : EnergyProb(probe_, false));
                probe_.clear();
            }
        }
        return best;
    }

private:
    float EnergyProb(std::span<const float> c, bool track) {
        double sum = 0;
        for (float v : c) sum += static_cast<double>(v) * v;
        const float rms = static_cast<float>(std::sqrt(sum / static_cast<double>(c.size())));
        const float threshold = std::max(noiseFloor_ * 3.5f, 0.008f);
        // Le plancher descend vite et monte lentement : il suit le bruit de fond, pas la voix.
        if (track && !inSpeech_) noiseFloor_ += (rms - noiseFloor_) * (rms < noiseFloor_ ? 0.15f : 0.003f);
        return rms > threshold ? 1.f : rms > threshold * 0.8f ? 0.4f : 0.f;
    }

    std::optional<std::vector<float>> Finish(char why) {
        std::vector<float> out = std::move(segment_);
        // On garde 300 ms de silence final : la reconnaissance n'a pas à écouter 2 s de rien.
        const size_t extra = static_cast<size_t>(std::max(0, silenceMs_ - 300)) * kRate / 1000;
        if (extra < out.size()) out.resize(out.size() - extra);
        lastEnd_ = why;
        Reset();
        return out;
    }

    void Ask() {
        ++asked_;
        if (!async_) {
            ready_ = turn_(segment_);
            hasReady_ = true;
            return;
        }
        pending_ = std::async(std::launch::async, turn_, segment_);
    }

    std::optional<std::vector<float>> ProcessChunk() {
        const float prob = vad_ ? vad_(chunk_) : EnergyProb(chunk_, true);
        lastProb_ = prob;
        const size_t preRoll = static_cast<size_t>(p_.preRollMs) * kRate / 1000;
        if (!inSpeech_) {
            preRoll_.insert(preRoll_.end(), chunk_.begin(), chunk_.end());
            if (preRoll_.size() > preRoll) preRoll_.erase(preRoll_.begin(), preRoll_.end() - static_cast<std::ptrdiff_t>(preRoll));
            above_ = prob >= p_.startProb ? above_ + 1 : 0;
            if (above_ >= p_.startChunks) {
                inSpeech_ = true;
                silenceMs_ = 0;
                segment_ = std::move(preRoll_);
                preRoll_.clear();
            }
            return std::nullopt;
        }
        segment_.insert(segment_.end(), chunk_.begin(), chunk_.end());
        if (segment_.size() >= p_.maxSamples) return Finish('L');
        if (prob >= p_.stopProb) {  // il reparle : la pause ne compte plus, l'avis non plus
            stale_ = stale_ || pending_.valid();  // avis en cours sur l'ancienne pause : il sera ignoré
            silenceMs_ = 0;
            asked_ = 0;
            incomplete_ = false;
            hasReady_ = false;
            return std::nullopt;
        }
        silenceMs_ += kChunkMs;
        if (!turn_) return silenceMs_ >= p_.fallbackEndMs ? Finish('S') : std::nullopt;

        // Réponse de Smart Turn arrivée ?
        if (pending_.valid() && pending_.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
            ready_ = pending_.get();
            hasReady_ = !stale_;
            stale_ = false;
        }
        if (hasReady_) {
            hasReady_ = false;
            lastTurnProb_ = ready_;
            if (ready_ >= p_.completeProb) return Finish('T');
            incomplete_ = true;
        }
        if (!pending_.valid()) {
            if (asked_ == 0 && silenceMs_ >= p_.quickEndMs) Ask();
            else if (asked_ == 1 && incomplete_ && silenceMs_ >= p_.recheckMs) Ask();
            if (hasReady_) {  // appel direct (tests)
                hasReady_ = false;
                lastTurnProb_ = ready_;
                if (ready_ >= p_.completeProb) return Finish('T');
                incomplete_ = true;
            }
        }
        if (silenceMs_ >= p_.maxPauseMs) return Finish('P');
        return std::nullopt;
    }

    Params p_;
    VadFn vad_;
    TurnFn turn_;
    std::function<void()> vadReset_;
    bool async_ = true;
    float noiseFloor_ = 0.005f, lastProb_ = 0.f, lastTurnProb_ = -1.f, ready_ = 0.f;
    bool inSpeech_ = false, incomplete_ = false, hasReady_ = false, stale_ = false;
    int above_ = 0, silenceMs_ = 0, asked_ = 0;
    char lastEnd_ = 0;
    std::future<float> pending_;
    std::vector<float> chunk_, probe_, preRoll_, segment_;
};

}  // namespace companion
