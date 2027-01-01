package com.kmjtechno.kristi.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val KristiBg = Color(0xFF07090F)
val KristiSurface = Color(0xFF0E131F)
val KristiSurfaceAlt = Color(0xFF151C2C)
val KristiBorder = Color(0xFF232D42)
val KristiRed = Color(0xFFE11D48)
val KristiTeal = Color(0xFF14B8A6)
val KristiAmber = Color(0xFFF59E0B)
val KristiInk = Color(0xFFF3F6FC)
val KristiMute = Color(0xFF94A3B8)

private val KristiColorScheme = darkColorScheme(
    primary = KristiRed,
    onPrimary = Color.White,
    secondary = KristiTeal,
    onSecondary = Color(0xFF042F2E),
    tertiary = KristiAmber,
    background = KristiBg,
    onBackground = KristiInk,
    surface = KristiSurface,
    onSurface = KristiInk,
    surfaceVariant = KristiSurfaceAlt,
    onSurfaceVariant = KristiMute,
    outline = KristiBorder
)

@Composable
fun KristiTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = KristiColorScheme,
        content = content
    )
}
