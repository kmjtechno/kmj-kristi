package com.kmjtechno.kristi.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// 100% LOCKED KMJ Main Platform Design Tokens (kmj-main-platform/THEME_LOCK.md)
// Pure obsidian-graphite foundation + controlled KMJ Red accents. Zero blue/teal drift.
val KmjBg = Color(0xFF030B10)          // locked-landing.css canvas bg
val KmjHeaderBg = Color(0xFF05090D)    // locked-landing.css top bar bg
val KmjOwnerHeader = Color(0xFF0B1119) // owner-workspace.css header surface
val KmjSurface = Color(0xFF070C11)     // primary card surface
val KmjSurfaceCard = Color(0xFF101720) // elevated card surface
val KmjSurfaceAlt = Color(0xFF111A25)  // secondary container surface
val KmjBorder = Color(0xFF283340)      // crisp card border
val KmjBorderStrong = Color(0xFF343B45)// header/control stroke
val KmjRed = Color(0xFFFF1837)         // primary KMJ red top
val KmjRedDeep = Color(0xFFE50024)     // primary KMJ red bottom
val KmjRedBorder = Color(0xFFFB2142)   // button stroke / active focus
val KmjRedActive = Color(0xFFFF1230)   // active tab indicator
val KmjInk = Color(0xFFF4F6FA)         // high-contrast primary text
val KmjMute = Color(0xFF8C98A8)        // secondary muted text
val KmjMuteLight = Color(0xFFABB9CA)   // subtle labels
val KmjGreen = Color(0xFF22C55E)       // semantic online/healthy pill
val KmjAmber = Color(0xFFF59E0B)       // semantic pending/warning pill

private val KmjColorScheme = darkColorScheme(
    primary = KmjRed,
    onPrimary = Color.White,
    secondary = KmjBorderStrong,
    onSecondary = KmjInk,
    tertiary = KmjAmber,
    background = KmjBg,
    onBackground = KmjInk,
    surface = KmjSurface,
    onSurface = KmjInk,
    surfaceVariant = KmjSurfaceCard,
    onSurfaceVariant = KmjMute,
    outline = KmjBorder
)

@Composable
fun KristiTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = KmjColorScheme,
        content = content
    )
}
