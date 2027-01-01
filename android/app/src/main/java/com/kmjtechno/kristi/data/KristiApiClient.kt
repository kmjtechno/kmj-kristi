package com.kmjtechno.kristi.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class KristiApiClient(
    private val baseUrlProvider: () -> String,
    private val authProvider: () -> String
) {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()

    private val fastTtsClient = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(6, TimeUnit.SECONDS)
        .writeTimeout(4, TimeUnit.SECONDS)
        .build()

    private fun buildRequest(path: String, body: JSONObject? = null): Request {
        val url = "${baseUrlProvider().trimEnd('/')}$path"
        val builder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
        val code = authProvider()
        if (code.isNotBlank()) {
            builder.header("Authorization", "Bearer $code")
        }
        if (body != null) {
            builder.post(body.toString().toRequestBody(jsonMediaType))
        } else {
            builder.get()
        }
        return builder.build()
    }

    private suspend fun executeJson(path: String, body: JSONObject? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val req = buildRequest(path, body)
            client.newCall(req).execute().use { res ->
                val raw = res.body?.string().orEmpty()
                if (res.code == 401) throw UnauthorizedException("Super Admin token invalid or expired")
                if (!res.isSuccessful) {
                    val err = try { JSONObject(raw).optString("error", "HTTP ${res.code}") } catch (_: Exception) { "HTTP ${res.code}" }
                    throw IOException(err)
                }
                if (raw.isBlank()) JSONObject() else JSONObject(raw)
            }
        }

    suspend fun getState(): KristiState {
        val j = executeJson("/api/state")
        val hostObj = j.optJSONObject("host")
        val ecoObj = j.optJSONObject("ecosystem")
        val supObj = j.optJSONObject("supreme")
        val growthObj = j.optJSONObject("growth")?.optJSONObject("latest")

        val jobs = parseList(j.optJSONArray("jobs")) { o ->
            MissionJobItem(
                id = o.optString("id"),
                state = o.optString("state", "pending"),
                attempt = o.optInt("attempt", 0),
                result = o.optString("result", "")
            )
        }

        val ecoArr = ecoObj?.optJSONArray("projects")
            ?: ecoObj?.optJSONArray("items")
            ?: ecoObj?.optJSONArray("products")
        val ecoProjects = parseList(ecoArr) { o ->
            val ok = o.optBoolean("ok", o.optString("status").equals("healthy", ignoreCase = true) || o.optString("status").equals("up", ignoreCase = true))
            val latency = o.optInt("latencyMs", 0)
            EcosystemProjectItem(
                name = o.optString("name", o.optString("id", "KMJ App")),
                status = o.optString("status", if (ok) "HEALTHY" else "CHECK"),
                ok = ok,
                detail = if (latency > 0) "${latency}ms" else o.optString("url", o.optString("summary", ""))
            )
        }

        val approvals = parseList(j.optJSONArray("approvals")) { o ->
            ApprovalItem(
                id = o.optString("id"),
                tier = o.optString("tier", "C"),
                action = o.optString("action"),
                target = o.optString("target"),
                diffSummary = o.optString("diff_summary"),
                sig = o.optString("sig"),
                expiresMs = o.optLong("expires_ms")
            )
        }

        val receipts = parseList(j.optJSONArray("receipts")) { o ->
            ReceiptItem(
                id = o.optLong("id"),
                action = o.optString("action"),
                target = o.optString("target"),
                status = o.optString("status"),
                tsMs = o.optLong("ts_ms")
            )
        }

        val memories = parseList(j.optJSONArray("memories")) { o ->
            MemoryItem(
                id = o.optLong("id"),
                kind = o.optString("kind", "semantic"),
                title = o.optString("title"),
                body = o.optString("body")
            )
        }

        val intents = parseList(j.optJSONArray("intents")) { o ->
            IntentItem(
                id = o.optString("id"),
                trigger = o.optString("trigger_pattern", o.optString("trigger")),
                action = o.optString("action")
            )
        }

        val routines = parseList(j.optJSONArray("routines")) { o ->
            RoutineItem(
                id = o.optString("id"),
                name = o.optString("name", o.optString("id")),
                schedule = o.optString("cron", o.optString("schedule", "")),
                enabled = o.optBoolean("enabled", true)
            )
        }

        val poolArr = j.optJSONObject("llmPool13")?.optJSONArray("providers")
            ?: j.optJSONObject("llmPool")?.optJSONArray("providers")
        val llmPool = parseList(poolArr) { o ->
            LlmProviderItem(
                name = o.optString("name", o.optString("id")),
                model = o.optString("model", ""),
                ready = o.optBoolean("configured", o.optBoolean("ready", false)),
                tier = o.optInt("tier", 0)
            )
        }

        return KristiState(
            version = j.optString("version", "v6.2.0"),
            aiReady = j.optBoolean("aiReady", false),
            mutedUntil = j.optLong("mutedUntil", 0L),
            host = HostVitals(
                cpuLoad1m = hostObj?.optDouble("load1m", 0.0) ?: 0.0,
                memUsedPct = hostObj?.optInt("memUsedPct", 0) ?: 0,
                uptimeHours = (hostObj?.optDouble("uptimeSec", 0.0) ?: 0.0) / 3600.0
            ),
            ecosystem = EcosystemSummary(
                healthyCount = ecoObj?.optInt("healthyCount", 0) ?: 0,
                totalCount = ecoObj?.optInt("totalCount", 8) ?: 8,
                projects = ecoProjects
            ),
            supreme = SupremeStatus(
                healthScore = supObj?.optInt("lastHealthScore", supObj.optInt("healthScore", 100)) ?: 100,
                autoHealedCount = supObj?.optInt("totalAutoHealed", 0) ?: 0,
                escalationsCount = supObj?.optInt("openEscalations", 0) ?: 0
            ),
            growth = GrowthSummary(
                seoScore = growthObj?.optInt("seoScore", 0) ?: 0,
                geoScore = growthObj?.optInt("geoScore", 0) ?: 0,
                targetUrl = growthObj?.optString("url", "kmjtechno.com") ?: "kmjtechno.com",
                mailCount = j.optJSONArray("mailOutbox")?.length() ?: 0,
                kristiEmail = j.optString("kristiEmail", "kristi@kmjtechno.com")
            ),
            jobs = jobs,
            approvals = approvals,
            receipts = receipts,
            memories = memories,
            intents = intents,
            routines = routines,
            llmPool = llmPool
        )
    }

    suspend fun chat(
        text: String,
        history: List<ChatMessage>,
        multiStep: Boolean,
        fromVoice: Boolean
    ): ChatReply {
        val histArr = JSONArray()
        history.takeLast(4).forEach { m ->
            histArr.put(
                JSONObject().apply {
                    put("role", if (m.isUser) "owner" else "assistant")
                    put("text", m.text)
                }
            )
        }
        val payload = JSONObject().apply {
            put("text", text)
            put("history", histArr)
            put("multiStep", multiStep)
            put("fromVoice", fromVoice)
        }
        val j = executeJson("/api/chat", payload)
        val reply = j.optString("reply", "Done.")
        val spoken = j.optString("spokenReply", reply).ifBlank { reply }
        return ChatReply(
            mode = j.optString("mode", "planner"),
            route = j.optString("route", ""),
            reply = reply,
            spokenReply = spoken
        )
    }

    suspend fun briefing(): BriefingReply {
        val j = executeJson("/api/briefing")
        val summary = j.optString("summary", "Sab systems online hain.")
        val spoken = j.optString("spokenReply", summary).ifBlank { summary }
        return BriefingReply(summary = summary, spokenReply = spoken)
    }

    suspend fun runSupremeCycle(): String {
        val j = executeJson("/api/supreme/cycle", JSONObject())
        val c = j.optJSONObject("cycle")
        val score = c?.optInt("healthScore", 0) ?: 0
        val healed = c?.optJSONArray("autoHealed")?.length() ?: 0
        val esc = c?.optJSONArray("escalations")?.length() ?: 0
        return "Supreme Cycle complete: Health $score/100 · $healed auto-healed · $esc escalations"
    }

    suspend fun runEcosystemScan(): String {
        val j = executeJson("/api/ecosystem/scan", JSONObject())
        val eco = j.optJSONObject("ecosystem")
        val h = eco?.optInt("healthyCount", 0) ?: 0
        val t = eco?.optInt("totalCount", 8) ?: 8
        return "KMJ Ecosystem Scan: $h/$t projects healthy"
    }

    suspend fun runGrowthAudit(url: String = "https://kmjtechno.com"): String {
        val j = executeJson("/api/growth/audit", JSONObject().apply { put("url", url) })
        val a = j.optJSONObject("audit") ?: j
        return "SEO/GEO Audit: SEO ${a.optInt("seoScore", 0)}/100 · GEO ${a.optInt("geoScore", 0)}/100"
    }

    suspend fun runDreamConsolidation(): String {
        executeJson("/api/dream", JSONObject())
        return "Dream Memory Consolidation complete"
    }

    suspend fun addMission(input: String): String {
        executeJson("/api/mission/add", JSONObject().apply { put("input", input) })
        return "Mission queued: $input"
    }

    suspend fun proposeTierC(action: String, target: String, summary: String): String {
        executeJson(
            "/api/propose",
            JSONObject().apply {
                put("tier", "C")
                put("action", action)
                put("target", target)
                put("diffSummary", summary)
            }
        )
        return "Approval ready in Approvals tab"
    }

    suspend fun approve(item: ApprovalItem): String {
        val j = executeJson(
            "/api/approve",
            JSONObject().apply {
                put("id", item.id)
                put("sig", item.sig)
            }
        )
        return j.optString("message", "Approved ${item.action}")
    }

    suspend fun reject(id: String): String {
        val j = executeJson("/api/reject", JSONObject().apply { put("id", id) })
        return j.optString("message", "Rejected $id")
    }

    suspend fun searchMemory(query: String): List<MemoryItem> {
        val j = executeJson("/api/memory", JSONObject().apply { put("query", query) })
        return parseList(j.optJSONArray("hits")) { o ->
            MemoryItem(
                id = o.optLong("id"),
                kind = o.optString("kind", "semantic"),
                title = o.optString("title"),
                body = o.optString("body")
            )
        }
    }

    suspend fun saveMemory(title: String, body: String): Boolean {
        val j = executeJson(
            "/api/memory",
            JSONObject().apply {
                put("title", title)
                put("body", body)
                put("kind", "semantic")
            }
        )
        return j.optBoolean("ok", false)
    }

    suspend fun deleteMemory(id: Long): Boolean {
        val j = executeJson("/api/memory/delete", JSONObject().apply { put("id", id) })
        return j.optBoolean("ok", false)
    }

    suspend fun addIntent(trigger: String, action: String): Boolean {
        val j = executeJson(
            "/api/intent/add",
            JSONObject().apply {
                put("trigger", trigger)
                put("action", action)
            }
        )
        return j.optBoolean("ok", false)
    }

    suspend fun cancelIntent(id: String): Boolean {
        val j = executeJson("/api/intent/cancel", JSONObject().apply { put("id", id) })
        return j.optBoolean("ok", false)
    }

    suspend fun toggleRoutine(id: String, enabled: Boolean): Boolean {
        val j = executeJson(
            "/api/routines/toggle",
            JSONObject().apply {
                put("id", id)
                put("enabled", enabled)
            }
        )
        return j.optBoolean("ok", true)
    }

    suspend fun setMute(minutes: Int): String {
        val j = executeJson("/api/mute", JSONObject().apply { put("minutes", minutes) })
        return j.optString("message", if (minutes > 0) "Muted $minutes min" else "Unmuted")
    }

    suspend fun fetchNeuralTtsBytes(text: String, persona: String, lang: String): ByteArray? =
        withContext(Dispatchers.IO) {
            try {
                val payload = JSONObject().apply {
                    put("text", text.take(450))
                    put("persona", persona)
                    put("lang", lang)
                    put("rate", "+4%")
                }
                val req = buildRequest("/api/voice/tts", payload)
                fastTtsClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@withContext null
                    val ct = res.header("Content-Type").orEmpty()
                    if (!ct.contains("audio/")) return@withContext null
                    res.body?.bytes()?.takeIf { it.size > 256 }
                }
            } catch (_: Exception) {
                null
            }
        }

    private fun <T> parseList(arr: JSONArray?, mapper: (JSONObject) -> T): List<T> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                add(mapper(obj))
            }
        }
    }
}

class UnauthorizedException(message: String) : IOException(message)
