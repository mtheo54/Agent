#pragma once
// Modèles de tour de parole (ONNX, processeur, un cœur) :
//   - Silero VAD v5/v6 (MIT, ~2 Mo) : probabilité de parole par bloc de 32 ms (~0,1 ms de calcul) ;
//   - Smart Turn v3.2 (Pipecat, BSD-2, ~9 Mo) : probabilité que la phrase soit finie (~30-60 ms par pause).
// Fichiers absents ou ONNX désactivé : Ready() == false, et le découpage retombe sur l'énergie.

#include <filesystem>
#include <memory>
#include <span>
#include <vector>

namespace companion {

class SileroVad {
public:
    static constexpr const char* kFile = "silero_vad.onnx";
    static constexpr const char* kUrl = "https://huggingface.co/onnx-community/silero-vad/resolve/main/onnx/model.onnx";
    static constexpr unsigned long long kBytes = 2243022ull;

    SileroVad();
    ~SileroVad();
    bool Load(const std::filesystem::path& model);
    [[nodiscard]] bool Ready() const noexcept;
    float Prob(std::span<const float> chunk512);  // 16 kHz, 512 échantillons
    void Reset() noexcept;                        // nouvel état (nouvelle écoute)

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

class SmartTurn {
public:
    static constexpr const char* kFile = "smart-turn-v3.2-cpu.onnx";
    static constexpr const char* kUrl = "https://huggingface.co/pipecat-ai/smart-turn-v3/resolve/main/smart-turn-v3.2-cpu.onnx";
    static constexpr unsigned long long kBytes = 8679182ull;

    SmartTurn();
    ~SmartTurn();
    bool Load(const std::filesystem::path& model);
    [[nodiscard]] bool Ready() const noexcept;
    float Complete(const std::vector<float>& pcm16k);  // 0..1 ; -1 en cas d'erreur

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace companion
