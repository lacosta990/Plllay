#include <jni.h>
#include <android/log.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES2/gl2.h>
#include <aaudio/AAudio.h>
#include <dlfcn.h>
#include <pthread.h>
#include <unistd.h>
#include <time.h>
#include <sys/prctl.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "libretro.h"

namespace {

constexpr const char* kTag = "Sollor";
constexpr uint32_t kAudioRingFrames = 32768;

#define LOGD(...) __android_log_print(ANDROID_LOG_DEBUG, kTag, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, kTag, __VA_ARGS__)

struct Frontend;

static std::mutex g_mutex;
static Frontend* g_frontend = nullptr;
static JavaVM* g_vm = nullptr;

struct CoreApi {
    void* handle = nullptr;
    bool ownsHandle = true;
    void (*retro_init)(void) = nullptr;
    void (*retro_deinit)(void) = nullptr;
    unsigned (*retro_api_version)(void) = nullptr;
    void (*retro_get_system_info)(struct retro_system_info*) = nullptr;
    void (*retro_get_system_av_info)(struct retro_system_av_info*) = nullptr;
    void (*retro_set_environment)(retro_environment_t) = nullptr;
    void (*retro_set_video_refresh)(retro_video_refresh_t) = nullptr;
    void (*retro_set_audio_sample)(retro_audio_sample_t) = nullptr;
    void (*retro_set_audio_sample_batch)(retro_audio_sample_batch_t) = nullptr;
    void (*retro_set_input_poll)(retro_input_poll_t) = nullptr;
    void (*retro_set_input_state)(retro_input_state_t) = nullptr;
    bool (*retro_load_game)(const struct retro_game_info*) = nullptr;
    void (*retro_unload_game)(void) = nullptr;
    void (*retro_run)(void) = nullptr;
    void (*retro_set_controller_port_device)(unsigned, unsigned) = nullptr;
    size_t (*retro_serialize_size)(void) = nullptr;
    bool (*retro_serialize)(void*, size_t) = nullptr;
    bool (*retro_unserialize)(const void*, size_t) = nullptr;
};

struct Frontend {
    JavaVM* vm = nullptr;
    jobject listener = nullptr;
    jclass listenerClass = nullptr;
    jmethodID onReady = nullptr;
    jmethodID onError = nullptr;

    ANativeWindow* window = nullptr;
    std::string corePath;
    std::string romPath;
    std::string systemDir;
    std::string saveDir;

    std::atomic<bool> running{false};
    std::atomic<bool> paused{false};
    std::atomic<uint32_t> buttons{0};
    std::atomic<float> analog[4]{};
    std::atomic<float> currentFps{0.0f};
    std::string lastError;

    std::string autoSavePath;
    std::atomic<bool> autoSaveEnabled{false};
    std::atomic<int> autoSaveIntervalMs{0};
    std::atomic<int64_t> lastAutoSaveMs{0};
    std::atomic<int> geometryScale{100};
    std::atomic<int> geometryOffsetX{0};
    std::atomic<int> geometryOffsetY{0};

    std::mutex commandMutex;
    std::condition_variable commandCv;
    int pendingCommand = 0; // 1 save, 2 load
    std::string pendingCommandPath;
    bool commandDone = false;
    bool commandResult = false;

    pthread_t thread{};
    bool threadStarted = false;

    CoreApi core;
    bool coreInitialized = false;
    bool gameLoaded = false;

    EGLDisplay eglDisplay = EGL_NO_DISPLAY;
    EGLSurface eglSurface = EGL_NO_SURFACE;
    EGLContext eglContext = EGL_NO_CONTEXT;
    GLuint program = 0;
    GLuint texture = 0;
    GLuint hwFbo = 0;
    GLuint hwColor = 0;
    GLuint hwDepth = 0;
    GLint attrPos = -1;
    GLint attrTex = -1;
    GLint uniformTex = -1;
    GLint uniformTexScale = -1;
    GLint uniformFlip = -1;
    int hwW = 0;
    int hwH = 0;
    int texW = 0;
    int texH = 0;
    bool tex565 = false;

    int pixelFormat = RETRO_PIXEL_FORMAT_RGB565;
    float aspectRatio = 4.0f / 3.0f;
    double targetFps = 60.0;
    int aspectMode = 0;
    int filterMode = 0;
    bool dithering = false;
    bool enhancedResolution = false;
    bool frameskip = false;
    bool perspectiveCorrection = false;
    bool hwEnabled = false;
    struct retro_hw_render_callback hwRender{};

    std::vector<uint8_t> frameBuf;
    std::vector<uint8_t> uploadBuf;
    int frameW = 0;
    int frameH = 0;

    AAudioStream* audio = nullptr;
    std::atomic<bool> audioEnabled{false};
    int sampleRate = 44100;
    std::vector<int16_t> ring;
    std::atomic<uint32_t> writePos{0};
    std::atomic<uint32_t> readPos{0};

