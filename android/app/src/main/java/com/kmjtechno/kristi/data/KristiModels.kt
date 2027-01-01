package com.kmjtechno.kristi.data

data class ChatMessage(
    val id: String = System.nanoTime().toString(),
    val text: String,
    val isUser: Boolean,
    val spokenReply: String = text,
    val timestampMs: Long = System.currentTimeMillis()
)

data class ApprovalItem(
    val id: String,
    val tier: String,
    val action: String,
    val target: String,
    val diffSummary: String,
    val sig: String,
    val expiresMs: Long
)

data class ReceiptItem(
    val id: Long,
    val action: String,
    val target: String,
    val status: String,
    val tsMs: Long
)

data class MemoryItem(
    val id: Long,
    val kind: String,
    val title: String,
    val body: String
)

data class IntentItem(
    val id: String,
    val trigger: String,
    val action: String
)

data class RoutineItem(
    val id: String,
    val name: String,
    val schedule: String,
    val enabled: Boolean
)

data class LlmProviderItem(
    val name: String,
    val model: String,
    val ready: Boolean,
    val tier: Int
)

data class MissionJobItem(
    val id: String,
    val state: String,
    val attempt: Int,
    val result: String
)

data class EcosystemProjectItem(
    val name: String,
    val status: String,
    val ok: Boolean,
    val detail: String
)

data class GrowthSummary(
    val seoScore: Int = 0,
    val geoScore: Int = 0,
    val targetUrl: String = "kmjtechno.com",
    val mailCount: Int = 0,
    val kristiEmail: String = "kristi@kmjtechno.com"
)

data class HostVitals(
    val cpuLoad1m: Double = 0.0,
    val memUsedPct: Int = 0,
    val uptimeHours: Double = 0.0
)

data class EcosystemSummary(
    val healthyCount: Int = 0,
    val totalCount: Int = 8,
    val projects: List<EcosystemProjectItem> = emptyList()
)

data class SupremeStatus(
    val healthScore: Int = 100,
    val autoHealedCount: Int = 0,
    val escalationsCount: Int = 0
)

data class KristiState(
    val version: String = "v6.2.0",
    val aiReady: Boolean = false,
    val mutedUntil: Long = 0L,
    val host: HostVitals = HostVitals(),
    val ecosystem: EcosystemSummary = EcosystemSummary(),
    val supreme: SupremeStatus = SupremeStatus(),
    val growth: GrowthSummary = GrowthSummary(),
    val jobs: List<MissionJobItem> = emptyList(),
    val approvals: List<ApprovalItem> = emptyList(),
    val receipts: List<ReceiptItem> = emptyList(),
    val memories: List<MemoryItem> = emptyList(),
    val intents: List<IntentItem> = emptyList(),
    val routines: List<RoutineItem> = emptyList(),
    val llmPool: List<LlmProviderItem> = emptyList()
)

data class ChatReply(
    val mode: String,
    val route: String,
    val reply: String,
    val spokenReply: String
)

data class BriefingReply(
    val summary: String,
    val spokenReply: String
)
