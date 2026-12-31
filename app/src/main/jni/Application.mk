APP_ABI := arm64-v8a armeabi-v7a
APP_PLATFORM := android-26
APP_STL := c++_static
APP_CPPFLAGS := -std=c++17 -O3 -fvisibility=hidden -DNDEBUG
APP_LDFLAGS := -Wl,--gc-sections