    Frontend() : ring(kAudioRingFrames * 2, 0) {
        for (auto& a : analog) a.store(0.0f);
    }
};

// ---------------------------------------------------------------------------
// JNI callbacks into the activity
// ---------------------------------------------------------------------------

static void notifyReady(Frontend* f, JNIEnv* env) {
    if (!f || !env || !f->listener || !f->onReady) return;
    env->CallVoidMethod(f->listener, f->onReady);
    if (env->ExceptionCheck()) env->ExceptionClear();
}

static void notifyError(Frontend* f, JNIEnv* env, const std::string& message) {
    LOGW("GAME_NATIVE_ERROR %s", message.c_str());
    if (!f || !env || !f->listener || !f->onError) return;
    jstring js = env->NewStringUTF(message.c_str());
    if (js) {
        env->CallVoidMethod(f->listener, f->onError, js);
        env->DeleteLocalRef(js);
    }
    if (env->ExceptionCheck()) env->ExceptionClear();
}

// ---------------------------------------------------------------------------
// Core environment
// ---------------------------------------------------------------------------

static void coreLog(enum retro_log_level level, const char* fmt, ...) {
    char buf[1024];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    int priority = ANDROID_LOG_DEBUG;
    if (level == RETRO_LOG_WARN) priority = ANDROID_LOG_WARN;
    else if (level == RETRO_LOG_ERROR) priority = ANDROID_LOG_ERROR;
    __android_log_print(priority, kTag, "CORE %s", buf);
}

static const char* variableOverride(Frontend* f, const char* key) {
    if (!key || !f) return nullptr;
    if (!strcmp(key, "pcsx_rearmed_dithering")) return f->dithering ? "enabled" : "disabled";
    if (!strcmp(key, "pcsx_rearmed_neon_enhancement_enable")) return f->enhancedResolution ? "enabled" : "disabled";
    if (!strcmp(key, "pcsx_rearmed_frameskip_type")) return f->frameskip ? "auto" : "disabled";
    if (!strcmp(key, "pcsx_rearmed_drc")) return "enabled";
    if (!strcmp(key, "pcsx_rearmed_bios")) return "auto";
    if (f->perspectiveCorrection) {
        if (!strcmp(key, "beetle_psx_hw_renderer")) return "hardware_gl";
        if (!strcmp(key, "beetle_psx_hw_pgxp_mode")) return "memory only";
        if (!strcmp(key, "beetle_psx_hw_pgxp_texture")) return "enabled";
        if (!strcmp(key, "beetle_psx_hw_internal_resolution"))
            return f->enhancedResolution ? "2x" : "1x(native)";
        if (!strcmp(key, "beetle_psx_hw_dither_mode"))
            return f->dithering ? "1x(native)" : "disabled";
        if (!strcmp(key, "beetle_psx_hw_cpu_dynarec")) return "execute";
        if (!strcmp(key, "beetle_psx_hw_filter")) return f->filterMode == 1 ? "nearest" : "bilinear";
    }
    return nullptr;
}

static uintptr_t hwGetCurrentFramebuffer() {
    Frontend* f = g_frontend;
    return f && f->hwFbo ? (uintptr_t)f->hwFbo : 0;
}

static retro_proc_address_t hwGetProcAddress(const char* name) {
    return (retro_proc_address_t)eglGetProcAddress(name);
}

static bool environmentCallback(unsigned cmd, void* data) {
    Frontend* f = g_frontend;
    if (!f) return false;
    switch (cmd) {
        case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
            if (data) *(const char**)data = f->systemDir.c_str();
            return data != nullptr;
        case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY:
            if (data) *(const char**)data = f->saveDir.c_str();
            return data != nullptr;
        case RETRO_ENVIRONMENT_GET_CORE_ASSETS_DIRECTORY:
            if (data) *(const char**)data = f->systemDir.c_str();
            return data != nullptr;
        case RETRO_ENVIRONMENT_GET_LIBRETRO_PATH:
            if (data) *(const char**)data = f->corePath.c_str();
            return data != nullptr;
        case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT:
            if (!data) return false;
            f->pixelFormat = *(const int*)data;
            LOGD("CORE_PIXEL_FORMAT %d", f->pixelFormat);
            return true;
        case RETRO_ENVIRONMENT_GET_CAN_DUPE:
            if (data) *(bool*)data = true;
            return data != nullptr;
        case RETRO_ENVIRONMENT_GET_INPUT_DEVICE_CAPABILITIES:
            if (data) *(uint64_t*)data = (1ULL << RETRO_DEVICE_JOYPAD) | (1ULL << RETRO_DEVICE_ANALOG);
            return data != nullptr;
        case RETRO_ENVIRONMENT_GET_VARIABLE: {
            auto* var = (struct retro_variable*)data;
            if (!var || !var->key) return false;
            const char* value = variableOverride(f, var->key);
            if (!value) return false;
            var->value = value;
            return true;
        }
        case RETRO_ENVIRONMENT_SET_VARIABLES:
            return true;
        case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE:
            if (data) *(bool*)data = false;
            return true;
        case RETRO_ENVIRONMENT_GET_LOG_INTERFACE:
            if (data) ((struct retro_log_callback*)data)->log = coreLog;
            return data != nullptr;
        case RETRO_ENVIRONMENT_SET_MESSAGE: {
            auto* msg = (struct retro_message*)data;
            if (msg && msg->msg) LOGD("CORE_MSG %s", msg->msg);
            return true;
        }
        case RETRO_ENVIRONMENT_SET_GEOMETRY: {
            auto* g = (struct retro_game_geometry*)data;
            if (g && g->aspect_ratio > 0.0f) f->aspectRatio = g->aspect_ratio;
            return true;
        }
        case RETRO_ENVIRONMENT_SET_SYSTEM_AV_INFO: {
            auto* av = (struct retro_system_av_info*)data;
            if (av) {
                if (av->geometry.aspect_ratio > 0.0f) f->aspectRatio = av->geometry.aspect_ratio;
                if (av->timing.sample_rate > 0.0) f->sampleRate = (int)av->timing.sample_rate;
                if (av->timing.fps > 20.0) f->targetFps = av->timing.fps;
            }
            return true;
        }
        case RETRO_ENVIRONMENT_GET_FASTFORWARDING:
            if (data) *(bool*)data = false;
            return true;
        case RETRO_ENVIRONMENT_GET_AUDIO_VIDEO_ENABLE:
            if (data) *(int*)data = 3;
            return true;
        case RETRO_ENVIRONMENT_GET_TARGET_REFRESH_RATE:
            if (data) *(float*)data = 60.0f;
            return true;
        case RETRO_ENVIRONMENT_SET_PERFORMANCE_LEVEL:
            return true;
        case RETRO_ENVIRONMENT_GET_PREFERRED_HW_RENDER:
            if (data && f->perspectiveCorrection) {
                *(unsigned*)data = RETRO_HW_CONTEXT_OPENGLES3;
                return true;
            }
            return false;
        case RETRO_ENVIRONMENT_SET_HW_RENDER: {
            auto* cb = (struct retro_hw_render_callback*)data;
            if (!cb || !f->perspectiveCorrection ||
                cb->context_type != RETRO_HW_CONTEXT_OPENGLES3) return false;
            cb->get_current_framebuffer = hwGetCurrentFramebuffer;
            cb->get_proc_address = hwGetProcAddress;
            f->hwRender = *cb;
            f->hwEnabled = true;
            LOGD("HW_RENDER accepted GLES3 depth=%d stencil=%d",
                 cb->depth ? 1 : 0, cb->stencil ? 1 : 0);
            return true;
        }
        default:
            return false;
    }
}

static void videoCallback(const void* data, unsigned width, unsigned height, size_t pitch) {
    Frontend* f = g_frontend;
    if (!f) return;
    if (f->hwEnabled) {
        if (width && height) { f->hwW = (int)width; f->hwH = (int)height; }
        return;
    }
    if (!data || width == 0 || height == 0) return;
    const unsigned bpp = (f->pixelFormat == RETRO_PIXEL_FORMAT_XRGB8888) ? 4u : 2u;
    const size_t rowBytes = (size_t)width * bpp;
    if (rowBytes > pitch) return;
    if (f->frameW != (int)width || f->frameH != (int)height) {
        LOGD("VIDEO_RESIZE %ux%u pitch=%zu format=%d", width, height, pitch, f->pixelFormat);
    }
    f->frameBuf.resize(rowBytes * (size_t)height);
    const uint8_t* src = (const uint8_t*)data;
    for (unsigned y = 0; y < height; y++) {
        memcpy(f->frameBuf.data() + (size_t)y * rowBytes, src + (size_t)y * pitch, rowBytes);
    }
    f->frameW = (int)width;
    f->frameH = (int)height;
}

static void pushAudio(const int16_t* samples, size_t frames) {
    Frontend* f = g_frontend;
    if (!f || !samples || frames == 0 || !f->audioEnabled.load(std::memory_order_relaxed)) return;
    uint32_t w = f->writePos.load(std::memory_order_relaxed);
    uint32_t r = f->readPos.load(std::memory_order_acquire);
    uint32_t freeFrames = kAudioRingFrames - (w - r);
    if (freeFrames == 0) return;
    uint32_t n = (uint32_t)std::min<size_t>(frames, freeFrames);
    const uint32_t mask = kAudioRingFrames - 1;
    for (uint32_t i = 0; i < n; i++) {
        uint32_t index = ((w + i) & mask) * 2;
        f->ring[index] = samples[(size_t)i * 2];
        f->ring[index + 1] = samples[(size_t)i * 2 + 1];
    }
    f->writePos.store(w + n, std::memory_order_release);
}

static void audioSampleCallback(int16_t left, int16_t right) {
    int16_t s[2] = {left, right};
    pushAudio(s, 1);
}

static size_t audioBatchCallback(const int16_t* data, size_t frames) {
    if (data && frames > 0) pushAudio(data, frames);
    return frames;
}

static void inputPollCallback() {}

static int16_t inputStateCallback(unsigned port, unsigned device, unsigned index, unsigned id) {
    Frontend* f = g_frontend;
    if (!f || port != 0) return 0;
    if (device == RETRO_DEVICE_JOYPAD) {
        uint32_t bits = f->buttons.load(std::memory_order_acquire);
        return (bits & (1u << id)) ? 1 : 0;
    }
    if (device == RETRO_DEVICE_ANALOG) {
        if (index > 1 || id > 1) return 0;
        int slot = (int)index * 2 + (int)id;
        return (int16_t)std::lround(f->analog[slot].load(std::memory_order_relaxed) * 32767.0f);
    }
    return 0;
}

// ---------------------------------------------------------------------------
// Audio output
// ---------------------------------------------------------------------------

static aaudio_data_callback_result_t audioDataCallback(
        AAudioStream* /*stream*/, void* userData, void* audioData, int32_t numFrames) {
    Frontend* f = (Frontend*)userData;
    int16_t* out = (int16_t*)audioData;
    if (!f || !out || numFrames <= 0) return AAUDIO_CALLBACK_RESULT_CONTINUE;
    uint32_t r = f->readPos.load(std::memory_order_relaxed);
    uint32_t w = f->writePos.load(std::memory_order_acquire);
    uint32_t available = w - r;
    uint32_t n = std::min<uint32_t>((uint32_t)numFrames, available);
    const uint32_t mask = kAudioRingFrames - 1;
    for (uint32_t i = 0; i < n; i++) {
        uint32_t index = ((r + i) & mask) * 2;
        out[(size_t)i * 2] = f->ring[index];
        out[(size_t)i * 2 + 1] = f->ring[index + 1];
    }
    if (n < (uint32_t)numFrames) {
        memset(out + (size_t)n * 2, 0, ((size_t)numFrames - n) * 2 * sizeof(int16_t));
    }
    f->readPos.store(r + n, std::memory_order_release);
    return AAUDIO_CALLBACK_RESULT_CONTINUE;
}

static void audioErrorCallback(AAudioStream* /*stream*/, void* /*userData*/, aaudio_result_t error) {
    LOGW("AUDIO error=%d", (int)error);
}

static bool openAudio(Frontend* f, bool lowLatency) {
    AAudioStreamBuilder* builder = nullptr;
    if (AAudio_createStreamBuilder(&builder) != AAUDIO_OK || !builder) return false;
    AAudioStreamBuilder_setDirection(builder, AAUDIO_DIRECTION_OUTPUT);
    AAudioStreamBuilder_setSharingMode(builder, AAUDIO_SHARING_MODE_SHARED);
    AAudioStreamBuilder_setPerformanceMode(builder,
            lowLatency ? AAUDIO_PERFORMANCE_MODE_LOW_LATENCY : AAUDIO_PERFORMANCE_MODE_NONE);
    AAudioStreamBuilder_setFormat(builder, AAUDIO_FORMAT_PCM_I16);
    AAudioStreamBuilder_setChannelCount(builder, 2);
    AAudioStreamBuilder_setSampleRate(builder, f->sampleRate);
    AAudioStreamBuilder_setBufferCapacityInFrames(builder, lowLatency ? 4096 : 16384);
    AAudioStreamBuilder_setDataCallback(builder, audioDataCallback, f);
    AAudioStreamBuilder_setErrorCallback(builder, audioErrorCallback, f);
    AAudioStream* stream = nullptr;
    aaudio_result_t r = AAudioStreamBuilder_openStream(builder, &stream);
    AAudioStreamBuilder_delete(builder);
    if (r != AAUDIO_OK || !stream) {
        LOGW("AUDIO open failed lowLatency=%d result=%d", lowLatency ? 1 : 0, (int)r);
        return false;
    }
    f->audio = stream;
    f->audioEnabled.store(true, std::memory_order_release);
    aaudio_result_t sr = AAudioStream_requestStart(stream);
    if (sr != AAUDIO_OK) {
        LOGW("AUDIO start failed result=%d", (int)sr);
    }
    LOGD("AUDIO aa_lowLatency=%d rate=%d", lowLatency ? 1 : 0, f->sampleRate);
    return true;
}

static void startAudio(Frontend* f) {
    if (!openAudio(f, true)) {
        if (!openAudio(f, false)) LOGW("AUDIO unavailable; game continues muted");
    }
}

static void stopAudio(Frontend* f) {
    f->audioEnabled.store(false, std::memory_order_release);
    if (f->audio) {
        AAudioStream_requestStop(f->audio);
        AAudioStream_close(f->audio);
        f->audio = nullptr;
    }
}

// ---------------------------------------------------------------------------
// EGL / GLES2 renderer
// ---------------------------------------------------------------------------

static GLuint compileShader(GLenum type, const char* source) {
    GLuint shader = glCreateShader(type);
    if (!shader) return 0;
    glShaderSource(shader, 1, &source, nullptr);
    glCompileShader(shader);
    GLint ok = 0;
    glGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        char info[512];
        glGetShaderInfoLog(shader, sizeof(info), nullptr, info);
        LOGW("GL shader error: %s", info);
        glDeleteShader(shader);
        return 0;
    }
    return shader;
}

