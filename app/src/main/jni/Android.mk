LOCAL_PATH := $(call my-dir)

include $(CLEAR_VARS)
LOCAL_MODULE := psxfrontend
LOCAL_SRC_FILES := psxfrontend.cpp
LOCAL_CPPFLAGS := -std=c++17 -O3 -fvisibility=hidden -DNDEBUG
LOCAL_LDLIBS := -llog -landroid -lEGL -lGLESv2 -laaudio -ldl -lm
include $(BUILD_SHARED_LIBRARY)
