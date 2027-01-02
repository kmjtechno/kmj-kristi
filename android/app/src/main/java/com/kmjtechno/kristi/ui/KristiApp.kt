package com.kmjtechno.kristi.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kmjtechno.kristi.BuildConfig
import com.kmjtechno.kristi.data.ChatMessage
import com.kmjtechno.kristi.data.KristiUiState
import com.kmjtechno.kristi.ui.theme.KmjAmber
import com.kmjtechno.kristi.ui.theme.KmjBg
import com.kmjtechno.kristi.ui.theme.KmjBorder
import com.kmjtechno.kristi.ui.theme.KmjBorderStrong
import com.kmjtechno.kristi.ui.theme.KmjGreen
import com.kmjtechno.kristi.ui.theme.KmjHeaderBg
import com.kmjtechno.kristi.ui.theme.KmjInk
import com.kmjtechno.kristi.ui.theme.KmjMute
import com.kmjtechno.kristi.ui.theme.KmjMuteLight
import com.kmjtechno.kristi.ui.theme.KmjOwnerHeader
import com.kmjtechno.kristi.ui.theme.KmjRed
import com.kmjtechno.kristi.ui.theme.KmjRedActive
import com.kmjtechno.kristi.ui.theme.KmjRedBorder
import com.kmjtechno.kristi.ui.theme.KmjRedDeep
import com.kmjtechno.kristi.ui.theme.KmjSurface
import com.kmjtechno.kristi.ui.theme.KmjSurfaceAlt
import com.kmjtechno.kristi.ui.theme.KmjSurfaceCard

@Composable
fun KristiApp(
    vm: KristiViewModel,
    onRequestMicPermission: (() -> Unit) -> Unit,
    onRequestAllPermissions: () -> Unit = {},
    onOpenBatterySettings: () -> Unit = {},
    onOpenInstallSettings: () -> Unit = {},
    onOpenAppSettings: () -> Unit = {}
) {
    val state by vm.state.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(state.toastMessage) {
        state.toastMessage?.let {
            snackbarHostState.showSnackbar(it)
            vm.clearToast()
        }
    }

    if (!state.hasSession) {
        SuperAdminLockScreen(
            initialUrl = state.serverUrl,
            isConnecting = state.isConnecting,
            error = state.authError,
            onConnect = { url, token -> vm.login(url, token) }
        )
        return
    }

    Box(modifier = Modifier.fillMaxSize()) {
    Scaffold(
        containerColor = KmjBg,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(KmjHeaderBg)
                    .statusBarsPadding()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Exact Locked Top-Left KMJ TECHNO Header Lockup
                    OfficialKmjHeaderLockup(subtitle = "INNOVATE | BUILD | SCALE")

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        StatusBadge(
                            text = if (state.vitals.siteUp == false) "ALERT" else "LIVE",
                            color = if (state.vitals.siteUp == false) KmjRed else KmjGreen
                        )
                        IconButton(
                            onClick = { vm.refreshAll() },
                            modifier = Modifier
                                .size(34.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(KmjSurfaceCard)
                                .border(1.dp, KmjBorderStrong, RoundedCornerShape(8.dp))
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = "Sync", tint = KmjInk, modifier = Modifier.size(18.dp))
                        }
                    }
                }

                // Auto-Update Banner (only shown when newer APK is staged on KMJ-elite)
                if (state.updateAvailable && state.updateInfo != null) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Color(0xFF240B10))
                            .border(1.dp, KmjRedBorder)
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Update v${state.updateInfo!!.versionName} available",
                            color = KmjInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Button(
                            onClick = { vm.downloadAndInstallUpdate() },
                            colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.height(30.dp)
                        ) {
                            Text("Update Now", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.White)
                        }
                    }
                }
                HorizontalDivider(color = KmjBorderStrong, thickness = 1.dp)
            }
        },
        bottomBar = {
            NavigationBar(
                containerColor = KmjHeaderBg,
                tonalElevation = 0.dp,
                modifier = Modifier
                    .border(width = 1.dp, color = KmjBorderStrong)
                    .navigationBarsPadding()
            ) {
                val tabs = listOf(
                    Triple(0, "Voice", Icons.Default.GraphicEq),
                    Triple(1, "Fleet", Icons.Default.Dns),
                    Triple(2, if (state.approvals.isNotEmpty()) "Gate (${state.approvals.size})" else "Gate", Icons.Default.Shield),
                    Triple(3, "Brain", Icons.Default.Memory),
                    Triple(4, "System", Icons.Default.Settings)
                )
                tabs.forEach { (idx, label, icon) ->
                    val selected = state.selectedTab == idx
                    NavigationBarItem(
                        selected = selected,
                        onClick = { vm.selectTab(idx) },
                        icon = { Icon(icon, contentDescription = label, modifier = Modifier.size(20.dp)) },
                        label = { Text(label, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = KmjRedActive,
                            selectedTextColor = KmjInk,
                            unselectedIconColor = KmjMute,
                            unselectedTextColor = KmjMute,
                            indicatorColor = KmjSurfaceCard
                        )
                    )
                }
            }
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .background(KmjBg)
        ) {
            when (state.selectedTab) {
                0 -> VoiceChatTab(state, vm, onRequestMicPermission)
                1 -> FleetOpsTab(state, vm)
                2 -> ApprovalsSecurityTab(state, vm)
                3 -> BrainAutomationTab(state, vm)
                else -> SettingsOtaTab(
                    state = state,
                    vm = vm,
                    onRequestAllPermissions = onRequestAllPermissions,
                    onOpenBatterySettings = onOpenBatterySettings,
                    onOpenInstallSettings = onOpenInstallSettings,
                    onOpenAppSettings = onOpenAppSettings
                )
            }
        }
    }

    if (state.jarvisLiveMode) {
        JarvisLiveVoiceOverlay(
            state = state,
            onOrbTap = {
                onRequestMicPermission { vm.handleJarvisOrbTap() }
            },
            onStopSpeaking = { vm.stopSpeaking() },
            onTogglePersona = {
                vm.setPersona(if (state.persona == "swara") "neerja" else "swara")
            },
            onToggleHandsFree = { vm.toggleContinuousVoice() },
            onQuickPrompt = { prompt -> vm.sendMessage(prompt, fromVoice = true) },
            onClose = { vm.setJarvisLiveMode(false) }
        )
    }
    }
}