static bool initEgl(Frontend* f) {
    f->eglDisplay = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (f->eglDisplay == EGL_NO_DISPLAY) return false;
    if (!eglInitialize(f->eglDisplay, nullptr, nullptr)) return false;
    eglBindAPI(EGL_OPENGL_ES_API);
    const EGLint configAttribs[] = {
        EGL_RENDERABLE_TYPE, f->perspectiveCorrection ? EGL_OPENGL_ES3_BIT_KHR : EGL_OPENGL_ES2_BIT,
        EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
        EGL_RED_SIZE, 8,
        EGL_GREEN_SIZE, 8,
        EGL_BLUE_SIZE, 8,
        EGL_ALPHA_SIZE, 8,
        EGL_DEPTH_SIZE, f->perspectiveCorrection ? 24 : 0,
        EGL_NONE
    };
    EGLConfig config = nullptr;
    EGLint numConfigs = 0;
    if (!eglChooseConfig(f->eglDisplay, configAttribs, &config, 1, &numConfigs) || numConfigs <= 0) {
        LOGW("EGL choose config failed");
        return false;
    }
    f->eglSurface = eglCreateWindowSurface(f->eglDisplay, config, f->window, nullptr);
    if (f->eglSurface == EGL_NO_SURFACE) {
        LOGW("EGL window surface failed 0x%x", eglGetError());
        return false;
    }
    const EGLint ctxAttribs[] = {EGL_CONTEXT_CLIENT_VERSION, f->perspectiveCorrection ? 3 : 2, EGL_NONE};
    f->eglContext = eglCreateContext(f->eglDisplay, config, EGL_NO_CONTEXT, ctxAttribs);
    if (f->eglContext == EGL_NO_CONTEXT) return false;
    if (!eglMakeCurrent(f->eglDisplay, f->eglSurface, f->eglSurface, f->eglContext)) return false;
    eglSwapInterval(f->eglDisplay, 1);

    const char* vs =
            "attribute vec2 aPos;\n"
            "attribute vec2 aTex;\n"
            "varying vec2 vTex;\n"
            "uniform vec2 uTexScale;\n"
            "uniform float uFlip;\n"
            "void main() {\n"
            "  vTex = aTex * uTexScale;\n"
            "  if (uFlip > 0.5) vTex.y = uTexScale.y - vTex.y;\n"
            "  gl_Position = vec4(aPos, 0.0, 1.0);\n"
            "}\n";
    const char* fs =
            "precision mediump float;\n"
            "varying vec2 vTex;\n"
            "uniform sampler2D uTex;\n"
            "void main() {\n"
            "  gl_FragColor = texture2D(uTex, vTex);\n"
            "}\n";
    GLuint v = compileShader(GL_VERTEX_SHADER, vs);
    GLuint p = compileShader(GL_FRAGMENT_SHADER, fs);
    if (!v || !p) return false;
    f->program = glCreateProgram();
    glAttachShader(f->program, v);
    glAttachShader(f->program, p);
    glLinkProgram(f->program);
    glDeleteShader(v);
    glDeleteShader(p);
    GLint linked = 0;
    glGetProgramiv(f->program, GL_LINK_STATUS, &linked);
    if (!linked) return false;
    f->attrPos = glGetAttribLocation(f->program, "aPos");
    f->attrTex = glGetAttribLocation(f->program, "aTex");
    f->uniformTex = glGetUniformLocation(f->program, "uTex");
    f->uniformTexScale = glGetUniformLocation(f->program, "uTexScale");
    f->uniformFlip = glGetUniformLocation(f->program, "uFlip");
    glDisable(GL_DEPTH_TEST);
    glDisable(GL_CULL_FACE);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    glGenTextures(1, &f->texture);
    glBindTexture(GL_TEXTURE_2D, f->texture);
    const GLint filter = (f->filterMode == 1) ? GL_NEAREST : GL_LINEAR;
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filter);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filter);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);

    if (f->perspectiveCorrection) {
        glGenFramebuffers(1, &f->hwFbo);
        glBindFramebuffer(GL_FRAMEBUFFER, f->hwFbo);
        glGenTextures(1, &f->hwColor);
        glBindTexture(GL_TEXTURE_2D, f->hwColor);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 2048, 1024, 0,
                     GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, f->hwColor, 0);
        glGenRenderbuffers(1, &f->hwDepth);
        glBindRenderbuffer(GL_RENDERBUFFER, f->hwDepth);
        glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT16, 2048, 1024);
        glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, f->hwDepth);
        if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE) {
            LOGW("HW_RENDER framebuffer incomplete");
        }
        glBindFramebuffer(GL_FRAMEBUFFER, 0);
        LOGD("HW_RENDER framebuffer 2048x1024 ready");
    }
    LOGD("EGL initialized %s", f->perspectiveCorrection ? "GLES3" : "GLES2");
    return true;
}

