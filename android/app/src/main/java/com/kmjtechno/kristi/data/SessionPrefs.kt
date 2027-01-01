package com.kmjtechno.kristi.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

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

    fun getServerUrl(): String =
        prefs.getString("server_url", DEFAULT_URL)?.trimEnd('/').orEmpty().ifBlank { DEFAULT_URL }

    fun saveServerUrl(url: String) {
        prefs.edit().putString("server_url", url.trim().trimEnd('/')).apply()
    }

    fun getSessionSecret(): String =
        prefs.getString("access_code", "").orEmpty().trim()

    fun saveSessionSecret(secret: String) {
        prefs.edit().putString("access_code", secret.trim()).apply()
    }

    fun clearSession() {
        prefs.edit().remove("access_code").apply()
    }

    fun getPersona(): String =
        prefs.getString("voice_persona", "swara").orEmpty().ifBlank { "swara" }

    fun savePersona(persona: String) {
        prefs.edit().putString("voice_persona", persona.trim().ifBlank { "swara" }).apply()
    }

    fun isAutoSpeakEnabled(): Boolean =
        prefs.getBoolean("auto_speak", true)

    fun saveAutoSpeak(enabled: Boolean) {
        prefs.edit().putBoolean("auto_speak", enabled).apply()
    }

    companion object {
        const val DEFAULT_URL = "https://kristi.kmjtechno.com"
    }
}