@Composable
private fun SuperAdminLockScreen(
    initialUrl: String,
    isConnecting: Boolean,
    error: String?,
    onConnect: (String, String) -> Unit
) {
    var url by remember { mutableStateOf(initialUrl) }
    var token by remember { mutableStateOf("") }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(KmjBg)
            .statusBarsPadding()
            .padding(20.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(KmjSurface)
                .border(1.dp, KmjBorderStrong, RoundedCornerShape(14.dp))
                .padding(22.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            OfficialKmjHeaderLockup(subtitle = "KRISTI AI · SUPER ADMIN GATE")
            HorizontalDivider(color = KmjBorder, thickness = 1.dp)
            Text(
                text = "Owner AI Control Plane",
                color = KmjInk,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = "Zero-WebView Native Android Client (v${BuildConfig.VERSION_NAME}). Enter your KMJ-elite Super Admin token to unlock full voice & ecosystem control.",
                color = KmjMute,
                fontSize = 13.sp,
                lineHeight = 18.sp
            )

            OutlinedTextField(
                value = url,
                onValueChange = { url = it },
                label = { Text("Kristi Endpoint") },
                singleLine = true,
                colors = kmjFieldColors(),
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = token,
                onValueChange = { token = it },
                label = { Text("Super Admin Token") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                colors = kmjFieldColors(),
                modifier = Modifier.fillMaxWidth()
            )

            if (!error.isNullOrBlank()) {
                Text(text = error, color = KmjRed, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }

            Button(
                onClick = { onConnect(url, token) },
                enabled = !isConnecting,
                shape = RoundedCornerShape(8.dp),
                colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                if (isConnecting) {
                    CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                } else {
                    Icon(Icons.Default.Lock, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Unlock Kristi AI", fontWeight = FontWeight.Bold, color = Color.White)
                }
            }
        }
    }
}

@Composable
private fun VoiceChatTab(
    state: KristiUiState,
    vm: KristiViewModel,
    onRequestMicPermission: (() -> Unit) -> Unit
) {
    var inputText by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(state.messages.size) {
        if (state.messages.isNotEmpty()) {
            listState.animateScrollToItem(state.messages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .imePadding()
    ) {
        // Live Voice Diagnostics + Controls Card (Locked KMJ Graphite Surface)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(KmjOwnerHeader)
                .border(1.dp, KmjBorder)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = state.voiceStatus,
                        color = if (state.isListening || state.isSpeaking) KmjRed else KmjInk,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "Engine: ${state.voiceDiag.lastEngine} · Media Vol: ${state.voiceDiag.mediaVolumePct}%",
                        color = if (state.voiceDiag.mediaVolumePct == 0) KmjAmber else KmjMute,
                        fontSize = 10.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Button(
                        onClick = {
                            onRequestMicPermission {
                                vm.setJarvisLiveMode(true)
                                if (!state.isListening && !state.isSpeaking) {
                                    vm.toggleMic()
                                }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                        shape = RoundedCornerShape(6.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                        modifier = Modifier.height(30.dp)
                    ) {
                        Icon(Icons.Default.GraphicEq, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("JARVIS LIVE", color = Color.White, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = { vm.testVoice() },
                        shape = RoundedCornerShape(6.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                        modifier = Modifier.height(30.dp)
                    ) {
                        Icon(Icons.Default.VolumeUp, contentDescription = null, tint = KmjInk, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Test", color = KmjInk, fontSize = 11.sp)
                    }
                    if (state.isSpeaking) {
                        Button(
                            onClick = { vm.stopSpeaking() },
                            colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                            shape = RoundedCornerShape(6.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            modifier = Modifier.height(30.dp)
                        ) {
                            Icon(Icons.Default.Stop, contentDescription = "Stop", tint = Color.White, modifier = Modifier.size(14.dp))
                        }
                    }
                }
            }

            if (state.voiceDiag.lastError.isNotBlank()) {
                Text(
                    text = "Diag: ${state.voiceDiag.lastError}",
                    color = KmjAmber,
                    fontSize = 10.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            // Persona & Mode Chips
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                SmallToggleChip(
                    label = if (state.persona == "swara") "Swara (Hindi)" else "Neerja (EN-IN)",
                    active = true,
                    onClick = { vm.setPersona(if (state.persona == "swara") "neerja" else "swara") }
                )
                SmallToggleChip(
                    label = if (state.autoSpeak) "Auto-Speak ON" else "Auto-Speak OFF",
                    active = state.autoSpeak,
                    onClick = { vm.toggleAutoSpeak() }
                )
                SmallToggleChip(
                    label = if (state.continuousVoice) "Hands-Free ON" else "Hands-Free OFF",
                    active = state.continuousVoice,
                    onClick = { vm.toggleContinuousVoice() }
                )
            }
        }

        // Quick Founder Command Strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf(
                "Morning Briefing" to "morning briefing do",
                "8-Product Health" to "ecosystem status batao",
                "24x7 Engine" to "autonomous 24x7 worker status batao",
                "KMJ-elite Vitals" to "server status batao",
                "Pending Approvals" to "pending approvals dikhao",
                "SSL & SEO Check" to "kmjtechno.com health check karo"
            ).forEach { (label, prompt) ->
                Surface(
                    color = KmjSurfaceCard,
                    shape = RoundedCornerShape(6.dp),
                    modifier = Modifier
                        .border(1.dp, KmjBorder, RoundedCornerShape(6.dp))
                        .clickable { vm.sendMessage(prompt) }
                ) {
                    Text(
                        text = label,
                        color = KmjInk,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                    )
                }
            }
        }

        // Chat Transcript
        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(vertical = 8.dp)
        ) {
            items(state.messages, key = { it.id }) { msg ->
                ChatBubble(msg = msg, onReplay = { vm.replayMessage(msg) })
            }
            if (state.partialTranscript.isNotBlank()) {
                item {
                    Text(
                        text = "Hearing: ${state.partialTranscript}",
                        color = KmjAmber,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(8.dp)
                    )
                }
            }
            if (state.isThinking) {
                item {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.padding(8.dp)
                    ) {
                        CircularProgressIndicator(color = KmjRed, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                        Text(
                            text = state.liveStepLabel.ifBlank { "Kristi is thinking..." },
                            color = KmjMuteLight,
                            fontSize = 12.sp
                        )
                    }
                }
            }
        }

        // Input + Native Mic Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(KmjHeaderBg)
                .border(1.dp, KmjBorderStrong)
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // KMJ Red Mic Button
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .background(
                        Brush.verticalGradient(
                            if (state.isListening) listOf(KmjAmber, KmjRed) else listOf(KmjRed, KmjRedDeep)
                        )
                    )
                    .border(1.dp, KmjRedBorder, CircleShape)
                    .clickable { onRequestMicPermission { vm.toggleMic() } },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (state.isListening) Icons.Default.Stop else Icons.Default.Mic,
                    contentDescription = "Speak",
                    tint = Color.White,
                    modifier = Modifier.size(22.dp)
                )
            }

            OutlinedTextField(
                value = inputText,
                onValueChange = { inputText = it },
                placeholder = { Text("Command Kristi in Hindi / English...", color = KmjMute, fontSize = 13.sp) },
                singleLine = true,
                colors = kmjFieldColors(),
                modifier = Modifier.weight(1f)
            )

            IconButton(
                onClick = {
                    if (inputText.isNotBlank()) {
                        vm.sendMessage(inputText, fromVoice = false)
                        inputText = ""
                    }
                },
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(KmjSurfaceCard)
                    .border(1.dp, KmjBorderStrong, RoundedCornerShape(8.dp))
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send", tint = KmjInk, modifier = Modifier.size(20.dp))
            }
        }
    }
}

@Composable
private fun ChatBubble(msg: ChatMessage, onReplay: () -> Unit) {
    val isUser = msg.role == "user"
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth(0.88f)
                .clip(RoundedCornerShape(10.dp))
                .background(if (isUser) Color(0xFF1F0D12) else KmjSurfaceCard)
                .border(1.dp, if (isUser) KmjRedBorder else KmjBorder, RoundedCornerShape(10.dp))
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (isUser) "FOUNDER" else "KRISTI AI",
                    color = if (isUser) KmjRed else KmjMuteLight,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.8.sp
                )
                if (!isUser) {
                    Icon(
                        imageVector = Icons.Default.VolumeUp,
                        contentDescription = "Replay voice",
                        tint = KmjMuteLight,
                        modifier = Modifier
                            .size(18.dp)
                            .clickable { onReplay() }
                    )
                }
            }
            Text(text = msg.text, color = KmjInk, fontSize = 13.5.sp, lineHeight = 19.sp)
        }
    }
}

@Composable
private fun FleetOpsTab(state: KristiUiState, vm: KristiViewModel) {
    val kmjRepos = listOf(
        "kmj-main-platform",
        "kmj-codebridge",
        "kmj-kristi",
        "kmj-cloudos",
        "kmj-mail-engine",
        "kmj-omnidesk",
        "kmj-calibration-studio",
        "kmj-cinecore"
    )
    var selectedRepo by remember { mutableStateOf("kmj-main-platform") }
    var missionGoal by remember { mutableStateOf("") }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            val auto = state.autonomous
            SectionCard(title = "24x7 AUTONOMOUS CODEBRIDGE ENGINE (v8.0)") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    StatusBadge(
                        text = if (auto.enabled) "24x7 ACTIVE" else "STANDBY",
                        color = if (auto.enabled) KmjGreen else KmjAmber
                    )
                    StatusBadge(
                        text = "BREAKER: ${auto.breakerState}",
                        color = if (auto.breakerState.equals("CLOSED", true)) KmjGreen else KmjRed
                    )
                    StatusBadge(
                        text = "LEDGER: ${auto.ledgerTotal}",
                        color = if (auto.ledgerValid) KmjGreen else KmjRed
                    )
                }
                if (state.lastTickSummary.isNotBlank()) {
                    Text(
                        text = "Last Tick: ${state.lastTickSummary}",
                        color = KmjInk,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
                if (auto.recentAudit.isNotEmpty()) {
                    Spacer(Modifier.height(4.dp))
                    auto.recentAudit.take(4).forEach { ev ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(6.dp))
                                .background(KmjSurfaceCard)
                                .border(1.dp, KmjBorder, RoundedCornerShape(6.dp))
                                .padding(horizontal = 8.dp, vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${ev.project} · ${ev.eventType}",
                                    color = KmjInk,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                if (ev.summary.isNotBlank()) {
                                    Text(
                                        text = ev.summary,
                                        color = KmjMute,
                                        fontSize = 10.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            Spacer(Modifier.width(6.dp))
                            StatusBadge(
                                text = ev.status.uppercase().take(12),
                                color = if (ev.status.contains("ERR", true) || ev.status.contains("FAIL", true)) KmjRed else KmjGreen
                            )
                        }
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { vm.triggerAutonomousTick() },
                        enabled = !state.isRunningTick,
                        colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        if (state.isRunningTick) {
                            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Running...", color = Color.White, fontSize = 12.sp)
                        } else {
                            Icon(Icons.Default.Memory, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Run 24x7 Tick", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    OutlinedButton(
                        onClick = { vm.refreshAutonomousStatus() },
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(0.75f)
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = null, tint = KmjInk, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Refresh", color = KmjInk, fontSize = 12.sp)
                    }
                }
            }
        }

        item {
            SectionCard(title = "LAUNCH AUTONOMOUS DEV MISSION") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    kmjRepos.forEach { repo ->
                        SmallToggleChip(
                            label = repo.removePrefix("kmj-"),
                            active = selectedRepo == repo,
                            onClick = { selectedRepo = repo }
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
                OutlinedTextField(
                    value = missionGoal,
                    onValueChange = { missionGoal = it },
                    label = { Text("Mission goal for $selectedRepo") },
                    placeholder = { Text("e.g. Fix tests, optimize API, or audit PR", color = KmjMute, fontSize = 12.sp) },
                    colors = kmjFieldColors(),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                Button(
                    onClick = {
                        if (missionGoal.isNotBlank()) {
                            vm.launchDevMission(selectedRepo, missionGoal)
                            missionGoal = ""
                        }
                    },
                    enabled = !state.isLaunchingMission && missionGoal.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                    shape = RoundedCornerShape(6.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = if (state.isLaunchingMission) "Queueing Mission..." else "Queue Mission on $selectedRepo",
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        item {
            SectionCard(title = "KMJ-ELITE PRODUCTION VITALS") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    MetricTile("CPU Load", state.vitals.cpuLoad, Modifier.weight(1f))
                    MetricTile("RAM", state.vitals.ramPct, Modifier.weight(1f))
                    MetricTile("Disk", state.vitals.diskPct, Modifier.weight(1f))
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Uptime: ${state.vitals.uptime} · Alerts: ${state.vitals.alertsCount} · ${state.vitals.modelFabricProvider}",
                    color = KmjMute,
                    fontSize = 11.sp
                )
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = { vm.toggleMute(60) },
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.NotificationsOff, contentDescription = null, tint = KmjInk, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Mute 60m", color = KmjInk, fontSize = 12.sp)
                    }
                    Button(
                        onClick = { vm.refreshAll() },
                        colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Sync Fleet", color = Color.White, fontSize = 12.sp)
                    }
                }
            }
        }

        item {
            Text(
                text = "KMJ 8-PRODUCT ECOSYSTEM (${state.ecosystem.size})",
                color = KmjMuteLight,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.sp
            )
        }

        if (state.ecosystem.isEmpty()) {
            item {
                SectionCard(title = "Syncing Fleet") {
                    Text("Tap Sync Fleet above to load live status for all 8 KMJ products.", color = KmjMute, fontSize = 12.sp)
                }
            }
        } else {
            items(state.ecosystem, key = { it.id }) { prod ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(KmjSurfaceCard)
                        .border(1.dp, KmjBorder, RoundedCornerShape(10.dp))
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(prod.name, color = KmjInk, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text("${prod.host} · ${prod.detail}", color = KmjMute, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    Spacer(Modifier.width(8.dp))
                    val healthy = prod.status.uppercase() in setOf("ONLINE", "UP", "READY", "ACTIVE", "OK", "PRODUCTION")
                    StatusBadge(text = prod.status.uppercase(), color = if (healthy) KmjGreen else KmjAmber)
                }
            }
        }
    }
}

@Composable
private fun ApprovalsSecurityTab(state: KristiUiState, vm: KristiViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text(
                text = "PENDING TIER-C HMAC APPROVALS (${state.approvals.size})",
                color = KmjMuteLight,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.sp
            )
        }

        if (state.approvals.isEmpty()) {
            item {
                SectionCard(title = "All Clear") {
                    Text("No pending high-risk actions waiting for Super Admin approval.", color = KmjMute, fontSize = 12.sp)
                }
            }
        } else {
            items(state.approvals, key = { it.id }) { ap ->
                SectionCard(title = "${ap.action} · TIER ${ap.tier}") {
                    Text("Target: ${ap.target}", color = KmjMuteLight, fontSize = 12.sp)
                    if (ap.summary.isNotBlank()) {
                        Spacer(Modifier.height(4.dp))
                        Text(ap.summary, color = KmjInk, fontSize = 12.5.sp)
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { vm.decideApproval(ap.id, true) },
                            colors = ButtonDefaults.buttonColors(containerColor = KmjGreen),
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color.Black, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Approve", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { vm.decideApproval(ap.id, false) },
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.Close, contentDescription = null, tint = KmjRed, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Reject", color = KmjRed, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        item {
            Text(
                text = "RECENT ACTION RECEIPTS (${state.receipts.size})",
                color = KmjMuteLight,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.sp
            )
        }

        items(state.receipts.take(20), key = { it.id }) { r ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(KmjSurface)
                    .border(1.dp, KmjBorder, RoundedCornerShape(8.dp))
                    .padding(10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(r.action, color = KmjInk, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    Text("${r.target} · Tier ${r.tier}", color = KmjMute, fontSize = 11.sp)
                }
                StatusBadge(text = r.status.uppercase(), color = if (r.status.equals("executed", true) || r.status.equals("ok", true)) KmjGreen else KmjMuteLight)
            }
        }
    }
}

@Composable
private fun BrainAutomationTab(state: KristiUiState, vm: KristiViewModel) {
    var memTitle by remember { mutableStateOf("") }
    var memBody by remember { mutableStateOf("") }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            SectionCard(title = "JARVIS BRAIN SUPER-CONTROLS (v8.1)") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { vm.runDreamConsolidation() },
                        enabled = !state.isRunningDream,
                        colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(
                            text = if (state.isRunningDream) "Dreaming..." else "Run Dream",
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    OutlinedButton(
                        onClick = { vm.pushLiveBriefing() },
                        enabled = !state.isPushingBriefing,
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(
                            text = if (state.isPushingBriefing) "Pushing..." else "Push Briefing",
                            color = KmjInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
                if (state.lastDreamSummary.isNotBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Text(state.lastDreamSummary, color = KmjGreen, fontSize = 11.5.sp)
                }
            }
        }

        if (state.routines.isNotEmpty()) {
            item {
                Text(
                    text = "LIVE AUTONOMOUS ROUTINES (${state.routines.size})",
                    color = KmjMuteLight,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.sp
                )
            }
            items(state.routines.take(15), key = { it.id }) { rt ->
                SectionCard(title = rt.name) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("${rt.action} · every ${rt.intervalMin}m", color = KmjMuteLight, fontSize = 11.5.sp)
                            Text("Runs: ${rt.runCount}", color = KmjMute, fontSize = 11.sp)
                        }
                        Switch(
                            checked = rt.enabled,
                            onCheckedChange = { vm.toggleRoutine(rt.id, it) },
                            colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = KmjRed)
                        )
                    }
                }
            }
        }

        item {
            SectionCard(title = "ADD FOUNDER RULE TO KRISTI BRAIN") {
                OutlinedTextField(
                    value = memTitle,
                    onValueChange = { memTitle = it },
                    label = { Text("Rule Title") },
                    singleLine = true,
                    colors = kmjFieldColors(),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = memBody,
                    onValueChange = { memBody = it },
                    label = { Text("Rule / Preference Detail") },
                    colors = kmjFieldColors(),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = {
                        vm.addMemory(memTitle, memBody)
                        memTitle = ""
                        memBody = ""
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                    shape = RoundedCornerShape(6.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Save to SQLite FTS5 Brain", color = Color.White, fontWeight = FontWeight.Bold)
                }
            }
        }

        item {
            Text(
                text = "STANDING INTENTS (${state.intents.size})",
                color = KmjMuteLight,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.sp
            )
        }

        items(state.intents.take(15), key = { it.id }) { intent ->
            SectionCard(title = intent.name) {
                Text("Trigger: ${intent.triggerText}", color = KmjMuteLight, fontSize = 11.5.sp)
                Text("Action: ${intent.actionText}", color = KmjInk, fontSize = 12.sp)
            }
        }

        item {
            Text(
                text = "SAVED MEMORIES (${state.memories.size})",
                color = KmjMuteLight,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.sp
            )
        }

        items(state.memories.take(25), key = { it.id }) { m ->
            SectionCard(title = "${m.title} (${m.kind})") {
                Text(m.body, color = KmjMuteLight, fontSize = 12.sp, lineHeight = 17.sp)
            }
        }
    }
}

@Composable
private fun SettingsOtaTab(
    state: KristiUiState,
    vm: KristiViewModel,
    onRequestAllPermissions: () -> Unit = {},
    onOpenBatterySettings: () -> Unit = {},
    onOpenInstallSettings: () -> Unit = {},
    onOpenAppSettings: () -> Unit = {}
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            val perms = state.permissions
            SectionCard(title = "JARVIS PERMISSIONS CENTER") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (perms.allCoreGranted) "All Jarvis permissions active" else "Grant missing permissions for full Jarvis mode",
                        color = if (perms.allCoreGranted) KmjGreen else KmjAmber,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f)
                    )
                    StatusBadge(
                        text = if (perms.allCoreGranted) "READY" else "ACTION",
                        color = if (perms.allCoreGranted) KmjGreen else KmjAmber
                    )
                }
                Spacer(Modifier.height(8.dp))
                PermissionStatusRow("Microphone (Jarvis Voice)", perms.micGranted)
                PermissionStatusRow("Lock-Screen Alerts (Notifications)", perms.notificationsGranted)
                PermissionStatusRow("Bluetooth Hands-Free Audio", perms.bluetoothGranted)
                PermissionStatusRow("1-Tap OTA APK Install", perms.installPackagesGranted)
                PermissionStatusRow("Unrestricted 24x7 Battery", perms.batteryUnrestricted)
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = onRequestAllPermissions,
                        colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                        shape = RoundedCornerShape(6.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Grant Runtime", color = Color.White, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = onOpenBatterySettings,
                        shape = RoundedCornerShape(6.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Battery 24x7", color = KmjInk, fontSize = 11.5.sp)
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = onOpenInstallSettings,
                        shape = RoundedCornerShape(6.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Allow OTA Install", color = KmjInk, fontSize = 11.5.sp)
                    }
                    OutlinedButton(
                        onClick = onOpenAppSettings,
                        shape = RoundedCornerShape(6.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("App Settings", color = KmjMuteLight, fontSize = 11.5.sp)
                    }
                }
            }
        }

        item {
            SectionCard(title = "IN-APP OTA AUTO-UPDATE") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "Installed: v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})",
                            color = KmjInk,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = state.otaMessage ?: "Private HTTPS OTA via KMJ-elite",
                            color = KmjMute,
                            fontSize = 11.5.sp
                        )
                    }
                    Icon(Icons.Default.SystemUpdate, contentDescription = null, tint = KmjRed, modifier = Modifier.size(24.dp))
                }

                val notes = state.updateInfo?.releaseNotes.orEmpty()
                if (notes.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(notes, color = KmjMuteLight, fontSize = 11.5.sp)
                }

                if (state.isDownloadingUpdate) {
                    Spacer(Modifier.height(10.dp))
                    LinearProgressIndicator(
                        progress = { state.downloadProgress / 100f },
                        color = KmjRed,
                        trackColor = KmjSurfaceAlt,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text("Downloading... ${state.downloadProgress}%", color = KmjInk, fontSize = 11.sp)
                }

                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = { vm.checkForUpdates(silent = false) },
                        enabled = !state.isCheckingUpdate && !state.isDownloadingUpdate,
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(if (state.isCheckingUpdate) "Checking..." else "Check Update", color = KmjInk, fontSize = 12.sp)
                    }
                    Button(
                        onClick = { vm.downloadAndInstallUpdate() },
                        enabled = !state.isDownloadingUpdate && (state.updateInfo?.apkReady == true),
                        colors = ButtonDefaults.buttonColors(containerColor = KmjRed),
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Download & Install", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        item {
            SectionCard(title = "VOICE & AUDIO PREFERENCES") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Auto-Speak Replies", color = KmjInk, fontSize = 13.sp)
                    Switch(
                        checked = state.autoSpeak,
                        onCheckedChange = { vm.toggleAutoSpeak() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = KmjRed)
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Hands-Free Continuous Loop", color = KmjInk, fontSize = 13.sp)
                    Switch(
                        checked = state.continuousVoice,
                        onCheckedChange = { vm.toggleContinuousVoice() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = KmjRed)
                    )
                }
                Spacer(Modifier.height(6.dp))
                OutlinedButton(
                    onClick = { vm.testVoice() },
                    shape = RoundedCornerShape(6.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.VolumeUp, contentDescription = null, tint = KmjInk, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Run Voice Output Self-Test", color = KmjInk, fontSize = 12.sp)
                }
            }
        }

        item {
            SectionCard(title = "SECURITY & SESSION") {
                Text("Endpoint: ${state.serverUrl}", color = KmjMuteLight, fontSize = 12.sp)
                Text("Theme Lock: KMJ Main Platform (THEME_LOCK.md)", color = KmjMute, fontSize = 11.5.sp)
                Spacer(Modifier.height(10.dp))
                OutlinedButton(
                    onClick = { vm.logout() },
                    shape = RoundedCornerShape(6.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.Lock, contentDescription = null, tint = KmjRed, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Lock App & Clear Token", color = KmjRed, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun SectionCard(title: String, content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(KmjSurface)
            .border(1.dp, KmjBorderStrong, RoundedCornerShape(10.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Text(
            text = title,
            color = KmjMuteLight,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.9.sp
        )
        HorizontalDivider(color = KmjBorder, thickness = 1.dp)
        content()
    }
}

@Composable
private fun MetricTile(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(KmjSurfaceCard)
            .border(1.dp, KmjBorder, RoundedCornerShape(8.dp))
            .padding(10.dp)
    ) {
        Text(label, color = KmjMute, fontSize = 10.sp)
        Text(value, color = KmjInk, fontSize = 15.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun StatusBadge(text: String, color: Color) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(4.dp))
            .background(color.copy(alpha = 0.16f))
            .border(1.dp, color.copy(alpha = 0.6f), RoundedCornerShape(4.dp))
            .padding(horizontal = 7.dp, vertical = 3.dp)
    ) {
        Text(text = text, color = color, fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun PermissionStatusRow(label: String, granted: Boolean) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 3.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(text = label, color = KmjInk, fontSize = 12.sp)
        Text(
            text = if (granted) "GRANTED" else "MISSING",
            color = if (granted) KmjGreen else KmjAmber,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Bold
        )
    }
}

@Composable
private fun SmallToggleChip(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(if (active) Color(0xFF240B10) else KmjSurfaceCard)
            .border(1.dp, if (active) KmjRedBorder else KmjBorder, RoundedCornerShape(6.dp))
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 5.dp)
    ) {
        Text(
            text = label,
            color = if (active) KmjInk else KmjMute,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium
        )
    }
}

@Composable
private fun kmjFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = KmjRedBorder,
    unfocusedBorderColor = KmjBorderStrong,
    focusedTextColor = KmjInk,
    unfocusedTextColor = KmjInk,
    focusedContainerColor = KmjSurfaceCard,
    unfocusedContainerColor = KmjSurfaceCard,
    focusedLabelColor = KmjMuteLight,
    unfocusedLabelColor = KmjMute
)