static void destroyEgl(Frontend* f) {
    if (f->eglDisplay != EGL_NO_DISPLAY) {
        eglMakeCurrent(f->eglDisplay, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
        if (f->texture) {
            glDeleteTextures(1, &f->texture);
            f->texture = 0;
        }
        if (f->hwFbo) {
            glDeleteFramebuffers(1, &f->hwFbo);
            f->hwFbo = 0;
        }
        if (f->hwColor) {
            glDeleteTextures(1, &f->hwColor);
            f->hwColor = 0;
        }
        if (f->hwDepth) {
            glDeleteRenderbuffers(1, &f->hwDepth);
            f->hwDepth = 0;
        }
        if (f->program) {
            glDeleteProgram(f->program);
            f->program = 0;
        }
        if (f->eglContext != EGL_NO_CONTEXT) eglDestroyContext(f->eglDisplay, f->eglContext);
        if (f->eglSurface != EGL_NO_SURFACE) eglDestroySurface(f->eglDisplay, f->eglSurface);
        eglTerminate(f->eglDisplay);
    }
    f->eglContext = EGL_NO_CONTEXT;
    f->eglSurface = EGL_NO_SURFACE;
    f->eglDisplay = EGL_NO_DISPLAY;
}

static bool uploadFrame(Frontend* f) {
    if (f->frameW <= 0 || f->frameH <= 0 || f->frameBuf.empty()) return false;
    const bool use565 = (f->pixelFormat == RETRO_PIXEL_FORMAT_RGB565);
    glBindTexture(GL_TEXTURE_2D, f->texture);
    if (f->frameW != f->texW || f->frameH != f->texH || use565 != f->tex565) {
        if (use565) {
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGB, f->frameW, f->frameH, 0,
                         GL_RGB, GL_UNSIGNED_SHORT_5_6_5, nullptr);
        } else {
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, f->frameW, f->frameH, 0,
                         GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
        }
        f->texW = f->frameW;
        f->texH = f->frameH;
        f->tex565 = use565;
    }
    if (use565) {
        glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, f->frameW, f->frameH,
                        GL_RGB, GL_UNSIGNED_SHORT_5_6_5, f->frameBuf.data());
    } else {
        const size_t pixels = (size_t)f->frameW * (size_t)f->frameH;
        f->uploadBuf.resize(pixels * 4);
        uint8_t* dst = f->uploadBuf.data();
        if (f->pixelFormat == RETRO_PIXEL_FORMAT_XRGB8888) {
            const uint32_t* src = (const uint32_t*)f->frameBuf.data();
            for (size_t i = 0; i < pixels; i++) {
                uint32_t p = src[i];
                dst[i * 4 + 0] = (uint8_t)((p >> 16) & 0xFF);
                dst[i * 4 + 1] = (uint8_t)((p >> 8) & 0xFF);
                dst[i * 4 + 2] = (uint8_t)(p & 0xFF);
                dst[i * 4 + 3] = 0xFF;
            }
        } else {
            const uint16_t* src = (const uint16_t*)f->frameBuf.data();
            for (size_t i = 0; i < pixels; i++) {
                uint16_t p = src[i];
                uint8_t r = (uint8_t)(((p >> 10) & 0x1F) * 255 / 31);
                uint8_t g = (uint8_t)(((p >> 5) & 0x1F) * 255 / 31);
                uint8_t b = (uint8_t)((p & 0x1F) * 255 / 31);
                dst[i * 4 + 0] = r;
                dst[i * 4 + 1] = g;
                dst[i * 4 + 2] = b;
                dst[i * 4 + 3] = 0xFF;
            }
        }
        glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, f->frameW, f->frameH,
                        GL_RGBA, GL_UNSIGNED_BYTE, f->uploadBuf.data());
    }
    return true;
}

