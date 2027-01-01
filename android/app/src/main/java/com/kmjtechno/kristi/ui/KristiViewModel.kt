package com.kmjtechno.kristi.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.kmjtechno.kristi.data.ApprovalItem
import com.kmjtechno.kristi.data.ChatMessage
import com.kmjtechno.kristi.data.KristiApiClient
import com.kmjtechno.kristi.data.KristiState
import com.kmjtechno.kristi.data.MemoryItem
import com.kmjtechno.kristi.data.SessionPrefs
import com.kmjtechno.kristi.data.UnauthorizedException
import com.kmjtechno.kristi.voice.KristiVoiceEngine
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class AppTab { CHAT, CONTROL, APPROVALS, MEMORY }
enum class VoiceMode { IDLE, LISTENING, THINKING, SPEAKING }

data class KristiUiState(
    val unlocked: Boolean = false,
    val serverUrl: String = SessionPrefs.DEFAULT_URL,
    val activeTab: AppTab = AppTab.CHAT,
    val loading: Boolean = false,
    val sending: Boolean = false,
    val speaking: Boolean = false,
    val deepAgent: Boolean = false,
    val autoSpeak: Boolean = true,
    val voiceLang: String = "hi-IN",
    val voicePersona: String = "swara",
    val state: KristiState = KristiState(),
    val messages: List<ChatMessage> = emptyList(),
    val memorySearchResults: List<MemoryItem>? = null,
    val liveVoiceOpen: Boolean = false,
    val voiceMode: VoiceMode = VoiceMode.IDLE,
    val voiceCaption: String = "Orb tap karke boliye...",
    val voiceRms: Float = 0f,
    val toastMessage: String? = null
)

class KristiViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = SessionPrefs(application)
    private val api = KristiApiClient(
        baseUrlProvider = { prefs.serverUrl },
        authProvider = { prefs.accessCode }
    )
    private val voice = KristiVoiceEngine(application)

    private val _ui = MutableStateFlow(
        KristiUiState(
            unlocked = prefs.accessCode.isNotBlank(),
            serverUrl = prefs.serverUrl,
            deepAgent = prefs.deepAgent,
            autoSpeak = prefs.autoSpeak,
            voiceLang = prefs.voiceLang,
            voicePersona = prefs.voicePersona,
            messages = prefs.loadChatHistory()
        )
    )
    val ui: StateFlow<KristiUiState> = _ui.asStateFlow()

    init {
        if (prefs.accessCode.isNotBlank()) {
            refreshState()
        }
    }

    fun selectTab(tab: AppTab) {
        _ui.update { it.copy(activeTab = tab) }
    }

    fun clearToast() {
        _ui.update { it.copy(toastMessage = null) }
    }

    private fun toast(msg: String) {
        _ui.update { it.copy(toastMessage = msg) }
    }

    fun unlock(serverUrl: String, accessCode: String) {
        val cleanUrl = serverUrl.trim().ifBlank { SessionPrefs.DEFAULT_URL }
        val cleanCode = accessCode.trim()
        if (cleanCode.isBlank()) {
            toast("Super Admin access token daalein")
            return
        }
        prefs.serverUrl = cleanUrl
        prefs.accessCode = cleanCode
        _ui.update { it.copy(serverUrl = cleanUrl, loading = true) }
        viewModelScope.launch {
            try {
                val st = api.getState()
                _ui.update { it.copy(unlocked = true, loading = false, state = st) }
                toast("KMJ Kristi AI unlocked (${st.version})")
            } catch (_: UnauthorizedException) {
                prefs.clearAccess()
                _ui.update { it.copy(unlocked = false, loading = false) }
                toast("Invalid Super Admin token")
            } catch (e: Exception) {
                _ui.update { it.copy(unlocked = false, loading = false) }
                toast("Connect failed: ${e.message ?: "network error"}")
            }
        }
    }

    fun lockApp() {
        closeLiveVoice()
        prefs.clearAccess()
        _ui.update { it.copy(unlocked = false) }
        toast("App locked")
    }

    fun refreshState() {
        if (!_ui.value.unlocked) return
        viewModelScope.launch {
            _ui.update { it.copy(loading = true) }
            try {
                val st = api.getState()
                _ui.update { it.copy(state = st, loading = false) }
            } catch (_: UnauthorizedException) {
                prefs.clearAccess()
                _ui.update { it.copy(unlocked = false, loading = false) }
                toast("Session expired — unlock again")
            } catch (e: Exception) {
                _ui.update { it.copy(loading = false) }
                toast("Sync error: ${e.message}")
            }
        }
    }

    fun toggleDeepAgent() {
        val next = !_ui.value.deepAgent
        prefs.deepAgent = next
        _ui.update { it.copy(deepAgent = next) }
        toast(if (next) "Deep Agent ReAct: ON" else "Fast Mode: ON")
    }

    fun toggleAutoSpeak() {
        val next = !_ui.value.autoSpeak
        prefs.autoSpeak = next
        if (!next) stopVoiceNow()
        _ui.update { it.copy(autoSpeak = next) }
        toast(if (next) "Kristi Voice Auto-Speak: ON" else "Kristi Voice Auto-Speak: OFF")
    }

    fun toggleVoiceLang() {
        val next = if (_ui.value.voiceLang == "hi-IN") "en-IN" else "hi-IN"
        prefs.voiceLang = next
        _ui.update { it.copy(voiceLang = next) }
        toast("Voice Language: $next")
    }

    fun toggleVoicePersona() {
        val next = if (_ui.value.voicePersona == "swara") "neerja" else "swara"
        prefs.voicePersona = next
        _ui.update { it.copy(voicePersona = next) }
        toast("Voice Persona: ${next.replaceFirstChar { it.uppercase() }}")
    }

    fun testVoice() {
        val sample = if (_ui.value.voiceLang == "hi-IN") {
            "Namaste! Main Kristi hoon, KMJ TECHNO ki Super Admin AI. Meri aawaz ab bilkul clear aa rahi hai."
        } else {
            "Hello! I am Kristi, your KMJ TECHNO Super Admin assistant. Voice output is working loud and clear."
        }
        toast("Testing Kristi Voice...")
        speakText(sample, continueLoop = false)
    }

    fun clearChat() {
        stopVoiceNow()
        prefs.clearChatHistory()
        _ui.update { it.copy(messages = emptyList()) }
    }

    private fun appendMessage(msg: ChatMessage) {
        val updated = (_ui.value.messages + msg).takeLast(40)
        prefs.saveChatHistory(updated)
        _ui.update { it.copy(messages = updated) }
    }

    fun sendChat(rawText: String, fromVoice: Boolean = false, forceSpeak: Boolean = false) {
        val text = rawText.trim()
        if (text.isBlank()) return
        appendMessage(ChatMessage(text = text, isUser = true))
        _ui.update {
            it.copy(
                sending = true,
                voiceMode = if (fromVoice && it.liveVoiceOpen) VoiceMode.THINKING else it.voiceMode,
                voiceCaption = if (fromVoice && it.liveVoiceOpen) "Kristi soch rahi hai..." else it.voiceCaption
            )
        }
        viewModelScope.launch {
            try {
                val reply = api.chat(
                    text = text,
                    history = _ui.value.messages,
                    multiStep = _ui.value.deepAgent,
                    fromVoice = fromVoice
                )
                appendMessage(
                    ChatMessage(
                        text = reply.reply,
                        isUser = false,
                        spokenReply = reply.spokenReply
                    )
                )
                _ui.update { it.copy(sending = false) }
                val shouldSpeak = forceSpeak || fromVoice || _ui.value.autoSpeak
                if (shouldSpeak) {
                    speakText(reply.spokenReply, continueLoop = fromVoice && _ui.value.liveVoiceOpen)
                }
                refreshState()
            } catch (e: Exception) {
                val errMsg = "Error: ${e.message ?: "server unreachable"}"
                appendMessage(ChatMessage(text = errMsg, isUser = false))
                _ui.update {
                    it.copy(
                        sending = false,
                        voiceMode = VoiceMode.IDLE,
                        voiceCaption = errMsg
                    )
                }
            }
        }
    }

    fun triggerBriefing() {
        _ui.update { it.copy(sending = true) }
        viewModelScope.launch {
            try {
                val b = api.briefing()
                appendMessage(ChatMessage(text = b.summary, isUser = false, spokenReply = b.spokenReply))
                _ui.update { it.copy(sending = false) }
                speakText(b.spokenReply, continueLoop = false)
                refreshState()
            } catch (e: Exception) {
                _ui.update { it.copy(sending = false) }
                toast("Briefing error: ${e.message}")
            }
        }
    }

    fun triggerSupremeCycle() {
        toast("Running Supreme Cycle...")
        viewModelScope.launch {
            try {
                val summary = api.runSupremeCycle()
                appendMessage(ChatMessage(text = summary, isUser = false))
                toast(summary)
                if (_ui.value.autoSpeak) speakText(summary, continueLoop = false)
                refreshState()
            } catch (e: Exception) {
                toast("Supreme Cycle error: ${e.message}")
            }
        }
    }

    fun triggerEcosystemScan() {
        toast("Scanning all 8 KMJ ecosystem apps...")
        viewModelScope.launch {
            try {
                val summary = api.runEcosystemScan()
                appendMessage(ChatMessage(text = summary, isUser = false))
                toast(summary)
                if (_ui.value.autoSpeak) speakText(summary, continueLoop = false)
                refreshState()
            } catch (e: Exception) {
                toast("Ecosystem scan error: ${e.message}")
            }
        }
    }

    fun triggerGrowthAudit() {
        toast("Auditing kmjtechno.com SEO & GEO...")
        viewModelScope.launch {
            try {
                val msg = api.runGrowthAudit()
                toast(msg)
                refreshState()
            } catch (e: Exception) {
                toast("Audit error: ${e.message}")
            }
        }
    }

    fun triggerDream() {
        toast("Running Dream Memory Consolidation...")
        viewModelScope.launch {
            try {
                val msg = api.runDreamConsolidation()
                toast(msg)
                refreshState()
            } catch (e: Exception) {
                toast("Dream error: ${e.message}")
            }
        }
    }

    fun addMission(input: String) {
        val clean = input.trim()
        if (clean.isBlank()) return
        viewModelScope.launch {
            try {
                val msg = api.addMission(clean)
                toast(msg)
                refreshState()
            } catch (e: Exception) {
                toast("Mission error: ${e.message}")
            }
        }
    }

    fun proposeTierCAction(action: String, target: String, summary: String) {
        viewModelScope.launch {
            try {
                val msg = api.proposeTierC(action, target, summary)
                toast(msg)
                selectTab(AppTab.APPROVALS)
                refreshState()
            } catch (e: Exception) {
                toast("Proposal error: ${e.message}")
            }
        }
    }

    fun approveItem(item: ApprovalItem) {
        viewModelScope.launch {
            try {
                val msg = api.approve(item)
                toast(msg)
                refreshState()
            } catch (e: Exception) {
                toast("Approve failed: ${e.message}")
            }
        }
    }

    fun rejectItem(id: String) {
        viewModelScope.launch {
            try {
                val msg = api.reject(id)
                toast(msg)
                refreshState()
            } catch (e: Exception) {
                toast("Reject failed: ${e.message}")
            }
        }
    }

    fun toggleRoutine(id: String, enabled: Boolean) {
        viewModelScope.launch {
            try {
                api.toggleRoutine(id, enabled)
                toast(if (enabled) "Routine enabled" else "Routine paused")
                refreshState()
            } catch (e: Exception) {
                toast("Routine error: ${e.message}")
            }
        }
    }

    fun toggleMute() {
        val isMuted = _ui.value.state.mutedUntil > System.currentTimeMillis()
        viewModelScope.launch {
            try {
                val msg = api.setMute(if (isMuted) 0 else 60)
                toast(msg)
                refreshState()
            } catch (e: Exception) {
                toast("Mute error: ${e.message}")
            }
        }
    }

    fun searchMemory(query: String) {
        val q = query.trim()
        if (q.isBlank()) {
            _ui.update { it.copy(memorySearchResults = null) }
            return
        }
        viewModelScope.launch {
            try {
                val hits = api.searchMemory(q)
                _ui.update { it.copy(memorySearchResults = hits) }
            } catch (e: Exception) {
                toast("Memory search error: ${e.message}")
            }
        }
    }

    fun saveMemory(title: String, body: String) {
        if (title.isBlank() || body.isBlank()) return
        viewModelScope.launch {
            try {
                api.saveMemory(title.trim(), body.trim())
                toast("Memory saved")
                refreshState()
            } catch (e: Exception) {
                toast("Save failed: ${e.message}")
            }
        }
    }

    fun deleteMemory(id: Long) {
        viewModelScope.launch {
            try {
                api.deleteMemory(id)
                toast("Memory deleted")
                refreshState()
            } catch (e: Exception) {
                toast("Delete failed: ${e.message}")
            }
        }
    }

    fun addIntent(trigger: String, action: String) {
        if (trigger.isBlank() || action.isBlank()) return
        viewModelScope.launch {
            try {
                api.addIntent(trigger.trim(), action.trim())
                toast("Standing intent armed")
                refreshState()
            } catch (e: Exception) {
                toast("Intent failed: ${e.message}")
            }
        }
    }

    fun cancelIntent(id: String) {
        viewModelScope.launch {
            try {
                api.cancelIntent(id)
                toast("Standing intent removed")
                refreshState()
            } catch (e: Exception) {
                toast("Remove failed: ${e.message}")
            }
        }
    }

    // ---- Native Android Live Voice ----

    fun openLiveVoice() {
        _ui.update {
            it.copy(
                liveVoiceOpen = true,
                voiceMode = VoiceMode.LISTENING,
                voiceCaption = "Sun rahi hoon — boliye..."
            )
        }
        startVoiceListening()
    }

    fun closeLiveVoice() {
        voice.stopListening()
        voice.stopSpeaking()
        _ui.update {
            it.copy(
                liveVoiceOpen = false,
                speaking = false,
                voiceMode = VoiceMode.IDLE,
                voiceRms = 0f
            )
        }
    }

    fun stopVoiceNow() {
        voice.stopListening()
        voice.stopSpeaking()
        _ui.update {
            it.copy(
                speaking = false,
                voiceMode = VoiceMode.IDLE,
                voiceRms = 0f,
                voiceCaption = "Stopped — Orb tap karke boliye"
            )
        }
    }

    fun startVoiceListening() {
        _ui.update {
            it.copy(
                speaking = false,
                voiceMode = VoiceMode.LISTENING,
                voiceCaption = "Sun rahi hoon — boliye...",
                voiceRms = 0.1f
            )
        }
        voice.startListening(
            langTag = _ui.value.voiceLang,
            onPartial = { partial ->
                _ui.update { it.copy(voiceCaption = partial) }
            },
            onRms = { rms ->
                _ui.update { it.copy(voiceRms = rms) }
            },
            onFinal = { finalText ->
                _ui.update { it.copy(voiceCaption = finalText, voiceRms = 0f) }
                sendChat(finalText, fromVoice = true, forceSpeak = true)
            },
            onError = { err ->
                _ui.update {
                    it.copy(
                        voiceMode = VoiceMode.IDLE,
                        voiceRms = 0f,
                        voiceCaption = err
                    )
                }
            }
        )
    }

    fun speakMessage(text: String) {
        speakText(text, continueLoop = false)
    }

    private fun speakText(text: String, continueLoop: Boolean) {
        if (text.isBlank()) return
        viewModelScope.launch {
            _ui.update {
                it.copy(
                    speaking = true,
                    voiceMode = if (it.liveVoiceOpen) VoiceMode.SPEAKING else it.voiceMode,
                    voiceCaption = if (it.liveVoiceOpen) text else it.voiceCaption
                )
            }
            val mp3 = api.fetchNeuralTtsBytes(text, _ui.value.voicePersona, _ui.value.voiceLang)
            voice.speak(
                text = text,
                neuralMp3 = mp3,
                langTag = _ui.value.voiceLang,
                onComplete = {
                    if (continueLoop && _ui.value.liveVoiceOpen) {
                        viewModelScope.launch {
                            delay(350)
                            if (_ui.value.liveVoiceOpen) startVoiceListening()
                        }
                    } else {
                        _ui.update { it.copy(speaking = false, voiceMode = VoiceMode.IDLE) }
                    }
                }
            )
        }
    }

    override fun onCleared() {
        super.onCleared()
        voice.release()
    }
}
