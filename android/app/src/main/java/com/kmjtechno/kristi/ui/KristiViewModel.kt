package com.kmjtechno.kristi.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.kmjtechno.kristi.BuildConfig
import com.kmjtechno.kristi.data.AppUpdater
import com.kmjtechno.kristi.data.ChatMessage
import com.kmjtechno.kristi.data.KristiApiClient
import com.kmjtechno.kristi.data.KristiNotificationHelper
import com.kmjtechno.kristi.data.KristiPermissions
import com.kmjtechno.kristi.data.KristiUiState
import com.kmjtechno.kristi.data.SessionPrefs
import com.kmjtechno.kristi.voice.KristiVoiceEngine
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

class KristiViewModel(app: Application) : AndroidViewModel(app) {
    private val prefs = SessionPrefs(app)
    private val api = KristiApiClient()

    private val _state = MutableStateFlow(
        KristiUiState(
            serverUrl = prefs.getServerUrl(),
            hasSession = prefs.getSessionSecret().isNotBlank(),
            persona = prefs.getPersona(),
            autoSpeak = prefs.isAutoSpeakEnabled(),
            messages = listOf(
                ChatMessage(
                    id = "welcome",
                    role = "assistant",
                    text = "Namaste! Main Kristi hoon — KMJ TECHNO Super Admin AI (v${BuildConfig.VERSION_NAME}). Voice ya text se poore KMJ ecosystem ko command karein.",
                    spokenText = "नमस्ते! मैं क्रिस्टी हूँ, के एम जे टेक्नो की सुपर एडमिन एआई। बताइए, आज क्या करना है?"
                )
            )
        )
    )
    val state: StateFlow<KristiUiState> = _state.asStateFlow()

    private val voice = KristiVoiceEngine(
        context = app,
        onPartial = { partial ->
            _state.update { it.copy(partialTranscript = partial) }
        },
        onFinal = { finalText ->
            _state.update { it.copy(partialTranscript = "") }
            sendMessage(finalText, fromVoice = true)
        },
        onState = { listening, speaking, status ->
            _state.update {
                it.copy(
                    isListening = listening,
                    isSpeaking = speaking,
                    voiceStatus = status
                )
            }
        },
        onDiagnostics = { diag ->
            _state.update { it.copy(voiceDiag = diag) }
        }
    )

    private var lastKnownApprovalsCount = -1

    init {
        KristiNotificationHelper.ensureChannel(getApplication())
        refreshPermissions()
        if (_state.value.hasSession) {
            refreshAll()
            refreshAutonomousStatus()
            refreshRoutines()
            checkForUpdates(silent = true)
            startProactiveWatcher()
        }
    }

    fun refreshPermissions() {
        val status = KristiPermissions.inspect(getApplication())
        _state.update { it.copy(permissions = status) }
    }

    fun setJarvisLiveMode(enabled: Boolean) {
        if (enabled) {
            prefs.saveAutoSpeak(true)
            _state.update {
                it.copy(
                    jarvisLiveMode = true,
                    autoSpeak = true,
                    continuousVoice = true
                )
            }
        } else {
            voice.stopListening()
            _state.update { it.copy(jarvisLiveMode = false) }
        }
    }

    fun handleJarvisOrbTap() {
        if (_state.value.isSpeaking) {
            voice.stopSpeaking()
            val lang = if (_state.value.persona.startsWith("neerja")) "en-IN" else "hi-IN"
            voice.startListening(lang)
        } else {
            toggleMic()
        }
    }

    private fun startProactiveWatcher() {
        viewModelScope.launch {
            while (true) {
                delay(30_000L)
                if (!_state.value.hasSession) continue
                val secret = prefs.getSessionSecret()
                val url = _state.value.serverUrl
                if (secret.isBlank()) continue
                api.fetchApprovals(url, secret).onSuccess { list ->
                    val prev = lastKnownApprovalsCount
                    lastKnownApprovalsCount = list.size
                    val alertToast = if (prev >= 0 && list.size > prev) {
                        KristiNotificationHelper.showApprovalAlert(
                            getApplication(),
                            list.size,
                            list.firstOrNull()?.action.orEmpty()
                        )
                        "Alert: ${list.size} Tier-C approval(s) waiting in Gate tab!"
                    } else null
                    _state.update {
                        it.copy(
                            approvals = list,
                            toastMessage = alertToast ?: it.toastMessage
                        )
                    }
                }
            }
        }
    }

