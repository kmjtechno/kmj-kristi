package com.kmjtechno.kristi.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit

class KristiApiClient {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private fun cleanBase(baseUrl: String): String =
        baseUrl.trim().removeSuffix("/").ifBlank { "https://kristi.kmjtechno.com" }

    private fun reqBuilder(baseUrl: String, path: String, token: String): Request.Builder {
        val b = Request.Builder().url("${cleanBase(baseUrl)}$path")
        if (token.isNotBlank()) {
            b.addHeader("X-Kristi-Token", token)
            b.addHeader("Authorization", "Bearer $token")
        }
        return b
    }

    suspend fun verifyConnection(baseUrl: String, token: String): Result<HostVitals> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/status", token).get().build()
                client.newCall(req).execute().use { res ->
                    if (res.code == 401 || res.code == 403) {
                        error("Invalid Super Admin Token (HTTP ${res.code})")
                    }
                    if (!res.isSuccessful) error("Server HTTP ${res.code}")
                    val raw = res.body?.string().orEmpty()
                    parseVitals(JSONObject(raw))
                }
            }
        }

    suspend fun sendChat(
        baseUrl: String,
        token: String,
        text: String,
        fromVoice: Boolean,
        history: List<ChatMessage>
    ): Result<Pair<String, String>> = withContext(Dispatchers.IO) {
        runCatching {
            val histArr = JSONArray()
            history.takeLast(4).forEach { m ->
                histArr.put(JSONObject().put("role", m.role).put("content", m.text.take(400)))
            }
            val payload = JSONObject()
                .put("text", text)
                .put("fromVoice", fromVoice)
                .put("history", histArr)
            val req = reqBuilder(baseUrl, "/api/chat", token)
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) error("Chat HTTP ${res.code}")
                val obj = JSONObject(res.body?.string().orEmpty())
                val reply = obj.optString("reply")
                    .ifBlank { obj.optString("text") }
                    .ifBlank { "No response from Kristi." }
                val spoken = obj.optString("spokenReply").ifBlank { reply }
                reply to spoken
            }
        }
    }

    suspend fun fetchNeuralTts(
        baseUrl: String,
        token: String,
        text: String,
        persona: String
    ): TtsFetchResult = withContext(Dispatchers.IO) {
        runCatching {
            val lang = if (persona.startsWith("neerja")) "en-IN" else "hi-IN"
            val payload = JSONObject()
                .put("text", text.take(850))
                .put("persona", persona)
                .put("lang", lang)
                .put("rate", 1.04)
            val req = reqBuilder(baseUrl, "/api/voice/tts", token)
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
            client.newCall(req).execute().use { res ->
                val provider = res.header("X-Kristi-Voice-Provider").orEmpty()
                if (!res.isSuccessful) {
                    val errBody = res.body?.string().orEmpty().take(120)
                    return@runCatching TtsFetchResult(
                        ok = false,
                        httpCode = res.code,
                        provider = provider,
                        error = "HTTP ${res.code} $errBody".trim()
                    )
                }
                val bytes = res.body?.bytes()
                if (bytes != null && bytes.size > 128) {
                    TtsFetchResult(
                        ok = true,
                        bytes = bytes,
                        provider = provider.ifBlank { "server-mp3" },
                        httpCode = res.code
                    )
                } else {
                    TtsFetchResult(
                        ok = false,
                        httpCode = res.code,
                        provider = provider,
                        error = "Empty MP3 (${bytes?.size ?: 0}B)"
                    )
                }
            }
        }.getOrElse { e ->
            TtsFetchResult(ok = false, error = e.message ?: "Network TTS error")
        }
    }

    suspend fun fetchAndroidLatest(baseUrl: String, token: String): Result<AndroidUpdateInfo> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/android/latest", token).get().build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Update check HTTP ${res.code}")
                    val obj = JSONObject(res.body?.string().orEmpty())
                    AndroidUpdateInfo(
                        versionCode = obj.optInt("versionCode", 700),
                        versionName = obj.optString("versionName", "7.0.0"),
                        releaseNotes = obj.optString("releaseNotes", ""),
                        apkReady = obj.optBoolean("apkReady", false),
                        sizeBytes = obj.optLong("sizeBytes", 0L),
                        sha256 = obj.optString("sha256", "")
                    )
                }
            }
        }

    suspend fun downloadLatestApk(
        baseUrl: String,
        token: String,
        destFile: File,
        onProgress: (Int) -> Unit
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            destFile.parentFile?.mkdirs()
            val req = reqBuilder(baseUrl, "/api/android/apk", token).get().build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) error("APK download HTTP ${res.code}")
                val body = res.body ?: error("Empty APK response")
                val total = body.contentLength()
                var downloaded = 0L
                val buf = ByteArray(16384)
                FileOutputStream(destFile).use { fos ->
                    body.byteStream().use { ins ->
                        while (true) {
                            val n = ins.read(buf)
                            if (n <= 0) break
                            fos.write(buf, 0, n)
                            downloaded += n
                            if (total > 0) {
                                onProgress(((downloaded * 100) / total).toInt().coerceIn(0, 100))
                            }
                        }
                    }
                }
                if (destFile.length() < 100_000L) {
                    destFile.delete()
                    error("Downloaded APK too small (${destFile.length()} bytes)")
                }
                onProgress(100)
                destFile
            }
        }
    }

    suspend fun fetchApprovals(baseUrl: String, token: String): Result<List<ApprovalItem>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/approvals", token).get().build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Approvals HTTP ${res.code}")
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val arr = obj.optJSONArray("pending") ?: obj.optJSONArray("approvals") ?: JSONArray()
                    List(arr.length()) { i ->
                        val a = arr.optJSONObject(i) ?: JSONObject()
                        ApprovalItem(
                            id = a.optString("id"),
                            action = a.optString("action", "ACTION"),
                            target = a.optString("target", "kmj-elite"),
                            tier = a.optString("tier", "C"),
                            summary = a.optString("summary", a.optString("reason", ""))
                        )
                    }
                }
            }
        }

    suspend fun decideApproval(
        baseUrl: String,
        token: String,
        approvalId: String,
        approve: Boolean
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val path = if (approve) "/api/approvals/$approvalId/approve" else "/api/approvals/$approvalId/reject"
            val req = reqBuilder(baseUrl, path, token)
                .post("{}".toRequestBody(jsonMedia))
                .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) error("Decision HTTP ${res.code}")
                if (approve) "Approved & Executed" else "Rejected"
            }
        }
    }

    suspend fun fetchEcosystem(baseUrl: String, token: String): Result<List<EcosystemItem>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/ecosystem/status", token).get().build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Ecosystem HTTP ${res.code}")
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val arr = obj.optJSONArray("products") ?: obj.optJSONArray("items") ?: JSONArray()
                    List(arr.length()) { i ->
                        val p = arr.optJSONObject(i) ?: JSONObject()
                        EcosystemItem(
                            id = p.optString("id", "$i"),
                            name = p.optString("name", p.optString("id", "KMJ Service")),
                            status = p.optString("status", if (p.optBoolean("ok", true)) "ONLINE" else "WARN"),
                            host = p.optString("host", "KMJ-elite"),
                            detail = p.optString("summary", p.optString("role", p.optString("url", "")))
                        )
                    }
                }
            }
        }

    suspend fun fetchBrainExport(baseUrl: String, token: String): Result<Triple<List<MemoryItem>, List<StandingIntentItem>, List<ReceiptItem>>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/brain/export", token).get().build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Brain HTTP ${res.code}")
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val memArr = obj.optJSONArray("memories") ?: JSONArray()
                    val memories = List(memArr.length()) { i ->
                        val m = memArr.optJSONObject(i) ?: JSONObject()
                        MemoryItem(
                            id = m.optString("id", "$i"),
                            kind = m.optString("kind", "fact"),
                            title = m.optString("title", "Memory"),
                            body = m.optString("body", m.optString("content", ""))
                        )
                    }
                    val intArr = obj.optJSONArray("intents") ?: JSONArray()
                    val intents = List(intArr.length()) { i ->
                        val it = intArr.optJSONObject(i) ?: JSONObject()
                        StandingIntentItem(
                            id = it.optString("id", "$i"),
                            name = it.optString("name", "Intent"),
                            triggerText = it.optString("trigger_pattern", it.optString("trigger", "")),
                            actionText = it.optString("action", ""),
                            enabled = it.optInt("enabled", 1) == 1
                        )
                    }
                    val recArr = obj.optJSONArray("receipts") ?: JSONArray()
                    val receipts = List(recArr.length()) { i ->
                        val r = recArr.optJSONObject(i) ?: JSONObject()
                        ReceiptItem(
                            id = r.optString("id", "$i"),
                            action = r.optString("action", "ACTION"),
                            target = r.optString("target", ""),
                            tier = r.optString("tier", "C"),
                            status = r.optString("status", "DONE")
                        )
                    }
                    Triple(memories, intents, receipts)
                }
            }
        }

    suspend fun addMemory(baseUrl: String, token: String, title: String, body: String): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                val payload = JSONObject()
                    .put("kind", "founder_rule")
                    .put("title", title.trim())
                    .put("body", body.trim())
                    .put("importance", 8)
                val req = reqBuilder(baseUrl, "/api/memory", token)
                    .post(payload.toString().toRequestBody(jsonMedia))
                    .build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Memory save HTTP ${res.code}")
                }
            }
        }

    suspend fun toggleMute(baseUrl: String, token: String, minutes: Int): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                val payload = JSONObject().put("minutes", minutes)
                val req = reqBuilder(baseUrl, "/api/mute", token)
                    .post(payload.toString().toRequestBody(jsonMedia))
                    .build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Mute HTTP ${res.code}")
                    if (minutes > 0) "Alerts muted for $minutes min" else "Alerts unmuted"
                }
            }
        }

    suspend fun fetchAutonomousStatus(baseUrl: String, authSecret: String): Result<AutonomousStatus> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/autonomous/status", authSecret).get().build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Autonomous status HTTP ${res.code}")
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val br = obj.optJSONObject("breaker") ?: JSONObject()
                    val li = obj.optJSONObject("ledgerIntegrity") ?: JSONObject()
                    val arr = obj.optJSONArray("recentAudit") ?: JSONArray()
                    val events = List(arr.length()) { i ->
                        val e = arr.optJSONObject(i) ?: JSONObject()
                        AutonomousAuditEvent(
                            seq = e.optInt("seq", i + 1),
                            eventType = e.optString("event_type", e.optString("eventType", "tick")),
                            project = e.optString("project", "fleet"),
                            status = e.optString("status", e.optString("outcome", "OK")),
                            summary = e.optString("summary", e.optString("detail", "")),
                            createdAt = e.optString("created_at", e.optString("at", ""))
                        )
                    }
                    AutonomousStatus(
                        enabled = obj.optBoolean("enabled", false),
                        breakerState = br.optString("state", "UNKNOWN"),
                        breakerReason = br.optString("openReason", ""),
                        noProgressCount = br.optInt("noProgressCount", 0),
                        sameErrorCount = br.optInt("sameErrorCount", 0),
                        ledgerValid = li.optBoolean("valid", true),
                        ledgerTotal = li.optInt("total", events.size),
                        recentAudit = events
                    )
                }
            }
        }

    suspend fun triggerAutonomousTick(
        baseUrl: String,
        authSecret: String,
        targetProject: String? = null
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject()
            if (!targetProject.isNullOrBlank()) payload.put("project", targetProject.trim())
            val req = reqBuilder(baseUrl, "/api/autonomous/tick", authSecret)
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) error("Tick HTTP ${res.code}")
                val obj = JSONObject(res.body?.string().orEmpty())
                val tick = obj.optJSONObject("tick") ?: JSONObject()
                val status = tick.optString("status", "DONE")
                val proj = tick.optString("project", "")
                if (proj.isNotBlank()) "$status ($proj)" else status
            }
        }
    }

    suspend fun launchDevMission(
        baseUrl: String,
        authSecret: String,
        repo: String,
        goal: String
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject()
                .put("repo", repo.trim())
                .put("goal", goal.trim())
            val req = reqBuilder(baseUrl, "/api/dev/plan", authSecret)
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) error("Dev plan HTTP ${res.code}")
                val obj = JSONObject(res.body?.string().orEmpty())
                val jobId = obj.optString("jobId", "queued")
                "Mission queued ($repo · $jobId)"
            }
        }
    }

    suspend fun sendChatStream(
        baseUrl: String,
        authSecret: String,
        text: String,
        fromVoice: Boolean,
        history: List<ChatMessage>,
        onStep: (String) -> Unit
    ): Result<Pair<String, String>> = withContext(Dispatchers.IO) {
        val streamAttempt = runCatching {
            val histArr = JSONArray()
            history.takeLast(4).forEach { m ->
                histArr.put(JSONObject().put("role", m.role).put("content", m.text.take(400)))
            }
            val payload = JSONObject()
                .put("text", text)
                .put("fromVoice", fromVoice)
                .put("history", histArr)
            val req = reqBuilder(baseUrl, "/api/chat/stream", authSecret)
                .addHeader("Accept", "text/event-stream")
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) error("Stream HTTP ${res.code}")
                val reader = res.body?.charStream()?.buffered() ?: error("Empty SSE stream")
                var currentEvent = ""
                var finalPair: Pair<String, String>? = null
                reader.useLines { lines ->
                    lines.forEach { rawLine ->
                        val line = rawLine.trim()
                        when {
                            line.startsWith("event:") -> {
                                currentEvent = line.removePrefix("event:").trim()
                            }
                            line.startsWith("data:") -> {
                                val dataStr = line.removePrefix("data:").trim()
                                val obj = runCatching { JSONObject(dataStr) }.getOrNull() ?: return@forEach
                                when (currentEvent) {
                                    "status", "step" -> {
                                        val label = obj.optString("label").ifBlank { obj.optString("phase") }
                                        if (label.isNotBlank()) onStep(label)
                                    }
                                    "done" -> {
                                        val reply = obj.optString("reply")
                                            .ifBlank { obj.optString("text") }
                                            .ifBlank { "No response from Kristi." }
                                        val spoken = obj.optString("spokenReply").ifBlank { reply }
                                        finalPair = reply to spoken
                                    }
                                    "error" -> {
                                        error(obj.optString("error", "Stream error"))
                                    }
                                }
                            }
                        }
                    }
                }
                finalPair ?: error("Stream ended without done payload")
            }
        }
        if (streamAttempt.isSuccess) streamAttempt else sendChat(baseUrl, authSecret, text, fromVoice, history)
    }

    suspend fun fetchRoutines(baseUrl: String, authSecret: String): Result<List<RoutineItem>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/routines", authSecret).get().build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Routines HTTP ${res.code}")
                    val arr = JSONObject(res.body?.string().orEmpty()).optJSONArray("routines") ?: JSONArray()
                    val out = mutableListOf<RoutineItem>()
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val enabledInt = o.optInt("enabled", if (o.optBoolean("enabled", false)) 1 else 0)
                        out.add(
                            RoutineItem(
                                id = o.optString("id"),
                                name = o.optString("name", o.optString("action", "Routine")),
                                action = o.optString("action", ""),
                                intervalMin = o.optInt("interval_min", o.optInt("intervalMin", 60)),
                                enabled = enabledInt == 1,
                                runCount = o.optInt("run_count", o.optInt("runCount", 0))
                            )
                        )
                    }
                    out
                }
            }
        }

    suspend fun toggleRoutine(
        baseUrl: String,
        authSecret: String,
        id: String,
        enabled: Boolean
    ): Result<Boolean> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject().put("id", id).put("enabled", enabled)
            val req = reqBuilder(baseUrl, "/api/routines/toggle", authSecret)
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) error("Toggle routine HTTP ${res.code}")
                JSONObject(res.body?.string().orEmpty()).optBoolean("ok", true)
            }
        }
    }

    suspend fun runDreamConsolidation(baseUrl: String, authSecret: String): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/dream", authSecret)
                    .post("{}".toRequestBody(jsonMedia))
                    .build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Dream HTTP ${res.code}")
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val merged = obj.optInt("consolidated", obj.optInt("merged", 0))
                    val facts = obj.optInt("factsExtracted", obj.optInt("facts", 0))
                    "Dream complete (consolidated: $merged, facts: $facts)"
                }
            }
        }

    suspend fun pushLiveBriefing(baseUrl: String, authSecret: String): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                val req = reqBuilder(baseUrl, "/api/briefing/push", authSecret)
                    .post("{}".toRequestBody(jsonMedia))
                    .build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) error("Briefing push HTTP ${res.code}")
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val headline = obj.optString("headline", "Briefing dispatched")
                    val sent = obj.optInt("sent", 0)
                    "$headline (push sent: $sent)"
                }
            }
        }

    private fun parseVitals(obj: JSONObject): HostVitals {
        val host = obj.optJSONObject("host") ?: obj.optJSONObject("vitals") ?: JSONObject()
        val site = obj.optJSONObject("site") ?: JSONObject()
        val mf = obj.optJSONObject("modelFabric") ?: JSONObject()
        val alerts = obj.optJSONArray("alerts")
        return HostVitals(
            cpuLoad = host.optString("load1m", host.optString("cpuLoad", "--")),
            ramPct = host.optString("ramPct", host.optString("memPct", "--")),
            diskPct = host.optString("diskPct", "--"),
            uptime = host.optString("uptime", "--"),
            siteUp = if (site.has("up")) site.optBoolean("up") else null,
            alertsCount = alerts?.length() ?: obj.optInt("alertsCount", 0),
            mutedUntil = obj.optString("mutedUntil", ""),
            version = obj.optString("version", "v7.0.0"),
            modelFabricProvider = mf.optString("provider", mf.optString("status", "ModelFabric Ready")),
            pendingApprovals = obj.optInt("pendingApprovals", 0)
        )
    }
}