static bool renderFrame(Frontend* f) {
    EGLint winW = 1;
    EGLint winH = 1;
    eglQuerySurface(f->eglDisplay, f->eglSurface, EGL_WIDTH, &winW);
    eglQuerySurface(f->eglDisplay, f->eglSurface, EGL_HEIGHT, &winH);
    if (winW <= 0 || winH <= 0) return true;

    glViewport(0, 0, winW, winH);
    glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT);

    if (f->frameW > 0 && f->frameH > 0 && !f->frameBuf.empty()) {
        uploadFrame(f);
        float aspect = f->aspectRatio;
        if (!(aspect > 0.01f)) aspect = (float)f->frameW / (float)f->frameH;
        if (f->aspectMode == 1) aspect = 4.0f / 3.0f;
        else if (f->aspectMode == 2) aspect = 16.0f / 9.0f;
        int vw = winW;
        int vh = winH;
        if (f->aspectMode != 3) {
            if ((float)winW / (float)winH > aspect) {
                vw = (int)((float)winH * aspect + 0.5f);
            } else {
                vh = (int)((float)winW / aspect + 0.5f);
            }
        }
        float geoScale = f->geometryScale.load(std::memory_order_relaxed) / 100.0f;
        vw = (int)((float)vw * geoScale + 0.5f);
        vh = (int)((float)vh * geoScale + 0.5f);
        int vx = (winW - vw) / 2 + (int)((float)winW * f->geometryOffsetX.load(std::memory_order_relaxed) / 100.0f);
        int vy = (winH - vh) / 2 + (int)((float)winH * f->geometryOffsetY.load(std::memory_order_relaxed) / 100.0f);
        glViewport(vx, vy, std::max(1, vw), std::max(1, vh));

        static const GLfloat verts[] = {
            -1.0f, -1.0f, 0.0f, 1.0f,
            -1.0f,  1.0f, 0.0f, 0.0f,
             1.0f, -1.0f, 1.0f, 1.0f,
             1.0f,  1.0f, 1.0f, 0.0f
        };
        glUseProgram(f->program);
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, f->texture);
        glUniform1i(f->uniformTex, 0);
        glUniform2f(f->uniformTexScale, 1.0f, 1.0f);
        glUniform1f(f->uniformFlip, 0.0f);
        glEnableVertexAttribArray((GLuint)f->attrPos);
        glEnableVertexAttribArray((GLuint)f->attrTex);
        glVertexAttribPointer((GLuint)f->attrPos, 2, GL_FLOAT, GL_FALSE,
                              4 * sizeof(GLfloat), verts);
        glVertexAttribPointer((GLuint)f->attrTex, 2, GL_FLOAT, GL_FALSE,
                              4 * sizeof(GLfloat), verts + 2);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
    }
    if (!eglSwapBuffers(f->eglDisplay, f->eglSurface)) {
        LOGW("EGL swap failed 0x%x", eglGetError());
        return false;
    }
    return true;
}

static bool renderHardwareFrame(Frontend* f) {
    EGLint winW = 1;
    EGLint winH = 1;
    eglQuerySurface(f->eglDisplay, f->eglSurface, EGL_WIDTH, &winW);
    eglQuerySurface(f->eglDisplay, f->eglSurface, EGL_HEIGHT, &winH);
    if (winW <= 0 || winH <= 0) return true;

    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    glViewport(0, 0, winW, winH);
    glDisable(GL_DEPTH_TEST);
    glDisable(GL_CULL_FACE);
    glDisable(GL_BLEND);
    glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT);

    if (f->hwW > 0 && f->hwH > 0) {
        float aspect = f->aspectRatio;
        if (!(aspect > 0.01f)) aspect = (float)f->hwW / (float)f->hwH;
        if (f->aspectMode == 1) aspect = 4.0f / 3.0f;
        else if (f->aspectMode == 2) aspect = 16.0f / 9.0f;
        int vw = winW;
        int vh = winH;
        if (f->aspectMode != 3) {
            if ((float)winW / (float)winH > aspect) vw = (int)((float)winH * aspect + 0.5f);
            else vh = (int)((float)winW / aspect + 0.5f);
        }
        float geoScale = f->geometryScale.load(std::memory_order_relaxed) / 100.0f;
        vw = (int)((float)vw * geoScale + 0.5f);
        vh = (int)((float)vh * geoScale + 0.5f);
        int vx = (winW - vw) / 2 + (int)((float)winW * f->geometryOffsetX.load(std::memory_order_relaxed) / 100.0f);
        int vy = (winH - vh) / 2 + (int)((float)winH * f->geometryOffsetY.load(std::memory_order_relaxed) / 100.0f);
        glViewport(vx, vy, std::max(1, vw), std::max(1, vh));

        static const GLfloat verts[] = {
            -1.0f, -1.0f, 0.0f, 1.0f,
            -1.0f,  1.0f, 0.0f, 0.0f,
             1.0f, -1.0f, 1.0f, 1.0f,
             1.0f,  1.0f, 1.0f, 0.0f
        };
        glUseProgram(f->program);
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, f->hwColor);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, f->filterMode == 1 ? GL_NEAREST : GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, f->filterMode == 1 ? GL_NEAREST : GL_LINEAR);
        glUniform1i(f->uniformTex, 0);
        glUniform2f(f->uniformTexScale,
                    std::min(1.0f, (float)f->hwW / 2048.0f),
                    std::min(1.0f, (float)f->hwH / 1024.0f));
        glUniform1f(f->uniformFlip, 1.0f);
        glEnableVertexAttribArray((GLuint)f->attrPos);
        glEnableVertexAttribArray((GLuint)f->attrTex);
        glVertexAttribPointer((GLuint)f->attrPos, 2, GL_FLOAT, GL_FALSE,
                              4 * sizeof(GLfloat), verts);
        glVertexAttribPointer((GLuint)f->attrTex, 2, GL_FLOAT, GL_FALSE,
                              4 * sizeof(GLfloat), verts + 2);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
    }
    if (!eglSwapBuffers(f->eglDisplay, f->eglSurface)) {
        LOGW("HW_RENDER swap failed 0x%x", eglGetError());
        return false;
    }
    return true;
}

