package com.kmjtechno.kristi.voice

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.kmjtechno.kristi.data.TtsFetchResult
import com.kmjtechno.kristi.data.VoiceDiagnostics
import java.io.File
import java.util.Locale
import java.util.UUID

class KristiVoiceEngine(
    private val context: Context,
    private val onPartial: (String) -> Unit,
    private val onFinal: (String) -> Unit,
    private val onState: (listening: Boolean, speaking: Boolean, status: String) -> Unit,
    private val onDiagnostics: (VoiceDiagnostics) -> Unit
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var ttsEngineName = "Initializing..."
    private var mediaPlayer: MediaPlayer? = null
    private var focusRequest: AudioFocusRequest? = null
    private var onSpeakComplete: (() -> Unit)? = null

    init {
        initAndroidTts(preferGoogle = true)
    }

    private fun initAndroidTts(preferGoogle: Boolean) {
        val listener = TextToSpeech.OnInitListener { status ->
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true
                ttsEngineName = if (preferGoogle) "Google TTS" else "System TTS"
                configureTtsAudioAndLocale("hi-IN")
                emitDiag(state = "TTS Ready ($ttsEngineName)", engine = ttsEngineName)
            } else if (preferGoogle) {
                // Fallback to default device TTS if Google TTS package is unavailable
                initAndroidTts(preferGoogle = false)
            } else {
                ttsReady = false
                ttsEngineName = "Device TTS Unavailable (code $status)"
                emitDiag(state = "Device TTS Failed", engine = ttsEngineName, error = "TTS init=$status")
            }
        }
        tts = try {
            if (preferGoogle) {
                TextToSpeech(context.applicationContext, listener, "com.google.android.tts")
            } else {
                TextToSpeech(context.applicationContext, listener)
            }
        } catch (_: Throwable) {
            TextToSpeech(context.applicationContext, listener)
        }
    }

    private fun configureTtsAudioAndLocale(langTag: String) {
        val engine = tts ?: return
        engine.setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
        )
        val desired = if (langTag.startsWith("en")) Locale("en", "IN") else Locale("hi", "IN")
        val res = engine.setLanguage(desired)
        if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
            val fallbackRes = engine.setLanguage(Locale("en", "IN"))
            if (fallbackRes == TextToSpeech.LANG_MISSING_DATA || fallbackRes == TextToSpeech.LANG_NOT_SUPPORTED) {
                engine.setLanguage(Locale.getDefault())
            }
        }
        engine.setSpeechRate(1.02f)
        engine.setPitch(1.04f)
    }

    fun getMediaVolumePct(): Int {
        val cur = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
        val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        return ((cur * 100) / max).coerceIn(0, 100)
    }

    private fun requestSpeechFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .build()
            focusRequest = req
            audioManager.requestAudioFocus(req)
        }
    }

    private fun abandonSpeechFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
            focusRequest = null
        }
    }

    private fun emitDiag(state: String, engine: String, error: String = "") {
        mainHandler.post {
            onDiagnostics(
                VoiceDiagnostics(
                    stateLabel = state,
                    lastEngine = engine,
                    mediaVolumePct = getMediaVolumePct(),
                    ttsReady = ttsReady,
                    lastError = error
                )
            )
        }
    }

    fun startListening(langTag: String = "hi-IN") {
        mainHandler.post {
            stopSpeakingInternal(resetStatus = false)
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                onState(false, false, "Google Speech Services not installed on device")
                emitDiag("STT Missing", ttsEngineName, "SpeechRecognizer unavailable")
                return@post
            }
            recognizer?.destroy()
            recognizer = SpeechRecognizer.createSpeechRecognizer(context).apply {
                setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        onState(true, false, "Kristi sun rahi hai...")
                        emitDiag("Listening ($langTag)", ttsEngineName)
                    }
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {
                        onState(false, false, "Processing voice...")
                    }
                    override fun onError(error: Int) {
                        val msg = when (error) {
                            SpeechRecognizer.ERROR_NO_MATCH -> "Kuch sunai nahi diya — dubara bolen"
                            SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Voice timeout — mic tap karein"
                            SpeechRecognizer.ERROR_AUDIO -> "Mic audio error"
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Mic permission chahiye"
                            else -> "Voice recognition code $error"
                        }
                        onState(false, false, msg)
                        emitDiag("STT Error $error", ttsEngineName, msg)
                    }
                    override fun onResults(results: Bundle?) {
                        val text = results
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                            .trim()
                        onState(false, false, if (text.isNotBlank()) "Heard: $text" else "Tap mic to speak")
                        if (text.isNotBlank()) onFinal(text)
                    }
                    override fun onPartialResults(partialResults: Bundle?) {
                        val partial = partialResults
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                        if (partial.isNotBlank()) onPartial(partial)
                    }
                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })
            }
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, langTag)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, langTag)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            }
            recognizer?.startListening(intent)
        }
    }

    fun stopListening() {
        mainHandler.post {
            runCatching { recognizer?.stopListening() }
            onState(false, false, "Tap mic to speak")
        }
    }

    fun speak(
        text: String,
        ttsResult: TtsFetchResult,
        langTag: String = "hi-IN",
        onDone: () -> Unit = {}
    ) {
        mainHandler.post {
            // CRITICAL FIX: stop previous playback synchronously so it NEVER kills the new MediaPlayer
            stopSpeakingInternal(resetStatus = false)
            onSpeakComplete = onDone
            val volPct = getMediaVolumePct()
            val volWarn = if (volPct == 0) " (Phone Media Volume 0% hai!)" else ""
            requestSpeechFocus()

            if (ttsResult.ok && ttsResult.bytes != null && ttsResult.bytes.size > 128) {
                val kb = String.format(Locale.US, "%.1f KB", ttsResult.bytes.size / 1024f)
                val played = playMp3Bytes(ttsResult.bytes, "${ttsResult.provider} ($kb)", volWarn)
                if (played) return@post
            }

            // Tier 2: Android Local TTS Fallback
            val serverReason = if (!ttsResult.ok) "Server TTS: ${ttsResult.error}" else "MediaPlayer fallback"
            speakWithAndroidTts(text, langTag, serverReason, volWarn)
        }
    }

    private fun playMp3Bytes(bytes: ByteArray, providerLabel: String, volWarn: String): Boolean {
        return try {
            val tmp = File(context.cacheDir, "kristi_tts_${System.currentTimeMillis()}.mp3")
            tmp.writeBytes(bytes)
            val mp = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                setDataSource(tmp.absolutePath)
                setVolume(1.0f, 1.0f)
                setOnCompletionListener {
                    tmp.delete()
                    abandonSpeechFocus()
                    onState(false, false, "Ready · $providerLabel$volWarn")
                    emitDiag("Played OK", providerLabel)
                    onSpeakComplete?.invoke()
                }
                setOnErrorListener { _, what, extra ->
                    tmp.delete()
                    abandonSpeechFocus()
                    emitDiag("MP3 Error", providerLabel, "MediaPlayer($what,$extra)")
                    onState(false, false, "Audio playback error ($what)")
                    true
                }
                prepare()
                start()
            }
            mediaPlayer = mp
            onState(false, true, "Kristi bol rahi hai ($providerLabel)$volWarn")
            emitDiag("Speaking MP3", providerLabel)
            true
        } catch (e: Throwable) {
            emitDiag("MP3 Decode Failed", providerLabel, e.message ?: "MediaPlayer exception")
            false
        }
    }

    private fun speakWithAndroidTts(
        text: String,
        langTag: String,
        fallbackReason: String,
        volWarn: String
    ) {
        val engine = tts
        if (!ttsReady || engine == null) {
            abandonSpeechFocus()
            val err = "$fallbackReason | Local TTS not ready"
            onState(false, false, "Voice error: $err")
            emitDiag("No Audio Engine", ttsEngineName, err)
            onSpeakComplete?.invoke()
            return
        }
        configureTtsAudioAndLocale(langTag)
        val uid = UUID.randomUUID().toString()
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                mainHandler.post {
                    onState(false, true, "Kristi bol rahi hai ($ttsEngineName)$volWarn")
                    emitDiag("Speaking Local TTS", ttsEngineName, fallbackReason)
                }
            }
            override fun onDone(utteranceId: String?) {
                mainHandler.post {
                    abandonSpeechFocus()
                    onState(false, false, "Ready · $ttsEngineName$volWarn")
                    emitDiag("Played Local OK", ttsEngineName, fallbackReason)
                    onSpeakComplete?.invoke()
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                mainHandler.post {
                    abandonSpeechFocus()
                    onState(false, false, "Device TTS error")
                    emitDiag("Local TTS Error", ttsEngineName, "Utterance failed")
                    onSpeakComplete?.invoke()
                }
            }
        })
        val params = Bundle().apply {
            putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC)
            putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
        }
        val queued = engine.speak(text.take(900), TextToSpeech.QUEUE_FLUSH, params, uid)
        if (queued != TextToSpeech.SUCCESS) {
            abandonSpeechFocus()
            onState(false, false, "Device TTS queue failed ($queued)")
            emitDiag("TTS Queue Failed", ttsEngineName, "code=$queued | $fallbackReason")
            onSpeakComplete?.invoke()
        }
    }

    private fun stopSpeakingInternal(resetStatus: Boolean) {
        runCatching {
            mediaPlayer?.stop()
            mediaPlayer?.release()
        }
        mediaPlayer = null
        runCatching { tts?.stop() }
        abandonSpeechFocus()
        if (resetStatus) {
            onState(false, false, "Tap mic to speak")
        }
    }

    fun stopSpeaking() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            stopSpeakingInternal(resetStatus = true)
        } else {
            mainHandler.post { stopSpeakingInternal(resetStatus = true) }
        }
    }

    fun release() {
        mainHandler.post {
            stopSpeakingInternal(resetStatus = false)
            runCatching { recognizer?.destroy() }
            runCatching { tts?.shutdown() }
        }
    }
}
