package com.kmjtechno.kristi.data

data class ChatMessage(
    val id: String,
    val role: String, // "user" or "assistant"
    val text: String,
    val spokenText: String = text,
    val route: String = "",
    val timestamp: Long = System.currentTimeMillis()
)

data class ApprovalItem(
    val id: String,
    val action: String,
    val target: String,
    val tier: String,
    val summary: String
)

data class EcosystemItem(
    val id: String,
    val name: String,
    val status: String,
    val host: String,
    val detail: String
)

data class AutonomousAuditEvent(
    val seq: Int,
    val eventType: String,
    val project: String,
    val status: String,
    val summary: String,
    val createdAt: String
)

data class AutonomousStatus(
    val enabled: Boolean = false,
    val breakerState: String = "UNKNOWN",
    val breakerReason: String = "",
    val noProgressCount: Int = 0,
    val sameErrorCount: Int = 0,
    val ledgerValid: Boolean = true,
    val ledgerTotal: Int = 0,
    val recentAudit: List<AutonomousAuditEvent> = emptyList()
)

data class RoutineItem(
    val id: String,
    val name: String,
    val action: String,
    val intervalMin: Int,
    val enabled: Boolean,
    val runCount: Int = 0
)

data class MemoryItem(
    val id: String,
    val kind: String,
    val title: String,
    val body: String
)

data class StandingIntentItem(
    val id: String,
    val name: String,
    val triggerText: String,
    val actionText: String,
    val enabled: Boolean
)

data class ReceiptItem(
    val id: String,
    val action: String,
    val target: String,
    val tier: String,
    val status: String
)

data class HostVitals(
    val cpuLoad: String = "--",
    val ramPct: String = "--",
    val diskPct: String = "--",
    val uptime: String = "--",
    val siteUp: Boolean? = null,
    val alertsCount: Int = 0,
    val mutedUntil: String = "",
    val version: String = "v8.2.0",
    val modelFabricProvider: String = "ModelFabric Ready",
    val pendingApprovals: Int = 0
)

data class AndroidUpdateInfo(
    val versionCode: Int = 820,
    val versionName: String = "8.2.0",
    val releaseNotes: String = "",
    val apkReady: Boolean = false,
    val sizeBytes: Long = 0L,
    val sha256: String = ""
)

data class TtsFetchResult(
    val ok: Boolean,
    val bytes: ByteArray? = null,
    val provider: String = "",
    val httpCode: Int = 0,
    val error: String = ""
)

data class VoiceDiagnostics(
    val stateLabel: String = "Voice Idle",
    val lastEngine: String = "Not tested yet",
    val mediaVolumePct: Int = 100,
    val ttsReady: Boolean = false,
    val lastError: String = ""
)

data class KristiUiState(
    val serverUrl: String = "https://kristi.kmjtechno.com",
    val hasSession: Boolean = false,
    val isConnecting: Boolean = false,
    val authError: String? = null,
    val selectedTab: Int = 0, // 0=Voice/Chat, 1=Fleet/Ops, 2=Approvals, 3=Brain, 4=Settings/OTA
    val jarvisLiveMode: Boolean = false,
    val permissions: KristiPermissionsStatus = KristiPermissionsStatus(),
    val persona: String = "swara",
    val autoSpeak: Boolean = true,
    val continuousVoice: Boolean = false,
    val isListening: Boolean = false,
    val isThinking: Boolean = false,
    val liveStepLabel: String = "",
    val isSpeaking: Boolean = false,
    val partialTranscript: String = "",
    val voiceStatus: String = "Tap mic to speak with Kristi",
    val voiceDiag: VoiceDiagnostics = VoiceDiagnostics(),
    val messages: List<ChatMessage> = emptyList(),
    val vitals: HostVitals = HostVitals(),
    val autonomous: AutonomousStatus = AutonomousStatus(),
    val isRunningTick: Boolean = false,
    val lastTickSummary: String = "",
    val isLaunchingMission: Boolean = false,
    val routines: List<RoutineItem> = emptyList(),
    val isRunningDream: Boolean = false,
    val lastDreamSummary: String = "",
    val isPushingBriefing: Boolean = false,
    val approvals: List<ApprovalItem> = emptyList(),
    val receipts: List<ReceiptItem> = emptyList(),
    val ecosystem: List<EcosystemItem> = emptyList(),
    val memories: List<MemoryItem> = emptyList(),
    val intents: List<StandingIntentItem> = emptyList(),
    val updateInfo: AndroidUpdateInfo? = null,
    val updateAvailable: Boolean = false,
    val isCheckingUpdate: Boolean = false,
    val isDownloadingUpdate: Boolean = false,
    val downloadProgress: Int = 0,
    val otaMessage: String? = null,
    val toastMessage: String? = null
)
