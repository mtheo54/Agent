#include "audio/TurnModels.hpp"

#include "audio/WhisperMel.hpp"
#include "core/Log.hpp"

#include <algorithm>
#include <array>
#include <mutex>

#if COMPANION_WITH_ONNX
#include <onnxruntime_cxx_api.h>
#endif

namespace companion {

#if COMPANION_WITH_ONNX
namespace {
std::unique_ptr<Ort::Session> OpenSession(Ort::Env& env, const std::filesystem::path& model, const char* who) {
    if (!std::filesystem::exists(model)) return nullptr;
    try {
        Ort::SessionOptions so;
        so.SetIntraOpNumThreads(1);  // un cœur : jamais en concurrence avec un jeu
        so.SetInterOpNumThreads(1);
        so.SetExecutionMode(ExecutionMode::ORT_SEQUENTIAL);
        so.SetGraphOptimizationLevel(GraphOptimizationLevel::ORT_ENABLE_ALL);
        auto s = std::make_unique<Ort::Session>(env, model.c_str(), so);
        log::Info("{}: modèle chargé", who);
        return s;
    } catch (const Ort::Exception& e) {
        log::Info("{}: {}", who, e.what());
        return nullptr;
    }
}
}  // namespace

struct SileroVad::Impl {
    Ort::Env env{ORT_LOGGING_LEVEL_WARNING, "silero-vad"};
    std::unique_ptr<Ort::Session> session;
    std::array<float, 2 * 128> state{};
    std::array<float, 64 + 512> input{};  // 64 échantillons de contexte + le bloc
    std::mutex mutex;
};

SileroVad::SileroVad() : impl_(std::make_unique<Impl>()) {}
SileroVad::~SileroVad() = default;
bool SileroVad::Load(const std::filesystem::path& model) {
    if (!impl_->session) impl_->session = OpenSession(impl_->env, model, "SileroVad");
    return impl_->session != nullptr;
}
bool SileroVad::Ready() const noexcept { return impl_->session != nullptr; }
void SileroVad::Reset() noexcept {
    std::scoped_lock lock(impl_->mutex);
    impl_->state.fill(0.f);
    impl_->input.fill(0.f);
}

float SileroVad::Prob(std::span<const float> chunk) {
    auto& d = *impl_;
    if (!d.session || chunk.size() != 512) return 0.f;
    std::scoped_lock lock(d.mutex);
    std::copy(chunk.begin(), chunk.end(), d.input.begin() + 64);
    try {
        auto mem = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
        const std::array<int64_t, 2> inShape{1, 64 + 512};
        const std::array<int64_t, 3> stShape{2, 1, 128};
        int64_t sr = 16000;
        std::array<Ort::Value, 3> in{
            Ort::Value::CreateTensor<float>(mem, d.input.data(), d.input.size(), inShape.data(), inShape.size()),
            Ort::Value::CreateTensor<float>(mem, d.state.data(), d.state.size(), stShape.data(), stShape.size()),
            Ort::Value::CreateTensor<int64_t>(mem, &sr, 1, nullptr, 0)};
        static const char* inNames[] = {"input", "state", "sr"};
        static const char* outNames[] = {"output", "stateN"};
        auto out = d.session->Run(Ort::RunOptions{nullptr}, inNames, in.data(), 3, outNames, 2);
        const float p = out[0].GetTensorData<float>()[0];
        const float* st = out[1].GetTensorData<float>();
        std::copy(st, st + d.state.size(), d.state.begin());
        std::copy(chunk.end() - 64, chunk.end(), d.input.begin());  // contexte du prochain bloc
        return p;
    } catch (const Ort::Exception& e) {
        log::Info("SileroVad: {}", e.what());
        return 0.f;
    }
}

struct SmartTurn::Impl {
    Ort::Env env{ORT_LOGGING_LEVEL_WARNING, "smart-turn"};
    std::unique_ptr<Ort::Session> session;
    WhisperMel mel;
};

SmartTurn::SmartTurn() : impl_(std::make_unique<Impl>()) {}
SmartTurn::~SmartTurn() = default;
bool SmartTurn::Load(const std::filesystem::path& model) {
    if (!impl_->session) impl_->session = OpenSession(impl_->env, model, "SmartTurn");
    return impl_->session != nullptr;
}
bool SmartTurn::Ready() const noexcept { return impl_->session != nullptr; }

float SmartTurn::Complete(const std::vector<float>& pcm) {
    auto& d = *impl_;
    if (!d.session) return -1.f;
    std::vector<float> feats = d.mel.Compute(pcm, 8);
    try {
        auto mem = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
        const std::array<int64_t, 3> shape{1, WhisperMel::kMel, 800};
        Ort::Value in = Ort::Value::CreateTensor<float>(mem, feats.data(), feats.size(), shape.data(), shape.size());
        static const char* inName = "input_features";
        static const char* outName = "logits";
        auto out = d.session->Run(Ort::RunOptions{nullptr}, &inName, &in, 1, &outName, 1);
        return out[0].GetTensorData<float>()[0];  // déjà passée par la sigmoïde
    } catch (const Ort::Exception& e) {
        log::Info("SmartTurn: {}", e.what());
        return -1.f;
    }
}
#else
struct SileroVad::Impl {};
SileroVad::SileroVad() : impl_(std::make_unique<Impl>()) {}
SileroVad::~SileroVad() = default;
bool SileroVad::Load(const std::filesystem::path&) { return false; }
bool SileroVad::Ready() const noexcept { return false; }
void SileroVad::Reset() noexcept {}
float SileroVad::Prob(std::span<const float>) { return 0.f; }
struct SmartTurn::Impl {};
SmartTurn::SmartTurn() : impl_(std::make_unique<Impl>()) {}
SmartTurn::~SmartTurn() = default;
bool SmartTurn::Load(const std::filesystem::path&) { return false; }
bool SmartTurn::Ready() const noexcept { return false; }
float SmartTurn::Complete(const std::vector<float>&) { return -1.f; }
#endif

}  // namespace companion