    fun selectTab(index: Int) {
        _state.update { it.copy(selectedTab = index) }
        if (index == 1 || index == 2 || index == 3) {
            refreshAll()
            if (index == 1) refreshAutonomousStatus()
            if (index == 3) refreshRoutines()
        } else if (index == 4) {
            checkForUpdates(silent = true)
        }
    }

    fun refreshRoutines() {
        val secret = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (secret.isBlank()) return
        viewModelScope.launch {
            api.fetchRoutines(url, secret).onSuccess { list ->
                _state.update { it.copy(routines = list) }
            }
        }
    }

    fun toggleRoutine(id: String, enabled: Boolean) {
        val secret = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (secret.isBlank()) return
        viewModelScope.launch {
            api.toggleRoutine(url, secret, id, enabled).onSuccess {
                _state.update {
                    it.copy(
                        routines = it.routines.map { r -> if (r.id == id) r.copy(enabled = enabled) else r },
                        toastMessage = if (enabled) "Routine enabled" else "Routine paused"
                    )
                }
            }.onFailure { err ->
                _state.update { it.copy(toastMessage = "Routine error: ${err.message}") }
            }
        }
    }

    fun runDreamConsolidation() {
        val secret = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (secret.isBlank() || _state.value.isRunningDream) return
        viewModelScope.launch {
            _state.update { it.copy(isRunningDream = true) }
            api.runDreamConsolidation(url, secret).onSuccess { msg ->
                _state.update {
                    it.copy(
                        isRunningDream = false,
                        lastDreamSummary = msg,
                        toastMessage = msg
                    )
                }
                refreshAll()
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        isRunningDream = false,
                        toastMessage = "Dream failed: ${err.message}"
                    )
                }
            }
        }
    }

    fun pushLiveBriefing() {
        val secret = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (secret.isBlank() || _state.value.isPushingBriefing) return
        viewModelScope.launch {
            _state.update { it.copy(isPushingBriefing = true) }
            api.pushLiveBriefing(url, secret).onSuccess { msg ->
                _state.update {
                    it.copy(
                        isPushingBriefing = false,
                        toastMessage = "Briefing pushed: $msg"
                    )
                }
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        isPushingBriefing = false,
                        toastMessage = "Briefing push failed: ${err.message}"
                    )
                }
            }
        }
    }

    fun refreshAutonomousStatus() {
        val secret = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (secret.isBlank()) return
        viewModelScope.launch {
            api.fetchAutonomousStatus(url, secret).onSuccess { st ->
                _state.update { it.copy(autonomous = st) }
            }
        }
    }

    fun triggerAutonomousTick(targetProject: String? = null) {
        val secret = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (secret.isBlank() || _state.value.isRunningTick) return
        viewModelScope.launch {
            _state.update { it.copy(isRunningTick = true) }
            api.triggerAutonomousTick(url, secret, targetProject).onSuccess { msg ->
                _state.update {
                    it.copy(
                        isRunningTick = false,
                        lastTickSummary = msg,
                        toastMessage = "24x7 Tick: $msg"
                    )
                }
                refreshAutonomousStatus()
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        isRunningTick = false,
                        toastMessage = "Tick failed: ${err.message}"
                    )
                }
            }
        }
    }

    fun launchDevMission(repo: String, goal: String) {
        val secret = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (secret.isBlank() || goal.isBlank() || _state.value.isLaunchingMission) return
        viewModelScope.launch {
            _state.update { it.copy(isLaunchingMission = true) }
            api.launchDevMission(url, secret, repo, goal).onSuccess { msg ->
                _state.update {
                    it.copy(
                        isLaunchingMission = false,
                        toastMessage = msg
                    )
                }
                refreshAutonomousStatus()
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        isLaunchingMission = false,
                        toastMessage = "Mission error: ${err.message}"
                    )
                }
            }
        }
    }

    fun clearToast() {
        _state.update { it.copy(toastMessage = null) }
    }

    fun login(serverUrl: String, token: String) {
        val cleanUrl = serverUrl.trim().ifBlank { "https://kristi.kmjtechno.com" }
        val cleanToken = token.trim()
        if (cleanToken.isBlank()) {
            _state.update { it.copy(authError = "Super Admin Token daalein") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(isConnecting = true, authError = null) }
            val result = api.verifyConnection(cleanUrl, cleanToken)
            result.onSuccess { vitals ->
                prefs.saveServerUrl(cleanUrl)
                prefs.saveSessionSecret(cleanToken)
                _state.update {
                    it.copy(
                        serverUrl = cleanUrl,
                        hasSession = true,
                        isConnecting = false,
                        authError = null,
                        vitals = vitals,
                        toastMessage = "Connected to KMJ-elite (${vitals.version})"
                    )
                }
                refreshAll()
                checkForUpdates(silent = true)
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        isConnecting = false,
                        authError = err.message ?: "Connection failed"
                    )
                }
            }
        }
    }

    fun logout() {
        voice.stopSpeaking()
        voice.stopListening()
        prefs.clearSession()
        _state.update {
            it.copy(
                hasSession = false,
                authError = null,
                toastMessage = "Session locked"
            )
        }
    }

    fun setPersona(persona: String) {
        prefs.savePersona(persona)
        _state.update { it.copy(persona = persona) }
    }

    fun toggleAutoSpeak() {
        val next = !_state.value.autoSpeak
        prefs.saveAutoSpeak(next)
        _state.update { it.copy(autoSpeak = next) }
    }

    fun toggleContinuousVoice() {
        val next = !_state.value.continuousVoice
        _state.update { it.copy(continuousVoice = next) }
    }

    fun toggleMic() {
        if (_state.value.isListening) {
            voice.stopListening()
        } else {
            val lang = if (_state.value.persona.startsWith("neerja")) "en-IN" else "hi-IN"
            voice.startListening(lang)
        }
    }

    fun stopSpeaking() {
        voice.stopSpeaking()
    }

    fun testVoice() {
        val persona = _state.value.persona
        val sample = if (persona.startsWith("neerja")) {
            "Hello! I am Kristi, KMJ Techno Super Admin AI. Voice output is now loud and clear."
        } else {
            "नमस्ते! मैं क्रिस्टी हूँ, के एम जे टेक्नो की सुपर एडमिन एआई। अब मेरी आवाज़ बिल्कुल साफ़ आ रही है।"
        }
        speakOut(sample, autoResumeMic = false)
    }

    fun replayMessage(msg: ChatMessage) {
        speakOut(msg.spokenText.ifBlank { msg.text }, autoResumeMic = false)
    }

    fun sendMessage(rawText: String, fromVoice: Boolean = false) {
        val text = rawText.trim()
        if (text.isBlank()) return
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        val userMsg = ChatMessage(id = UUID.randomUUID().toString(), role = "user", text = text)
        _state.update {
            it.copy(
                messages = it.messages + userMsg,
                isThinking = true,
                liveStepLabel = "Connecting to Kristi live stream...",
                voiceStatus = "Kristi soch rahi hai..."
            )
        }
        viewModelScope.launch {
            val res = api.sendChatStream(url, token, text, fromVoice, _state.value.messages) { stepLabel ->
                _state.update { it.copy(liveStepLabel = stepLabel, voiceStatus = stepLabel) }
            }
            res.onSuccess { (reply, spoken) ->
                val aiMsg = ChatMessage(
                    id = UUID.randomUUID().toString(),
                    role = "assistant",
                    text = reply,
                    spokenText = spoken
                )
                _state.update {
                    it.copy(
                        messages = it.messages + aiMsg,
                        isThinking = false,
                        liveStepLabel = "",
                        voiceStatus = "Reply received"
                    )
                }
                if (_state.value.autoSpeak || fromVoice) {
                    speakOut(spoken, autoResumeMic = _state.value.continuousVoice && fromVoice)
                }
            }.onFailure { err ->
                val errMsg = ChatMessage(
                    id = UUID.randomUUID().toString(),
                    role = "assistant",
                    text = "Server error: ${err.message ?: "Unable to reach KMJ-elite"}"
                )
                _state.update {
                    it.copy(
                        messages = it.messages + errMsg,
                        isThinking = false,
                        liveStepLabel = "",
                        voiceStatus = "Error: ${err.message}"
                    )
                }
            }
        }
    }

    private fun speakOut(text: String, autoResumeMic: Boolean) {
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        val persona = _state.value.persona
        val lang = if (persona.startsWith("neerja")) "en-IN" else "hi-IN"
        viewModelScope.launch {
            _state.update { it.copy(voiceStatus = "Generating voice audio...") }
            val ttsRes = api.fetchNeuralTts(url, token, text, persona)
            voice.speak(text, ttsRes, lang) {
                if (autoResumeMic && _state.value.continuousVoice) {
                    voice.startListening(lang)
                }
            }
        }
    }

    fun refreshAll() {
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (token.isBlank()) return
        viewModelScope.launch {
            api.verifyConnection(url, token).onSuccess { v ->
                _state.update { it.copy(vitals = v) }
            }
            api.fetchApprovals(url, token).onSuccess { list ->
                _state.update { it.copy(approvals = list) }
            }
            api.fetchEcosystem(url, token).onSuccess { list ->
                _state.update { it.copy(ecosystem = list) }
            }
            api.fetchBrainExport(url, token).onSuccess { (mems, intents, receipts) ->
                _state.update {
                    it.copy(
                        memories = mems,
                        intents = intents,
                        receipts = receipts
                    )
                }
            }
        }
    }

    fun decideApproval(id: String, approve: Boolean) {
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        viewModelScope.launch {
            api.decideApproval(url, token, id, approve).onSuccess { msg ->
                _state.update { it.copy(toastMessage = msg) }
                refreshAll()
            }.onFailure { err ->
                _state.update { it.copy(toastMessage = "Approval error: ${err.message}") }
            }
        }
    }

    fun addMemory(title: String, body: String) {
        if (title.isBlank() || body.isBlank()) return
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        viewModelScope.launch {
            api.addMemory(url, token, title, body).onSuccess {
                _state.update { it.copy(toastMessage = "Memory saved to Kristi Brain") }
                refreshAll()
            }.onFailure { err ->
                _state.update { it.copy(toastMessage = "Save failed: ${err.message}") }
            }
        }
    }

    fun toggleMute(minutes: Int) {
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        viewModelScope.launch {
            api.toggleMute(url, token, minutes).onSuccess { msg ->
                _state.update { it.copy(toastMessage = msg) }
                refreshAll()
            }.onFailure { err ->
                _state.update { it.copy(toastMessage = "Mute error: ${err.message}") }
            }
        }
    }

    fun checkForUpdates(silent: Boolean = false) {
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (token.isBlank()) return
        viewModelScope.launch {
            _state.update { it.copy(isCheckingUpdate = true) }
            api.fetchAndroidLatest(url, token).onSuccess { info ->
                val hasNewer = info.apkReady && info.versionCode > BuildConfig.VERSION_CODE
                _state.update {
                    it.copy(
                        updateInfo = info,
                        updateAvailable = hasNewer,
                        isCheckingUpdate = false,
                        otaMessage = when {
                            hasNewer -> "New update v${info.versionName} ready to install!"
                            !info.apkReady -> "App up to date (v${BuildConfig.VERSION_NAME}) · Server OTA APK not staged yet"
                            else -> "Latest version installed (v${BuildConfig.VERSION_NAME})"
                        },
                        toastMessage = if (!silent) {
                            if (hasNewer) "Update v${info.versionName} available!" else "Already on latest v${BuildConfig.VERSION_NAME}"
                        } else it.toastMessage
                    )
                }
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        isCheckingUpdate = false,
                        otaMessage = "Update check: ${err.message}",
                        toastMessage = if (!silent) "Update check failed: ${err.message}" else it.toastMessage
                    )
                }
            }
        }
    }

    fun downloadAndInstallUpdate() {
        val token = prefs.getSessionSecret()
        val url = _state.value.serverUrl
        if (token.isBlank() || _state.value.isDownloadingUpdate) return
        viewModelScope.launch {
            _state.update {
                it.copy(
                    isDownloadingUpdate = true,
                    downloadProgress = 1,
                    otaMessage = "Downloading latest Kristi APK from KMJ-elite..."
                )
            }
            val dest = AppUpdater.getUpdatesFile(getApplication())
            api.downloadLatestApk(url, token, dest) { pct ->
                _state.update { it.copy(downloadProgress = pct) }
            }.onSuccess { apkFile ->
                _state.update {
                    it.copy(
                        isDownloadingUpdate = false,
                        downloadProgress = 100,
                        otaMessage = "APK downloaded — launching Android installer..."
                    )
                }
                AppUpdater.triggerApkInstall(getApplication(), apkFile).onFailure { err ->
                    _state.update {
                        it.copy(
                            otaMessage = err.message,
                            toastMessage = err.message
                        )
                    }
                }
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        isDownloadingUpdate = false,
                        downloadProgress = 0,
                        otaMessage = "Download failed: ${err.message}",
                        toastMessage = "OTA failed: ${err.message}"
                    )
                }
            }
        }
    }

    override fun onCleared() {
        voice.release()
        super.onCleared()
    }
}
