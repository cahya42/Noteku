package com.noteku.app

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File

@CapacitorPlugin(
    name = "NativeAudio",
    permissions = [Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone")],
)
class NativeAudioPlugin : Plugin() {

    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var recording = false
    private var paused = false

    @PluginMethod
    fun start(call: PluginCall) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermissionCallback")
            return
        }
        doStart(call)
    }

    @PermissionCallback
    private fun micPermissionCallback(call: PluginCall) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            doStart(call)
        } else {
            call.reject("permission_denied")
        }
    }

    private fun doStart(call: PluginCall) {
        try {
            val dir = context.cacheDir
            val file = File(dir, "recording_${System.currentTimeMillis()}.m4a")
            outputFile = file
            @Suppress("DEPRECATION")
            val mr = MediaRecorder()
            mr.setAudioSource(MediaRecorder.AudioSource.MIC)
            mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mr.setOutputFile(file.absolutePath)
            mr.prepare()
            mr.start()
            recorder = mr
            recording = true
            paused = false
            call.resolve()
        } catch (e: Exception) {
            call.reject(e.message ?: "gagal memulai rekaman")
        }
    }

    @PluginMethod
    fun pause(call: PluginCall) {
        try {
            val mr = recorder
            if (mr != null && recording && !paused) {
                mr.pause()
                paused = true
            }
            call.resolve()
        } catch (e: Exception) {
            call.reject(e.message ?: "gagal menjeda rekaman")
        }
    }

    @PluginMethod
    fun resume(call: PluginCall) {
        try {
            val mr = recorder
            if (mr != null && recording && paused) {
                mr.resume()
                paused = false
            }
            call.resolve()
        } catch (e: Exception) {
            call.reject(e.message ?: "gagal melanjutkan rekaman")
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        try {
            if (paused) {
                recorder?.resume()
                paused = false
            }
            recorder?.stop()
            recorder?.release()
            recorder = null
            recording = false
            val file = outputFile
            if (file != null && file.exists()) {
                val bytes = file.readBytes()
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                val mime = "audio/mp4"
                val dataUrl = "data:$mime;base64,$b64"
                val result = JSObject()
                result.put("dataUrl", dataUrl)
                result.put("mime", mime)
                result.put("size", file.length().toInt())
                call.resolve(result)
                file.delete()
                outputFile = null
            } else {
                call.reject("no file")
            }
        } catch (e: Exception) {
            call.reject(e.message ?: "gagal menghentikan rekaman")
        }
    }

    @PluginMethod
    fun isRecording(call: PluginCall) {
        val result = JSObject()
        result.put("recording", recording)
        call.resolve(result)
    }
}