// ---------------------------------------------------------------------------
// Core loading
// ---------------------------------------------------------------------------

template <typename T>
static bool loadSymbol(void* handle, const char* name, T& out) {
    out = reinterpret_cast<T>(dlsym(handle, name));
    if (!out) LOGW("CORE missing symbol %s", name);
    return out != nullptr;
}

static bool loadCore(Frontend* f) {
    LOGD("CORE_LOAD %s", f->corePath.c_str());
    f->core.handle = dlopen(f->corePath.c_str(), RTLD_NOW | RTLD_LOCAL);
    if (!f->core.handle) {
        // Modern Android can load native libraries directly from the APK. In that case
        // PS1 core was loaded by System.loadLibrary() and its soname is already registered
        // with the linker, but an absolute filesystem path does not exist.
        f->core.handle = dlopen("libpcsx_rearmed_libretro_android.so", RTLD_NOW | RTLD_LOCAL);
    }
    if (!f->core.handle) {
        f->core.handle = RTLD_DEFAULT;
        f->core.ownsHandle = false;
    }
    if (!f->core.handle) {
        const char* err = dlerror();
        f->lastError = std::string("dlopen: ") + (err ? err : "unknown");
        LOGW("CORE dlopen failed: %s", f->lastError.c_str());
        return false;
    }
    bool ok = true;
    ok &= loadSymbol(f->core.handle, "retro_init", f->core.retro_init);
    ok &= loadSymbol(f->core.handle, "retro_deinit", f->core.retro_deinit);
    ok &= loadSymbol(f->core.handle, "retro_api_version", f->core.retro_api_version);
    ok &= loadSymbol(f->core.handle, "retro_get_system_info", f->core.retro_get_system_info);
    ok &= loadSymbol(f->core.handle, "retro_get_system_av_info", f->core.retro_get_system_av_info);
    ok &= loadSymbol(f->core.handle, "retro_set_environment", f->core.retro_set_environment);
    ok &= loadSymbol(f->core.handle, "retro_set_video_refresh", f->core.retro_set_video_refresh);
    ok &= loadSymbol(f->core.handle, "retro_set_audio_sample", f->core.retro_set_audio_sample);
    ok &= loadSymbol(f->core.handle, "retro_set_audio_sample_batch", f->core.retro_set_audio_sample_batch);
    ok &= loadSymbol(f->core.handle, "retro_set_input_poll", f->core.retro_set_input_poll);
    ok &= loadSymbol(f->core.handle, "retro_set_input_state", f->core.retro_set_input_state);
    ok &= loadSymbol(f->core.handle, "retro_load_game", f->core.retro_load_game);
    ok &= loadSymbol(f->core.handle, "retro_unload_game", f->core.retro_unload_game);
    ok &= loadSymbol(f->core.handle, "retro_run", f->core.retro_run);
    ok &= loadSymbol(f->core.handle, "retro_set_controller_port_device", f->core.retro_set_controller_port_device);
    ok &= loadSymbol(f->core.handle, "retro_serialize_size", f->core.retro_serialize_size);
    ok &= loadSymbol(f->core.handle, "retro_serialize", f->core.retro_serialize);
    ok &= loadSymbol(f->core.handle, "retro_unserialize", f->core.retro_unserialize);
    if (!ok) {
        f->lastError = "Missing libretro symbols";
        return false;
    }
    f->core.retro_set_environment(environmentCallback);
    f->core.retro_set_video_refresh(videoCallback);
    f->core.retro_set_audio_sample(audioSampleCallback);
    f->core.retro_set_audio_sample_batch(audioBatchCallback);
    f->core.retro_set_input_poll(inputPollCallback);
    f->core.retro_set_input_state(inputStateCallback);
    f->core.retro_init();
    f->coreInitialized = true;
    LOGD("CORE_API %u", f->core.retro_api_version());

    struct retro_system_info si{};
    f->core.retro_get_system_info(&si);
    LOGD("CORE_INFO name=%s version=%s need_fullpath=%d",
         si.library_name ? si.library_name : "?", si.library_version ? si.library_version : "?",
         si.need_fullpath ? 1 : 0);

    struct retro_system_av_info av{};
    f->core.retro_get_system_av_info(&av);
    if (av.geometry.aspect_ratio > 0.0f) f->aspectRatio = av.geometry.aspect_ratio;
    else if (av.geometry.base_width > 0 && av.geometry.base_height > 0)
        f->aspectRatio = (float)av.geometry.base_width / (float)av.geometry.base_height;
    if (av.timing.sample_rate > 0.0) f->sampleRate = (int)av.timing.sample_rate;
    if (av.timing.fps > 20.0) f->targetFps = av.timing.fps;
    LOGD("CORE_AV fps=%.3f sampleRate=%d aspect=%.3f basesize=%dx%d",
         av.timing.fps, f->sampleRate, f->aspectRatio, av.geometry.base_width, av.geometry.base_height);

    startAudio(f);

    struct retro_game_info game{};
    game.path = f->romPath.c_str();
    game.data = nullptr;
    game.size = 0;
    game.meta = nullptr;
    const bool loaded = f->core.retro_load_game(&game);
    LOGD("CORE_LOAD_GAME result=%d needFullpath=%d", loaded ? 1 : 0, si.need_fullpath ? 1 : 0);
    if (!loaded) {
        f->lastError = "Core failed to load game";
        return false;
    }
    f->gameLoaded = true;
    f->core.retro_set_controller_port_device(0, RETRO_DEVICE_JOYPAD);
    if (f->hwEnabled && f->hwRender.context_reset) {
        f->hwRender.context_reset();
        LOGD("HW_RENDER context_reset done");
    }
    return true;
}

static bool saveStateToFile(Frontend* f, const std::string& path, const char* reason);

static void cleanup(Frontend* f) {
    if (f->coreInitialized && f->gameLoaded && f->autoSaveEnabled.load(std::memory_order_acquire) &&
        !f->autoSavePath.empty()) {
        saveStateToFile(f, f->autoSavePath, "exit");
    }
    stopAudio(f);
    if (f->hwEnabled && f->hwRender.context_destroy) {
        f->hwRender.context_destroy();
        f->hwEnabled = false;
    }
    if (f->coreInitialized) {
        if (f->gameLoaded && f->core.retro_unload_game) f->core.retro_unload_game();
        if (f->core.retro_deinit) f->core.retro_deinit();
        f->coreInitialized = false;
    }
    if (f->core.handle && f->core.ownsHandle) {
        dlclose(f->core.handle);
    }
    f->core.handle = nullptr;
    destroyEgl(f);
    if (f->window) {
        ANativeWindow_release(f->window);
        f->window = nullptr;
    }
}

