package com.kmjtechno.kristi.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import org.json.JSONArray
import org.json.JSONObject

class SessionPrefs(context: Context) {
    private val prefs: SharedPreferences = createPrefs(context)

    private fun createPrefs(context: Context): SharedPreferences {
        return try {
            val key = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                context,
                "kristi_secure_prefs",
                key,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (_: Exception) {
            context.getSharedPreferences("kristi_prefs_fallback", Context.MODE_PRIVATE)
        }
    }

    var serverUrl: String
        get() = prefs.getString("server_url", DEFAULT_URL)?.trimEnd('/') ?: DEFAULT_URL
        set(value) = prefs.edit().putString("server_url", value.trim().trimEnd('/')).apply()

    var accessCode: String
        get() = prefs.getString("access_code", "") ?: ""
        set(value) = prefs.edit().putString("access_code", value.trim()).apply()

    var deepAgent: Boolean
        get() = prefs.getBoolean("deep_agent", false)
        set(value) = prefs.edit().putBoolean("deep_agent", value).apply()

    var autoSpeak: Boolean
        get() = prefs.getBoolean("auto_speak", true)
        set(value) = prefs.edit().putBoolean("auto_speak", value).apply()

    var voiceLang: String
        get() = prefs.getString("voice_lang", "hi-IN") ?: "hi-IN"
        set(value) = prefs.edit().putString("voice_lang", value).apply()

    var voicePersona: String
        get() = prefs.getString("voice_persona", "swara") ?: "swara"
        set(value) = prefs.edit().putString("voice_persona", value).apply()

    fun loadChatHistory(): List<ChatMessage> {
        val raw = prefs.getString("chat_history", "[]") ?: "[]"
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    add(
                        ChatMessage(
                            id = o.optString("id", i.toString()),
                            text = o.optString("text", ""),
                            isUser = o.optBoolean("isUser", false),
                            spokenReply = o.optString("spokenReply", o.optString("text", "")),
                            timestampMs = o.optLong("ts", System.currentTimeMillis())
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun saveChatHistory(messages: List<ChatMessage>) {
        val arr = JSONArray()
        messages.takeLast(40).forEach { m ->
            arr.put(
                JSONObject().apply {
                    put("id", m.id)
                    put("text", m.text)
                    put("isUser", m.isUser)
                    put("spokenReply", m.spokenReply)
                    put("ts", m.timestampMs)
                }
            )
        }
        prefs.edit().putString("chat_history", arr.toString()).apply()
    }

    fun clearChatHistory() {
        prefs.edit().remove("chat_history").apply()
    }

    fun clearAccess() {
        prefs.edit().remove("access_code").apply()
    }

    companion object {
        const val DEFAULT_URL = "https://kristi.kmjtechno.com"
    }
}
