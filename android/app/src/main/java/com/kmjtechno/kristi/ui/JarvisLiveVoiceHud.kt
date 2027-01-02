package com.kmjtechno.kristi.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kmjtechno.kristi.data.KristiUiState
import com.kmjtechno.kristi.ui.theme.KmjAmber
import com.kmjtechno.kristi.ui.theme.KmjBg
import com.kmjtechno.kristi.ui.theme.KmjBorder
import com.kmjtechno.kristi.ui.theme.KmjBorderStrong
import com.kmjtechno.kristi.ui.theme.KmjGreen
import com.kmjtechno.kristi.ui.theme.KmjInk
import com.kmjtechno.kristi.ui.theme.KmjMute
import com.kmjtechno.kristi.ui.theme.KmjMuteLight
import com.kmjtechno.kristi.ui.theme.KmjRed
import com.kmjtechno.kristi.ui.theme.KmjRedDeep
import com.kmjtechno.kristi.ui.theme.KmjSurface
import com.kmjtechno.kristi.ui.theme.KmjSurfaceCard
import kotlin.math.abs
import kotlin.math.sin

private val JarvisCyan = Color(0xFF00E5FF)

@Composable
fun JarvisLiveVoiceOverlay(
    state: KristiUiState,
    onOrbTap: () -> Unit,
    onStopSpeaking: () -> Unit,
    onTogglePersona: () -> Unit,
    onToggleHandsFree: () -> Unit,
    onQuickPrompt: (String) -> Unit,
    onClose: () -> Unit
) {
    val haptic = LocalHapticFeedback.current
    val transition = rememberInfiniteTransition(label = "jarvis_orb")

    val pulse by transition.animateFloat(
        initialValue = 0.88f,
        targetValue = 1.16f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = when {
                    state.isListening -> 550
                    state.isSpeaking -> 420
                    state.isThinking -> 700
                    else -> 1800
                },
                easing = FastOutSlowInEasing
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )

    val rotation by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = if (state.isThinking) 1200 else 5500,
                easing = LinearEasing
            )
        ),
        label = "rotation"
    )

    val wavePhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 6.28318f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = LinearEasing)
        ),
        label = "wave"
    )

    val accentColor = when {
        state.isListening -> JarvisCyan
        state.isThinking -> KmjAmber
        state.isSpeaking -> KmjRed
        else -> KmjRed
    }

    val modeHeadline = when {
        state.isListening -> "LISTENING · SPEAK NOW"
        state.isThinking -> "JARVIS ENGINE THINKING"
        state.isSpeaking -> "KRISTI SPEAKING · TAP ORB TO INTERRUPT"
        else -> "JARVIS LIVE READY · TAP ORB"
    }

    val lastAssistantMsg = state.messages.lastOrNull { it.role == "assistant" }?.text.orEmpty()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF02070B), KmjBg, Color(0xFF070C12))
                )
            )
            .padding(horizontal = 18.dp, vertical = 14.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Top HUD Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(if (state.isListening || state.isSpeaking) KmjGreen else KmjRed)
                    )
                    Spacer(Modifier.width(8.dp))
                    Column {
                        Text(
                            text = "KRISTI · JARVIS LIVE",
                            color = KmjInk,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 1.4.sp
                        )
                        Text(
                            text = "${if (state.persona == "swara") "Swara Neural Hindi" else "Neerja Neural EN-IN"} · ${if (state.continuousVoice) "Hands-Free Loop ON" else "Tap-to-Talk"}",
                            color = KmjMuteLight,
                            fontSize = 11.sp
                        )
                    }
                }
                IconButton(
                    onClick = onClose,
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(KmjSurface)
                        .border(1.dp, KmjBorderStrong, CircleShape)
                ) {
                    Icon(Icons.Default.Close, contentDescription = "Close Live Mode", tint = KmjInk)
                }
            }

            Spacer(Modifier.height(14.dp))

            // Mode Status Pill
            Surface(
                color = accentColor.copy(alpha = 0.14f),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier.border(1.dp, accentColor.copy(alpha = 0.5f), RoundedCornerShape(20.dp))
            ) {
                Text(
                    text = modeHeadline,
                    color = accentColor,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.sp,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                )
            }

            Spacer(Modifier.height(18.dp))

            // Interactive Holographic Jarvis Core Orb
            Box(
                modifier = Modifier
                    .size(230.dp)
                    .clip(CircleShape)
                    .clickable {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onOrbTap()
                    },
                contentAlignment = Alignment.Center
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cx = size.width / 2f
                    val cy = size.height / 2f
                    val baseR = size.minDimension * 0.31f

                    // Outer ambient sonar halo
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                accentColor.copy(alpha = if (state.isListening || state.isSpeaking) 0.36f else 0.18f),
                                Color.Transparent
                            ),
                            center = Offset(cx, cy),
                            radius = baseR * 1.6f * pulse
                        ),
                        radius = baseR * 1.6f * pulse,
                        center = Offset(cx, cy)
                    )

                    // Rotating HUD orbital arcs
                    val arcRadius1 = baseR * 1.32f
                    drawArc(
                        color = accentColor.copy(alpha = 0.75f),
                        startAngle = rotation,
                        sweepAngle = 105f,
                        useCenter = false,
                        topLeft = Offset(cx - arcRadius1, cy - arcRadius1),
                        size = Size(arcRadius1 * 2f, arcRadius1 * 2f),
                        style = Stroke(width = 4.dp.toPx(), cap = StrokeCap.Round)
                    )
                    drawArc(
                        color = JarvisCyan.copy(alpha = 0.45f),
                        startAngle = -rotation * 1.3f,
                        sweepAngle = 75f,
                        useCenter = false,
                        topLeft = Offset(cx - arcRadius1 * 1.12f, cy - arcRadius1 * 1.12f),
                        size = Size(arcRadius1 * 2.24f, arcRadius1 * 2.24f),
                        style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round)
                    )

                    // Core glowing orb
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                accentColor.copy(alpha = 0.92f),
                                KmjRedDeep.copy(alpha = 0.88f),
                                Color(0xFF0A0F14)
                            ),
                            center = Offset(cx, cy),
                            radius = baseR * pulse
                        ),
                        radius = baseR * (0.95f + (pulse - 1f) * 0.45f),
                        center = Offset(cx, cy)
                    )

                    // Crisp inner ring
                    drawCircle(
                        color = Color.White.copy(alpha = 0.35f),
                        radius = baseR * 0.78f,
                        center = Offset(cx, cy),
                        style = Stroke(width = 1.5.dp.toPx())
                    )
                }

                Icon(
                    imageVector = when {
                        state.isListening -> Icons.Default.Stop
                        state.isSpeaking -> Icons.Default.GraphicEq
                        else -> Icons.Default.Mic
                    },
                    contentDescription = "Jarvis Orb",
                    tint = Color.White,
                    modifier = Modifier.size(44.dp)
                )
            }

            Spacer(Modifier.height(10.dp))

            // Dynamic Audio Equalizer Bars when Listening or Speaking
            if (state.isListening || state.isSpeaking) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.height(28.dp)
                ) {
                    for (i in 0 until 11) {
                        val amp = abs(sin(wavePhase + i * 0.65f))
                        val barH = (8f + amp * 20f).dp
                        Box(
                            modifier = Modifier
                                .width(4.dp)
                                .height(barH)
                                .clip(RoundedCornerShape(3.dp))
                                .background(accentColor)
                        )
                    }
                }
            } else {
                Spacer(Modifier.height(28.dp))
            }

            Spacer(Modifier.height(10.dp))

            // Live Partial Speech / SSE Step Feed
            val liveFeedText = when {
                state.partialTranscript.isNotBlank() -> "\"${state.partialTranscript}\""
                state.isThinking && state.liveStepLabel.isNotBlank() -> state.liveStepLabel
                else -> state.voiceStatus
            }
            Text(
                text = liveFeedText,
                color = if (state.partialTranscript.isNotBlank()) JarvisCyan else KmjMuteLight,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 12.dp)
            )

            Spacer(Modifier.height(14.dp))

            // Last Kristi Reply Box
            if (lastAssistantMsg.isNotBlank()) {
                Surface(
                    color = KmjSurfaceCard,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .border(1.dp, KmjBorder, RoundedCornerShape(12.dp))
                ) {
                    Column(
                        modifier = Modifier
                            .padding(14.dp)
                            .verticalScroll(rememberScrollState())
                    ) {
                        Text(
                            text = "KRISTI RESPONSE",
                            color = KmjRed,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.sp
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = lastAssistantMsg,
                            color = KmjInk,
                            fontSize = 13.5.sp,
                            lineHeight = 20.sp
                        )
                    }
                }
            } else {
                Spacer(Modifier.weight(1f))
            }

            Spacer(Modifier.height(12.dp))

            // Quick 1-Tap Jarvis Voice Triggers
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf(
                    "Briefing" to "morning briefing do",
                    "Ecosystem" to "ecosystem status batao",
                    "24x7 Engine" to "autonomous 24x7 worker status batao"
                ).forEach { (label, prompt) ->
                    Surface(
                        color = KmjSurface,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier
                            .weight(1f)
                            .border(1.dp, KmjBorderStrong, RoundedCornerShape(8.dp))
                            .clickable { onQuickPrompt(prompt) }
                    ) {
                        Text(
                            text = label,
                            color = KmjInk,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(vertical = 8.dp)
                        )
                    }
                }
            }

            Spacer(Modifier.height(10.dp))

            // Bottom Control Row
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    color = KmjSurface,
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier
                        .weight(1f)
                        .border(1.dp, KmjBorder, RoundedCornerShape(8.dp))
                        .clickable { onTogglePersona() }
                ) {
                    Text(
                        text = if (state.persona == "swara") "Voice: Swara HI" else "Voice: Neerja EN",
                        color = KmjInk,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(vertical = 9.dp)
                    )
                }
                Surface(
                    color = if (state.continuousVoice) KmjRed.copy(alpha = 0.2f) else KmjSurface,
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier
                        .weight(1f)
                        .border(
                            1.dp,
                            if (state.continuousVoice) KmjRed else KmjBorder,
                            RoundedCornerShape(8.dp)
                        )
                        .clickable { onToggleHandsFree() }
                ) {
                    Text(
                        text = if (state.continuousVoice) "Hands-Free: ON" else "Hands-Free: OFF",
                        color = if (state.continuousVoice) KmjRed else KmjMuteLight,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(vertical = 9.dp)
                    )
                }
                if (state.isSpeaking) {
                    IconButton(
                        onClick = onStopSpeaking,
                        modifier = Modifier
                            .size(38.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(KmjRed)
                    ) {
                        Icon(Icons.Default.VolumeOff, contentDescription = "Mute", tint = Color.White)
                    }
                }
            }
        }
    }
}