static int64_t nowMs() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch()).count();
}

static bool saveStateToFile(Frontend* f, const std::string& path, const char* reason) {
    if (!f || path.empty() || !f->coreInitialized || !f->gameLoaded ||
        !f->core.retro_serialize_size || !f->core.retro_serialize) return false;
    size_t size = f->core.retro_serialize_size();
    if (size == 0 || size > 128u * 1024u * 1024u) {
        LOGW("SAVESTATE_ERROR size=%zu", size);
        return false;
    }
    std::vector<uint8_t> data(size);
    if (!f->core.retro_serialize(data.data(), size)) {
        LOGW("SAVESTATE_ERROR serialize failed");
        return false;
    }
    const std::string tmp = path + ".tmp";
    FILE* fp = fopen(tmp.c_str(), "wb");
    if (!fp) {
        LOGW("SAVESTATE_ERROR open %s", tmp.c_str());
        return false;
    }
    const size_t written = fwrite(data.data(), 1, data.size(), fp);
    fflush(fp);
    fsync(fileno(fp));
    fclose(fp);
    if (written != data.size() || rename(tmp.c_str(), path.c_str()) != 0) {
        remove(tmp.c_str());
        LOGW("SAVESTATE_ERROR write rename %s", path.c_str());
        return false;
    }
    LOGD("SAVESTATE_SAVE reason=%s path=%s size=%zu", reason, path.c_str(), size);
    return true;
}

static bool loadStateFromFile(Frontend* f, const std::string& path) {
    if (!f || path.empty() || !f->coreInitialized || !f->gameLoaded ||
        !f->core.retro_unserialize) return false;
    FILE* fp = fopen(path.c_str(), "rb");
    if (!fp) {
        LOGW("SAVESTATE_ERROR open load %s", path.c_str());
        return false;
    }
    fseek(fp, 0, SEEK_END);
    long sz = ftell(fp);
    fseek(fp, 0, SEEK_SET);
    if (sz <= 0 || sz > 128L * 1024L * 1024L) {
        fclose(fp);
        LOGW("SAVESTATE_ERROR load size=%ld", sz);
        return false;
    }
    std::vector<uint8_t> data((size_t)sz);
    const size_t read = fread(data.data(), 1, data.size(), fp);
    fclose(fp);
    if (read != data.size()) {
        LOGW("SAVESTATE_ERROR read %s", path.c_str());
        return false;
    }
    const bool ok = f->core.retro_unserialize(data.data(), data.size());
    LOGD("SAVESTATE_LOAD path=%s size=%zu result=%d", path.c_str(), data.size(), ok ? 1 : 0);
    return ok;
}

static void processStateCommand(Frontend* f) {
    int command = 0;
    std::string path;
    {
        std::lock_guard<std::mutex> lock(f->commandMutex);
        if (f->pendingCommand == 0) return;
        command = f->pendingCommand;
        path = f->pendingCommandPath;
        f->pendingCommand = 0;
    }
    bool result = false;
    if (command == 1) result = saveStateToFile(f, path, "manual");
    else if (command == 2) result = loadStateFromFile(f, path);
    {
        std::lock_guard<std::mutex> lock(f->commandMutex);
        f->commandResult = result;
        f->commandDone = true;
    }
    f->commandCv.notify_all();
}

// ---------------------------------------------------------------------------
// Core thread
// ---------------------------------------------------------------------------

