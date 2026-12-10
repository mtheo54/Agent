// Aperçu du lanceur sans fenêtre : LauncherView rendu dans une image PNG (Direct2D sur bitmap WIC).
// Sert à vérifier le dessin hors de Windows (MinGW + Wine) et à produire les captures de la doc.
//   launcherdemo.exe <dossier des polices> <sortie.png> [etat]
//   etat : normal (défaut), ecoute, telechargement, jeu, survol
#include "ui/LauncherView.hpp"

#include <wincodec.h>
#include <wrl/client.h>

#include <cstdio>
#include <string>

using Microsoft::WRL::ComPtr;
using companion::LauncherStatus;
using companion::LauncherView;

int wmain(int argc, wchar_t** argv) {
    if (argc < 3) {
        std::fwprintf(stderr, L"usage : launcherdemo <polices> <sortie.png> [normal|ecoute|telechargement|jeu|survol|feu]\n");
        return 2;
    }
    const std::wstring state = argc > 3 ? argv[3] : L"normal";
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    const float scale = 2.f;  // capture nette (écran 200 %)
    const UINT w = static_cast<UINT>(LauncherView::kWidth * scale), h = static_cast<UINT>(LauncherView::kHeight * scale);

    ComPtr<ID2D1Factory1> factory;
    ComPtr<IDWriteFactory> dwrite;
    ComPtr<IWICImagingFactory> wic;
    if (FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, __uuidof(ID2D1Factory1), nullptr,
                                 reinterpret_cast<void**>(factory.GetAddressOf()))) ||
        FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), reinterpret_cast<IUnknown**>(dwrite.GetAddressOf()))) ||
        FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic)))) {
        std::fwprintf(stderr, L"fabriques Direct2D / DirectWrite / WIC indisponibles\n");
        return 1;
    }
    ComPtr<IWICBitmap> bitmap;
    wic->CreateBitmap(w, h, GUID_WICPixelFormat32bppPBGRA, WICBitmapCacheOnLoad, &bitmap);
    ComPtr<ID2D1RenderTarget> rt;
    const auto props = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_DEFAULT,
                                                    D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED), 96.f, 96.f);
    if (HRESULT hr = factory->CreateWicBitmapRenderTarget(bitmap.Get(), props, &rt); FAILED(hr)) {
        std::fwprintf(stderr, L"cible WIC refusée (0x%08lx)\n", static_cast<unsigned long>(hr));
        return 1;
    }
    ComPtr<ID2D1DeviceContext> ctx;
    if (FAILED(rt.As(&ctx))) {
        std::fwprintf(stderr, L"pas de ID2D1DeviceContext\n");
        return 1;
    }

    LauncherView view;
    view.Init(factory.Get(), dwrite.Get(), argv[1]);
    LauncherStatus st;
    st.brainReady = st.stt = st.tts = st.neural = true;
    st.claudeKey = true;
    st.autostart = true;
    st.diffusionFound = true;
    st.videos = L"7 proposées · 1 à l'atelier · 3 publiées";
    if (state == L"ecoute") {
        st.listening = true;
    } else if (state == L"telechargement") {
        st.brainReady = st.stt = st.neural = false;
        st.downloading = true;
        st.claudeKey = false;
        st.diffusionFound = false;
        st.autostart = false;
        st.videos = L"aucune pour l'instant";
    } else if (state == L"feu") {
        st.videos = L"5 proposées · 2 à l'atelier · 3 publiées";
        st.feuN = 3;
        st.feuTitre = L"Mon ventilateur me déteste";
        st.feuQuestion = L"Envoyer les prompts acceptés chez Google ?";
        st.feuSans = st.feuConversation = true;
    } else if (state == L"jeu") {
        st.mode = 1;
        st.avatarVisible = false;
        st.voiceActivity = true;
    }
    view.SetStatus(st);
    view.Tick(0.2f);
    if (state == L"survol") view.MouseMove(150.f, 670.f);  // tuile RÉGLAGES
    if (state == L"feu") view.MouseMove(94.f, 523.f);      // bouton OUI

    rt->BeginDraw();
    view.Render(ctx.Get(), scale);
    if (HRESULT hr = rt->EndDraw(); FAILED(hr)) {
        std::fwprintf(stderr, L"EndDraw a échoué (0x%08lx)\n", static_cast<unsigned long>(hr));
        return 1;
    }

    ComPtr<IWICStream> stream;
    ComPtr<IWICBitmapEncoder> enc;
    ComPtr<IWICBitmapFrameEncode> frame;
    wic->CreateStream(&stream);
    if (FAILED(stream->InitializeFromFilename(argv[2], GENERIC_WRITE))) {
        std::fwprintf(stderr, L"impossible d'écrire %ls\n", argv[2]);
        return 1;
    }
    wic->CreateEncoder(GUID_ContainerFormatPng, nullptr, &enc);
    enc->Initialize(stream.Get(), WICBitmapEncoderNoCache);
    enc->CreateNewFrame(&frame, nullptr);
    frame->Initialize(nullptr);
    frame->SetSize(w, h);
    WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppPBGRA;
    frame->SetPixelFormat(&fmt);
    frame->WriteSource(bitmap.Get(), nullptr);
    frame->Commit();
    enc->Commit();
    std::fwprintf(stdout, L"ok\n");
    return 0;
}
