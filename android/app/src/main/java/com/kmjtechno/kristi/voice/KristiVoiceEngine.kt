package com.kmjtechno.kristi.voice

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.util.Locale

class KristiVoiceEngine(private val context: Context) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var mediaPlayer: MediaPlayer? = null
    private var pendingUtterance: Triple<String, String, () -> Unit>? = null

    private val mediaAudioAttrs: AudioAttributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build()

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true
                tts?.setAudioAttributes(mediaAudioAttrs)
                selectBestIndianVoice("hi-IN")
                val pending = pendingUtterance
                pendingUtterance = null
                if (pending != null) {
                    speakDeviceTts(pending.first, pending.second, pending.third)
                }
            }
        }
    }

    private fun requestMediaFocus() {
        try {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(mediaAudioAttrs)
                .build()
            audioManager?.requestAudioFocus(req)
        } catch (_: Exception) {
        }
    }

    private fun cleanForSpeech(raw: String): String {
        return raw
            .replace(Regex("https?://\\S+"), "")
            .replace(Regex("[*_`#~|]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(550)
    }

    private fun selectBestIndianVoice(langTag: String) {
        val engine = tts ?: return
        engine.setAudioAttributes(mediaAudioAttrs)
        engine.setSpeechRate(1.02f)
        engine.setPitch(1.04f)

        val candidates = if (langTag.startsWith("en")) {
            listOf(Locale("en", "IN"), Locale("hi", "IN"), Locale.US, Locale.getDefault())
        } else {
            listOf(Locale("hi", "IN"), Locale("en", "IN"), Locale.getDefault())
        }

        var chosenLocale = Locale.getDefault()
        for (loc in candidates) {
            val avail = try { engine.isLanguageAvailable(loc) } catch (_: Exception) { TextToSpeech.LANG_NOT_SUPPORTED }
            if (avail >= TextToSpeech.LANG_AVAILABLE) {
                engine.language = loc
                chosenLocale = loc
                break
            }
        }

        try {
            val bestVoice = engine.voices
                ?.filter { v ->
                    v.locale.language.equals(chosenLocale.language, ignoreCase = true) &&
                        (v.locale.country.equals("IN", ignoreCase = true) || chosenLocale.country.isBlank()) &&
                        !v.name.contains("male", ignoreCase = true)
                }
                ?.sortedBy { if (it.isNetworkConnectionRequired) 1 else 0 }
                ?.firstOrNull()
            if (bestVoice != null) {
                engine.voice = bestVoice
            }
        } catch (_: Exception) {
        }
    }

    fun startListening(
        langTag: String = "hi-IN",
        onPartial: (String) -> Unit,
        onRms: (Float) -> Unit,
        onFinal: (String) -> Unit,
        onError: (String) -> Unit
    ) {
        mainHandler.post {
            stopSpeaking()
            stopListeningInternal()

            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                onError("Android Speech Recognition unavailable on this device")
                return@post
            }

            val sr = SpeechRecognizer.createSpeechRecognizer(context)
            speechRecognizer = sr
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {
                    val normalized = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
                    onRms(normalized)
                }

                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {
                    onRms(0f)
                }

                override fun onError(error: Int) {
                    onRms(0f)
                    val msg = when (error) {
                        SpeechRecognizer.ERROR_AUDIO -> "Audio recording error"
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Mic permission required"
                        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Network speech error"
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Kuch sunai nahi diya — dubara boliye"
                        else -> "Mic retry karein (code $error)"
                    }
                    onError(msg)
                }

                override fun onResults(results: Bundle?) {
                    onRms(0f)
                    val text = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                        .orEmpty()
                    if (text.isNotEmpty()) onFinal(text) else onError("Kuch sunai nahi diya")
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    val partial = partialResults
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                        .orEmpty()
                    if (partial.isNotEmpty()) onPartial(partial)
                }

                override fun onEvent(eventType: Int, params: Bundle?) {}
            })

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, langTag)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, langTag)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L)
            }
            sr.startListening(intent)
        }
    }

    fun speak(
        text: String,
        neuralMp3: ByteArray?,
        langTag: String = "hi-IN",
        onComplete: () -> Unit
    ) {
        val clean = cleanForSpeech(text)
        if (clean.isBlank()) {
            mainHandler.post { onComplete() }
            return
        }
        mainHandler.post {
            stopSpeaking()
            requestMediaFocus()
            if (neuralMp3 != null && neuralMp3.size > 256) {
                try {
                    val file = File(context.cacheDir, "kristi_neural_tts.mp3")
                    file.writeBytes(neuralMp3)
                    val mp = MediaPlayer().apply {
                        setAudioAttributes(mediaAudioAttrs)
                        setVolume(1.0f, 1.0f)
                        setDataSource(file.absolutePath)
                        setOnCompletionListener {
                            releasePlayer()
                            onComplete()
                        }
                        setOnErrorListener { _, _, _ ->
                            releasePlayer()
                            speakDeviceTts(clean, langTag, onComplete)
                            true
                        }
                        prepare()
                        start()
                    }
                    mediaPlayer = mp
                    return@post
                } catch (_: Exception) {
                    releasePlayer()
                }
            }
            speakDeviceTts(clean, langTag, onComplete)
        }
    }

    private fun speakDeviceTts(text: String, langTag: String, onComplete: () -> Unit) {
        val engine = tts
        if (engine == null) {
            onComplete()
            return
        }
        if (!ttsReady) {
            pendingUtterance = Triple(text, langTag, onComplete)
            return
        }
        selectBestIndianVoice(langTag)
        val uttId = "kristi_${System.currentTimeMillis()}"
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) {
                mainHandler.post { onComplete() }
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                mainHandler.post { onComplete() }
            }
        })
        val params = Bundle().apply {
            putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC)
            putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
        }
        val res = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, uttId)
        if (res == TextToSpeech.ERROR) {
            onComplete()
        }
    }

    fun stopSpeaking() {
        mainHandler.post {
            pendingUtterance = null
            releasePlayer()
            try { tts?.stop() } catch (_: Exception) {}
        }
    }

    fun stopListening() {
        mainHandler.post { stopListeningInternal() }
    }

    private fun stopListeningInternal() {
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }
        speechRecognizer = null
    }

    private fun releasePlayer() {
        try {
            mediaPlayer?.stop()
            mediaPlayer?.release()
        } catch (_: Exception) {
        }
        mediaPlayer = null
    }

    fun release() {
        stopListening()
        stopSpeaking()
        try { tts?.shutdown() } catch (_: Exception) {}
        tts = null
    }
}