static void* threadMain(void* arg) {
    Frontend* f = (Frontend*)arg;
    prctl(PR_SET_NAME, "PsxNative");
    JNIEnv* env = nullptr;
    if (!f->vm || f->vm->AttachCurrentThread(&env, nullptr) != JNI_OK || !env) {
        LOGW("GAME_NATIVE attach failed");
        f->running.store(false);
        return nullptr;
    }
    LOGD("GAME_NATIVE thread start");
    if (!initEgl(f)) {
        f->lastError = "EGL initialization failed";
        notifyError(f, env, f->lastError);
    } else if (!loadCore(f)) {
        if (f->lastError.empty()) f->lastError = "Core load failed";
        notifyError(f, env, f->lastError);
    } else {
        notifyReady(f, env);
        const auto frameDuration = std::chrono::nanoseconds(
                (long long)(1'000'000'000.0 / std::max(20.0, f->targetFps)));
        auto nextFrame = std::chrono::steady_clock::now();
        auto fpsStart = nextFrame;
        auto lastLog = nextFrame;
        uint64_t frames = 0;
        while (f->running.load(std::memory_order_acquire)) {
            processStateCommand(f);
            if (f->paused.load(std::memory_order_acquire)) {
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
                nextFrame = std::chrono::steady_clock::now();
                continue;
            }
            f->core.retro_run();
            if (f->hwEnabled) {
                if (!renderHardwareFrame(f)) break;
            } else if (!renderFrame(f)) {
                // Surface was probably destroyed; let the Java side stop us.
                LOGW("GAME_NATIVE render stopped");
                break;
            }
            frames++;
            if (f->autoSaveEnabled.load(std::memory_order_acquire) && f->autoSaveIntervalMs.load() > 0 &&
                !f->autoSavePath.empty()) {
                const int64_t nowSave = nowMs();
                if (nowSave - f->lastAutoSaveMs.load(std::memory_order_relaxed) >= f->autoSaveIntervalMs.load()) {
                    if (saveStateToFile(f, f->autoSavePath, "auto")) {
                        f->lastAutoSaveMs.store(nowSave, std::memory_order_relaxed);
                    }
                }
            }
            const auto now = std::chrono::steady_clock::now();
            auto fpsDuration = std::chrono::duration_cast<std::chrono::milliseconds>(now - fpsStart);
            if (fpsDuration.count() >= 2000) {
                double seconds = std::chrono::duration<double>(now - fpsStart).count();
                double fps = seconds > 0.0 ? (double)frames / seconds : 0.0;
                f->currentFps.store((float)fps);
                LOGD("GAME_FPS %.1f target=%.2f frames=%llu", fps, f->targetFps,
                     (unsigned long long)frames);
                frames = 0;
                fpsStart = now;
            }
            nextFrame += frameDuration;
            auto after = std::chrono::steady_clock::now();
            if (nextFrame > after) std::this_thread::sleep_until(nextFrame);
            else nextFrame = after;
        }
    }
    LOGD("GAME_NATIVE thread exit");
    cleanup(f);
    if (env) f->vm->DetachCurrentThread();
    return nullptr;
}

static std::string jstringToStd(JNIEnv* env, jstring value) {
    if (!value) return {};
    const char* chars = env->GetStringUTFChars(value, nullptr);
    std::string result = chars ? chars : "";
    if (chars) env->ReleaseStringUTFChars(value, chars);
    return result;
}

extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void* /*reserved*/) {
    g_vm = vm;
    return JNI_VERSION_1_6;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_example_joywithsollor_PsxNative_start(
        JNIEnv* env, jclass, jobject surface, jstring corePath, jstring romPath,
        jstring systemDir, jstring saveDir, jobject listener,
        jint aspectMode, jint filterMode, jboolean dithering,
        jboolean enhancedResolution, jboolean frameskip, jboolean perspectiveCorrection) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_frontend) {
        LOGW("GAME_NATIVE start while already running");
        return JNI_FALSE;
    }
    if (!surface || !listener) return JNI_FALSE;
    ANativeWindow* window = ANativeWindow_fromSurface(env, surface);
    if (!window) {
        LOGW("GAME_NATIVE no native window");
        return JNI_FALSE;
    }
    auto* f = new Frontend();
    f->vm = g_vm;
    f->window = window;
    f->corePath = jstringToStd(env, corePath);
    f->romPath = jstringToStd(env, romPath);
    f->systemDir = jstringToStd(env, systemDir);
    f->saveDir = jstringToStd(env, saveDir);
    f->aspectMode = aspectMode;
    f->filterMode = filterMode;
    f->dithering = dithering == JNI_TRUE;
    f->enhancedResolution = enhancedResolution == JNI_TRUE;
    f->frameskip = frameskip == JNI_TRUE;
    f->perspectiveCorrection = perspectiveCorrection == JNI_TRUE;
    f->listener = env->NewGlobalRef(listener);
    jclass cls = env->GetObjectClass(listener);
    f->listenerClass = cls ? (jclass)env->NewGlobalRef(cls) : nullptr;
    f->onReady = cls ? env->GetMethodID(cls, "onReady", "()V") : nullptr;
    f->onError = cls ? env->GetMethodID(cls, "onError", "(Ljava/lang/String;)V") : nullptr;
    if (cls) env->DeleteLocalRef(cls);
    if (!f->listener || !f->listenerClass || !f->onReady || !f->onError) {
        LOGW("GAME_NATIVE listener lookup failed");
        if (env->ExceptionCheck()) env->ExceptionClear();
        if (f->listener) env->DeleteGlobalRef(f->listener);
        if (f->listenerClass) env->DeleteGlobalRef(f->listenerClass);
        ANativeWindow_release(window);
        delete f;
        return JNI_FALSE;
    }
    f->running.store(true, std::memory_order_release);
    g_frontend = f;
    if (pthread_create(&f->thread, nullptr, threadMain, f) != 0) {
        LOGW("GAME_NATIVE pthread_create failed");
        g_frontend = nullptr;
        env->DeleteGlobalRef(f->listener);
        env->DeleteGlobalRef(f->listenerClass);
        ANativeWindow_release(window);
        delete f;
        return JNI_FALSE;
    }
    f->threadStarted = true;
    LOGD("GAME_NATIVE start rom=%s core=%s", f->romPath.c_str(), f->corePath.c_str());
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_joywithsollor_PsxNative_stop(JNIEnv* env, jclass) {
    std::lock_guard<std::mutex> lock(g_mutex);
    Frontend* f = g_frontend;
    if (!f) return;
    f->running.store(false, std::memory_order_release);
    f->paused.store(false, std::memory_order_release);
    if (f->threadStarted) {
        pthread_join(f->thread, nullptr);
        f->threadStarted = false;
    }
    if (f->listener) env->DeleteGlobalRef(f->listener);
    if (f->listenerClass) env->DeleteGlobalRef(f->listenerClass);
    delete f;
    g_frontend = nullptr;
    LOGD("GAME_NATIVE stopped");
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_joywithsollor_PsxNative_setButton(JNIEnv* /*env*/, jclass, jint id, jboolean pressed) {
    Frontend* f = g_frontend;
    if (!f || id < 0 || id >= 32) return;
    const uint32_t bit = 1u << (uint32_t)id;
    if (pressed) f->buttons.fetch_or(bit, std::memory_order_release);
    else f->buttons.fetch_and(~bit, std::memory_order_release);
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_joywithsollor_PsxNative_setAnalog(
        JNIEnv* /*env*/, jclass, jint index, jfloat x, jfloat y) {
    Frontend* f = g_frontend;
    if (!f || index < 0 || index > 1) return;
    f->analog[index * 2].store(x, std::memory_order_relaxed);
    f->analog[index * 2 + 1].store(y, std::memory_order_relaxed);
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_joywithsollor_PsxNative_setPaused(JNIEnv* /*env*/, jclass, jboolean paused) {
    Frontend* f = g_frontend;
    if (f) f->paused.store(paused == JNI_TRUE, std::memory_order_release);
}

extern "C" JNIEXPORT jdouble JNICALL
Java_com_example_joywithsollor_PsxNative_fps(JNIEnv* /*env*/, jclass) {
    Frontend* f = g_frontend;
    return f ? (jdouble)f->currentFps.load(std::memory_order_relaxed) : 0.0;
}

static jboolean requestStateCommand(JNIEnv* env, jclass, jstring path, int command) {
    Frontend* f = g_frontend;
    if (!f || !path) return JNI_FALSE;
    std::string p = jstringToStd(env, path);
    std::unique_lock<std::mutex> lock(f->commandMutex);
    if (!f->running.load(std::memory_order_acquire) || !f->gameLoaded || f->pendingCommand != 0) {
        return JNI_FALSE;
    }
    f->pendingCommand = command;
    f->pendingCommandPath = p;
    f->commandDone = false;
    f->commandCv.notify_all();
    bool done = f->commandCv.wait_for(lock, std::chrono::seconds(5),
                                     [&]{ return f->commandDone; });
    return (done && f->commandResult) ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_example_joywithsollor_PsxNative_saveState(JNIEnv* env, jclass, jstring path) {
    return requestStateCommand(env, nullptr, path, 1);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_example_joywithsollor_PsxNative_loadState(JNIEnv* env, jclass, jstring path) {
    return requestStateCommand(env, nullptr, path, 2);
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_joywithsollor_PsxNative_setAutoSave(
        JNIEnv* env, jclass, jstring path, jboolean enabled, jint intervalMs) {
    Frontend* f = g_frontend;
    if (!f) return;
    f->autoSaveEnabled.store(false, std::memory_order_release);
    f->autoSavePath = jstringToStd(env, path);
    f->autoSaveIntervalMs.store(intervalMs, std::memory_order_relaxed);
    f->lastAutoSaveMs.store(nowMs(), std::memory_order_relaxed);
    f->autoSaveEnabled.store(enabled == JNI_TRUE, std::memory_order_release);
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_joywithsollor_PsxNative_setGeometry(
        JNIEnv* /*env*/, jclass, jint scale, jint offsetX, jint offsetY) {
    Frontend* f = g_frontend;
    if (!f) return;
    f->geometryScale.store(scale, std::memory_order_relaxed);
    f->geometryOffsetX.store(offsetX, std::memory_order_relaxed);
    f->geometryOffsetY.store(offsetY, std::memory_order_relaxed);
}

}  // namespace
