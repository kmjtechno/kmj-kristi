package com.kmjtechno.kristi.voice

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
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
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var mediaPlayer: MediaPlayer? = null

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true
                selectIndianVoice("hi-IN")
            }
        }
    }

    private fun selectIndianVoice(langTag: String) {
        val engine = tts ?: return
        val locale = if (langTag.startsWith("en")) Locale("en", "IN") else Locale("hi", "IN")
        engine.language = locale
        engine.setSpeechRate(1.04f)
        try {
            val best = engine.voices?.firstOrNull { v ->
                !v.isNetworkConnectionRequired &&
                    v.locale.country.equals("IN", ignoreCase = true) &&
                    v.locale.language.equals(locale.language, ignoreCase = true)
            } ?: engine.voices?.firstOrNull { v ->
                v.locale.country.equals("IN", ignoreCase = true)
            }
            if (best != null) engine.voice = best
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
        mainHandler.post {
            stopSpeaking()
            if (neuralMp3 != null && neuralMp3.size > 256) {
                try {
                    val file = File(context.cacheDir, "kristi_neural_tts.mp3")
                    file.writeBytes(neuralMp3)
                    val mp = MediaPlayer().apply {
                        setAudioAttributes(
                            AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_ASSISTANT)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                .build()
                        )
                        setDataSource(file.absolutePath)
                        setOnCompletionListener {
                            releasePlayer()
                            onComplete()
                        }
                        setOnErrorListener { _, _, _ ->
                            releasePlayer()
                            speakDeviceTts(text, langTag, onComplete)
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
            speakDeviceTts(text, langTag, onComplete)
        }
    }

    private fun speakDeviceTts(text: String, langTag: String, onComplete: () -> Unit) {
        val engine = tts
        if (!ttsReady || engine == null || text.isBlank()) {
            onComplete()
            return
        }
        selectIndianVoice(langTag)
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
        engine.speak(text.take(600), TextToSpeech.QUEUE_FLUSH, null, uttId)
    }

    fun stopSpeaking() {
        mainHandler.post {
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
