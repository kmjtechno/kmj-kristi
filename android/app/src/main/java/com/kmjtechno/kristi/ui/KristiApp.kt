package com.kmjtechno.kristi.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kmjtechno.kristi.data.ApprovalItem
import com.kmjtechno.kristi.data.ChatMessage
import com.kmjtechno.kristi.ui.theme.KristiAmber
import com.kmjtechno.kristi.ui.theme.KristiBg
import com.kmjtechno.kristi.ui.theme.KristiBorder
import com.kmjtechno.kristi.ui.theme.KristiInk
import com.kmjtechno.kristi.ui.theme.KristiMute
import com.kmjtechno.kristi.ui.theme.KristiRed
import com.kmjtechno.kristi.ui.theme.KristiSurface
import com.kmjtechno.kristi.ui.theme.KristiSurfaceAlt
import com.kmjtechno.kristi.ui.theme.KristiTeal

@Composable
fun KristiApp(
    vm: KristiViewModel,
    onRequestMicPermission: (() -> Unit) -> Unit
) {
    val ui by vm.ui.collectAsState()
    val snackbar = remember { SnackbarHostState() }

    LaunchedEffect(ui.toastMessage) {
        val m = ui.toastMessage ?: return@LaunchedEffect
        snackbar.showSnackbar(m)
        vm.clearToast()
    }

    if (!ui.unlocked) {
        SuperAdminGateScreen(
            initialUrl = ui.serverUrl,
            loading = ui.loading,
            snackbar = snackbar,
            onUnlock = { url, code -> vm.unlock(url, code) }
        )
        return
    }

    Box(modifier = Modifier.fillMaxSize().background(KristiBg)) {
        Scaffold(
            containerColor = KristiBg,
            snackbarHost = { SnackbarHost(snackbar) },
            topBar = {
                KristiTopBar(
                    version = ui.state.version,
                    aiReady = ui.state.aiReady,
                    loading = ui.loading,
                    onRefresh = { vm.refreshState() },
                    onLock = { vm.lockApp() }
                )
            },
            bottomBar = {
                NavigationBar(
                    containerColor = KristiSurface,
                    tonalElevation = 0.dp
                ) {
                    NavigationBarItem(
                        selected = ui.activeTab == AppTab.CHAT,
                        onClick = { vm.selectTab(AppTab.CHAT) },
                        icon = { Icon(Icons.Rounded.ChatBubbleOutline, contentDescription = "Chat") },
                        label = { Text("Chat") }
                    )
                    NavigationBarItem(
                        selected = ui.activeTab == AppTab.CONTROL,
                        onClick = { vm.selectTab(AppTab.CONTROL) },
                        icon = { Icon(Icons.Rounded.Settings, contentDescription = "Control") },
                        label = { Text("Control") }
                    )
                    NavigationBarItem(
                        selected = ui.activeTab == AppTab.APPROVALS,
                        onClick = { vm.selectTab(AppTab.APPROVALS) },
                        icon = {
                            BadgedBox(
                                badge = {
                                    if (ui.state.approvals.isNotEmpty()) {
                                        Badge(containerColor = KristiRed) {
                                            Text("${ui.state.approvals.size}", color = Color.White)
                                        }
                                    }
                                }
                            ) {
                                Icon(Icons.Rounded.Shield, contentDescription = "Approvals")
                            }
                        },
                        label = { Text("Approvals") }
                    )
                    NavigationBarItem(
                        selected = ui.activeTab == AppTab.MEMORY,
                        onClick = { vm.selectTab(AppTab.MEMORY) },
                        icon = { Icon(Icons.Rounded.Memory, contentDescription = "Memory") },
                        label = { Text("Memory") }
                    )
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                when (ui.activeTab) {
                    AppTab.CHAT -> ChatTab(
                        ui = ui,
                        onSend = { vm.sendChat(it) },
                        onOpenVoice = { onRequestMicPermission { vm.openLiveVoice() } },
                        onBriefing = { vm.triggerBriefing() },
                        onEcoScan = { vm.triggerEcosystemScan() },
                        onSupreme = { vm.triggerSupremeCycle() },
                        onToggleDeep = { vm.toggleDeepAgent() },
                        onSpeakMsg = { vm.speakMessage(it) },
                        onClearChat = { vm.clearChat() }
                    )

                    AppTab.CONTROL -> ControlTab(
                        ui = ui,
                        onSupreme = { vm.triggerSupremeCycle() },
                        onEcoScan = { vm.triggerEcosystemScan() },
                        onToggleRoutine = { id, enabled -> vm.toggleRoutine(id, enabled) },
                        onToggleMute = { vm.toggleMute() },
                        onToggleVoiceLang = { vm.toggleVoiceLang() }
                    )

                    AppTab.APPROVALS -> ApprovalsTab(
                        approvals = ui.state.approvals,
                        receipts = ui.state.receipts,
                        onApprove = { vm.approveItem(it) },
                        onReject = { vm.rejectItem(it) }
                    )

                    AppTab.MEMORY -> MemoryTab(
                        ui = ui,
                        onSearch = { vm.searchMemory(it) },
                        onSaveMemory = { t, b -> vm.saveMemory(t, b) },
                        onDeleteMemory = { vm.deleteMemory(it) },
                        onAddIntent = { trig, act -> vm.addIntent(trig, act) }
                    )
                }
            }
        }

        if (ui.liveVoiceOpen) {
            LiveVoiceOverlay(
                mode = ui.voiceMode,
                caption = ui.voiceCaption,
                rms = ui.voiceRms,
                voiceLang = ui.voiceLang,
                onTapOrb = { onRequestMicPermission { vm.startVoiceListening() } },
                onToggleLang = { vm.toggleVoiceLang() },
                onStop = { vm.stopVoiceNow() },
                onClose = { vm.closeLiveVoice() }
            )
        }
    }
}

@Composable
private fun SuperAdminGateScreen(
    initialUrl: String,
    loading: Boolean,
    snackbar: SnackbarHostState,
    onUnlock: (String, String) -> Unit
) {
    var serverUrl by remember { mutableStateOf(initialUrl) }
    var code by remember { mutableStateOf("") }

    Scaffold(
        containerColor = KristiBg,
        snackbarHost = { SnackbarHost(snackbar) }
    ) { pad ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(pad)
                .padding(horizontal = 24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .size(84.dp)
                    .clip(CircleShape)
                    .background(Brush.radialGradient(listOf(KristiRed, KristiSurfaceAlt)))
                    .border(2.dp, KristiTeal, CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Rounded.AutoAwesome,
                    contentDescription = "Kristi AI",
                    tint = Color.White,
                    modifier = Modifier.size(38.dp)
                )
            }
            Spacer(Modifier.height(18.dp))
            Text("Kristi AI", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = KristiInk)
            Spacer(Modifier.height(6.dp))
            Text(
                "KMJ TECHNO Native Super Admin App",
                fontSize = 14.sp,
                color = KristiMute,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(28.dp))

            OutlinedTextField(
                value = serverUrl,
                onValueChange = { serverUrl = it },
                label = { Text("Kristi Server URL") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = code,
                onValueChange = { code = it },
                label = { Text("Super Admin Access Token") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { onUnlock(serverUrl, code) }),
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            Spacer(Modifier.height(20.dp))
            Button(
                onClick = { onUnlock(serverUrl, code) },
                enabled = !loading,
                modifier = Modifier.fillMaxWidth().height(52.dp),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(containerColor = KristiRed)
            ) {
                if (loading) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                } else {
                    Text("Unlock Kristi AI", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun KristiTopBar(
    version: String,
    aiReady: Boolean,
    loading: Boolean,
    onRefresh: () -> Unit,
    onLock: () -> Unit
) {
    Surface(
        color = KristiSurface,
        tonalElevation = 0.dp,
        modifier = Modifier.fillMaxWidth().statusBarsPadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(10.dp)
                    .clip(CircleShape)
                    .background(if (aiReady) KristiTeal else KristiAmber)
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("Kristi AI", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = KristiInk)
                Text(
                    "$version · Native Android",
                    fontSize = 11.sp,
                    color = KristiMute
                )
            }
            if (loading) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), color = KristiTeal, strokeWidth = 2.dp)
                Spacer(Modifier.width(8.dp))
            }
            IconButton(onClick = onRefresh) {
                Icon(Icons.Rounded.Refresh, contentDescription = "Sync", tint = KristiMute)
            }
            IconButton(onClick = onLock) {
                Icon(Icons.Rounded.Lock, contentDescription = "Lock", tint = KristiMute)
            }
        }
    }
}

@Composable
private fun ChatTab(
    ui: KristiUiState,
    onSend: (String) -> Unit,
    onOpenVoice: () -> Unit,
    onBriefing: () -> Unit,
    onEcoScan: () -> Unit,
    onSupreme: () -> Unit,
    onToggleDeep: () -> Unit,
    onSpeakMsg: (String) -> Unit,
    onClearChat: () -> Unit
) {
    var input by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(ui.messages.size) {
        if (ui.messages.isNotEmpty()) {
            listState.animateScrollToItem(ui.messages.size - 1)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .imePadding()
    ) {
        // Compact 1-line status bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                "Health ${ui.state.supreme.healthScore}/100 · Eco ${ui.state.ecosystem.healthyCount}/${ui.state.ecosystem.totalCount}",
                fontSize = 12.sp,
                color = KristiMute
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                FilterChip(
                    selected = ui.deepAgent,
                    onClick = onToggleDeep,
                    label = { Text(if (ui.deepAgent) "Deep: ON" else "Deep: OFF", fontSize = 11.sp) }
                )
                if (ui.messages.isNotEmpty()) {
                    Spacer(Modifier.width(6.dp))
                    TextButton(onClick = onClearChat, contentPadding = PaddingValues(horizontal = 8.dp)) {
                        Text("Clear", fontSize = 12.sp, color = KristiMute)
                    }
                }
            }
        }

        if (ui.messages.isEmpty()) {
            // Sleek ChatGPT / Gemini Live Welcome Hero
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                PulsingOrb(
                    sizeDp = 104,
                    rms = 0.15f,
                    activeColor = KristiTeal,
                    onClick = onOpenVoice
                )
                Spacer(Modifier.height(18.dp))
                Text(
                    "Namaste! Main Kristi hoon",
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                    color = KristiInk
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    "Orb tap karke Live Voice bolo, ya niche type karo",
                    fontSize = 13.sp,
                    color = KristiMute,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(24.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    SuggestionCard("Live Briefing", "Server, site & alerts", Modifier.weight(1f), onBriefing)
                    SuggestionCard("Ecosystem 8/8", "Scan all KMJ apps", Modifier.weight(1f), onEcoScan)
                }
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    SuggestionCard("Supreme Cycle", "Auto-observe & heal", Modifier.weight(1f), onSupreme)
                    SuggestionCard("ModelFabric AI", "Check free LLM pool", Modifier.weight(1f)) {
                        onSend("modelfabric status")
                    }
                }
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(ui.messages, key = { it.id }) { msg ->
                    ChatBubble(msg = msg, onSpeak = { onSpeakMsg(msg.spokenReply) })
                }
                if (ui.sending) {
                    item {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(8.dp)
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(16.dp), color = KristiTeal, strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("Kristi soch rahi hai...", fontSize = 13.sp, color = KristiMute)
                        }
                    }
                }
            }
        }

        // Floating Pill Composer
        Surface(
            color = KristiSurfaceAlt,
            shape = RoundedCornerShape(28.dp),
            border = BorderStroke(1.dp, KristiBorder),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp)
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onOpenVoice) {
                    Icon(Icons.Rounded.Mic, contentDescription = "Voice", tint = KristiMute)
                }
                OutlinedTextField(
                    value = input,
                    onValueChange = { input = it },
                    placeholder = { Text("Kristi se kuch bhi puchho...", color = KristiMute, fontSize = 14.sp) },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(
                        onSend = {
                            if (input.isNotBlank()) {
                                onSend(input)
                                input = ""
                            }
                        }
                    ),
                    shape = RoundedCornerShape(20.dp)
                )
                Spacer(Modifier.width(6.dp))
                if (input.isBlank()) {
                    IconButton(
                        onClick = onOpenVoice,
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .background(KristiTeal)
                    ) {
                        Icon(Icons.Rounded.GraphicEq, contentDescription = "Live Voice", tint = Color(0xFF042F2E))
                    }
                } else {
                    IconButton(
                        onClick = {
                            onSend(input)
                            input = ""
                        },
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .background(KristiRed)
                    ) {
                        Icon(Icons.Rounded.Send, contentDescription = "Send", tint = Color.White)
                    }
                }
            }
        }
    }
}

@Composable
private fun SuggestionCard(
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = KristiSurface),
        border = BorderStroke(1.dp, KristiBorder)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = KristiInk)
            Spacer(Modifier.height(3.dp))
            Text(subtitle, fontSize = 12.sp, color = KristiMute, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun ChatBubble(msg: ChatMessage, onSpeak: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (msg.isUser) Arrangement.End else Arrangement.Start
    ) {
        Surface(
            color = if (msg.isUser) KristiRed else KristiSurface,
            shape = RoundedCornerShape(
                topStart = 18.dp,
                topEnd = 18.dp,
                bottomStart = if (msg.isUser) 18.dp else 4.dp,
                bottomEnd = if (msg.isUser) 4.dp else 18.dp
            ),
            border = if (msg.isUser) null else BorderStroke(1.dp, KristiBorder),
            modifier = Modifier.widthIn(max = 310.dp)
        ) {
            Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                Text(
                    msg.text,
                    fontSize = 14.sp,
                    color = if (msg.isUser) Color.White else KristiInk,
                    lineHeight = 20.sp
                )
                if (!msg.isUser) {
                    Spacer(Modifier.height(6.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(onClick = onSpeak)
                            .padding(horizontal = 6.dp, vertical = 2.dp)
                    ) {
                        Icon(Icons.Rounded.VolumeUp, contentDescription = "Listen", tint = KristiTeal, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Listen", fontSize = 11.sp, color = KristiTeal, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
    }
}

@Composable
private fun ControlTab(
    ui: KristiUiState,
    onSupreme: () -> Unit,
    onEcoScan: () -> Unit,
    onToggleRoutine: (String, Boolean) -> Unit,
    onToggleMute: () -> Unit,
    onToggleVoiceLang: () -> Unit
) {
    var subTab by remember { mutableIntStateOf(0) }
    val isMuted = ui.state.mutedUntil > System.currentTimeMillis()

    Column(modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp)) {
        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf("Overview", "AI Pool", "Routines").forEachIndexed { idx, label ->
                FilterChip(
                    selected = subTab == idx,
                    onClick = { subTab = idx },
                    label = { Text(label) },
                    modifier = Modifier.weight(1f)
                )
            }
        }
        Spacer(Modifier.height(10.dp))

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(bottom = 16.dp)
        ) {
            when (subTab) {
                0 -> {
                    item {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = KristiSurface),
                            border = BorderStroke(1.dp, KristiBorder),
                            shape = RoundedCornerShape(16.dp)
                        ) {
                            Column(modifier = Modifier.padding(16.dp)) {
                                Text("KMJ-elite Host Vitals", fontWeight = FontWeight.Bold, color = KristiInk)
                                Spacer(Modifier.height(10.dp))
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    MetricPill("CPU 1m", "%.2f".format(ui.state.host.cpuLoad1m))
                                    MetricPill("RAM", "${ui.state.host.memUsedPct}%")
                                    MetricPill("Health", "${ui.state.supreme.healthScore}/100")
                                }
                            }
                        }
                    }
                    item {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(
                                onClick = onSupreme,
                                modifier = Modifier.weight(1f),
                                colors = ButtonDefaults.buttonColors(containerColor = KristiRed),
                                shape = RoundedCornerShape(14.dp)
                            ) {
                                Icon(Icons.Rounded.Bolt, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Supreme Cycle")
                            }
                            OutlinedButton(
                                onClick = onEcoScan,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp)
                            ) {
                                Icon(Icons.Rounded.Hub, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Scan 8/8")
                            }
                        }
                    }
                    item {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = KristiSurface),
                            border = BorderStroke(1.dp, KristiBorder),
                            shape = RoundedCornerShape(16.dp)
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Quick Preferences", fontWeight = FontWeight.Bold, color = KristiInk)
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("Voice Language: ${ui.voiceLang}", color = KristiInk, fontSize = 14.sp)
                                    OutlinedButton(onClick = onToggleVoiceLang) {
                                        Text("Switch")
                                    }
                                }
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(if (isMuted) "Alerts Muted (60m)" else "Alerts Active", color = KristiInk, fontSize = 14.sp)
                                    OutlinedButton(onClick = onToggleMute) {
                                        Text(if (isMuted) "Unmute" else "Mute 60m")
                                    }
                                }
                            }
                        }
                    }
                }

                1 -> {
                    if (ui.state.llmPool.isEmpty()) {
                        item {
                            Text("Syncing 13-Tier Free Cloud LLM Pool...", color = KristiMute, modifier = Modifier.padding(16.dp))
                        }
                    } else {
                        items(ui.state.llmPool) { p ->
                            Card(
                                colors = CardDefaults.cardColors(containerColor = KristiSurface),
                                border = BorderStroke(1.dp, KristiBorder),
                                shape = RoundedCornerShape(14.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text("Tier ${p.tier} · ${p.name}", fontWeight = FontWeight.SemiBold, color = KristiInk)
                                        if (p.model.isNotBlank()) {
                                            Text(p.model, fontSize = 12.sp, color = KristiMute, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    Text(
                                        if (p.ready) "READY" else "OFF",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (p.ready) KristiTeal else KristiMute
                                    )
                                }
                            }
                        }
                    }
                }

                2 -> {
                    if (ui.state.routines.isEmpty()) {
                        item {
                            Text("No scheduled routines configured.", color = KristiMute, modifier = Modifier.padding(16.dp))
                        }
                    } else {
                        items(ui.state.routines, key = { it.id }) { r ->
                            Card(
                                colors = CardDefaults.cardColors(containerColor = KristiSurface),
                                border = BorderStroke(1.dp, KristiBorder),
                                shape = RoundedCornerShape(14.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(r.name, fontWeight = FontWeight.SemiBold, color = KristiInk)
                                        if (r.schedule.isNotBlank()) {
                                            Text(r.schedule, fontSize = 12.sp, color = KristiMute)
                                        }
                                    }
                                    Switch(
                                        checked = r.enabled,
                                        onCheckedChange = { onToggleRoutine(r.id, it) }
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MetricPill(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = KristiTeal)
        Text(label, fontSize = 11.sp, color = KristiMute)
    }
}

@Composable
private fun ApprovalsTab(
    approvals: List<ApprovalItem>,
    receipts: List<com.kmjtechno.kristi.data.ReceiptItem>,
    onApprove: (ApprovalItem) -> Unit,
    onReject: (String) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Text("Pending Tier C Approvals (${approvals.size})", fontWeight = FontWeight.Bold, color = KristiInk)
        }
        if (approvals.isEmpty()) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = KristiSurface),
                    border = BorderStroke(1.dp, KristiBorder),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("No pending approvals. Ecosystem is clear.", color = KristiMute, modifier = Modifier.padding(16.dp))
                }
            }
        } else {
            items(approvals, key = { it.id }) { a ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = KristiSurface),
                    border = BorderStroke(1.dp, KristiAmber),
                    shape = RoundedCornerShape(16.dp)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("[Tier ${a.tier}] ${a.action}", fontWeight = FontWeight.Bold, color = KristiInk)
                        Text("Target: ${a.target}", fontSize = 12.sp, color = KristiTeal)
                        if (a.diffSummary.isNotBlank()) {
                            Spacer(Modifier.height(4.dp))
                            Text(a.diffSummary, fontSize = 12.sp, color = KristiMute)
                        }
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(
                                onClick = { onApprove(a) },
                                colors = ButtonDefaults.buttonColors(containerColor = KristiTeal),
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Approve", color = Color(0xFF042F2E))
                            }
                            OutlinedButton(
                                onClick = { onReject(a.id) },
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Reject", color = KristiRed)
                            }
                        }
                    }
                }
            }
        }

        if (receipts.isNotEmpty()) {
            item {
                Spacer(Modifier.height(8.dp))
                Text("Recent Action Receipts", fontWeight = FontWeight.Bold, color = KristiInk)
            }
            items(receipts.take(10), key = { it.id }) { r ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = KristiSurface),
                    border = BorderStroke(1.dp, KristiBorder),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(r.action, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = KristiInk)
                            Text(r.target, fontSize = 11.sp, color = KristiMute)
                        }
                        Text(r.status.uppercase(), fontSize = 11.sp, color = KristiTeal, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun MemoryTab(
    ui: KristiUiState,
    onSearch: (String) -> Unit,
    onSaveMemory: (String, String) -> Unit,
    onDeleteMemory: (Long) -> Unit,
    onAddIntent: (String, String) -> Unit
) {
    var query by remember { mutableStateOf("") }
    var showAddDialog by remember { mutableStateOf(false) }
    var newTitle by remember { mutableStateOf("") }
    var newBody by remember { mutableStateOf("") }
    val displayList = ui.memorySearchResults ?: ui.state.memories

    Column(modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp)) {
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = query,
                onValueChange = {
                    query = it
                    if (it.isBlank()) onSearch("")
                },
                placeholder = { Text("Search Kristi FTS5 Memory...") },
                singleLine = true,
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(14.dp),
                trailingIcon = {
                    IconButton(onClick = { onSearch(query) }) {
                        Icon(Icons.Rounded.Search, contentDescription = "Search")
                    }
                }
            )
            Spacer(Modifier.width(8.dp))
            IconButton(
                onClick = { showAddDialog = true },
                modifier = Modifier.size(48.dp).clip(RoundedCornerShape(14.dp)).background(KristiRed)
            ) {
                Icon(Icons.Rounded.Add, contentDescription = "Add Memory", tint = Color.White)
            }
        }
        Spacer(Modifier.height(10.dp))

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = 16.dp)
        ) {
            items(displayList, key = { it.id }) { m ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = KristiSurface),
                    border = BorderStroke(1.dp, KristiBorder),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(m.title, fontWeight = FontWeight.SemiBold, color = KristiInk)
                            Spacer(Modifier.height(3.dp))
                            Text(m.body, fontSize = 13.sp, color = KristiMute)
                        }
                        IconButton(onClick = { onDeleteMemory(m.id) }) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = KristiMute)
                        }
                    }
                }
            }
        }
    }

    if (showAddDialog) {
        AlertDialog(
            onDismissRequest = { showAddDialog = false },
            title = { Text("Save to Kristi Memory") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = newTitle, onValueChange = { newTitle = it }, label = { Text("Title") }, singleLine = true)
                    OutlinedTextField(value = newBody, onValueChange = { newBody = it }, label = { Text("Fact / Rule") })
                }
            },
            confirmButton = {
                Button(onClick = {
                    onSaveMemory(newTitle, newBody)
                    newTitle = ""
                    newBody = ""
                    showAddDialog = false
                }) {
                    Text("Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { showAddDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun LiveVoiceOverlay(
    mode: VoiceMode,
    caption: String,
    rms: Float,
    voiceLang: String,
    onTapOrb: () -> Unit,
    onToggleLang: () -> Unit,
    onStop: () -> Unit,
    onClose: () -> Unit
) {
    val activeColor = when (mode) {
        VoiceMode.LISTENING -> KristiTeal
        VoiceMode.THINKING -> KristiAmber
        VoiceMode.SPEAKING -> KristiRed
        VoiceMode.IDLE -> KristiMute
    }
    val statusLabel = when (mode) {
        VoiceMode.LISTENING -> "LISTENING ($voiceLang)..."
        VoiceMode.THINKING -> "KRISTI SOCH RAHI HAI..."
        VoiceMode.SPEAKING -> "KRISTI BOL RAHI HAI..."
        VoiceMode.IDLE -> "TAP ORB TO SPEAK"
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(KristiBg.copy(alpha = 0.97f))
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(24.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            FilterChip(
                selected = true,
                onClick = onToggleLang,
                label = { Text(voiceLang) }
            )
            IconButton(onClick = onClose) {
                Icon(Icons.Rounded.Close, contentDescription = "Close Voice", tint = KristiInk)
            }
        }

        Column(
            modifier = Modifier.align(Alignment.Center),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                statusLabel,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.2.sp,
                color = activeColor
            )
            Spacer(Modifier.height(28.dp))
            PulsingOrb(
                sizeDp = 160,
                rms = if (mode == VoiceMode.LISTENING) rms else if (mode == VoiceMode.SPEAKING) 0.45f else 0.1f,
                activeColor = activeColor,
                onClick = onTapOrb
            )
            Spacer(Modifier.height(28.dp))
            Text(
                caption,
                fontSize = 18.sp,
                color = KristiInk,
                textAlign = TextAlign.Center,
                lineHeight = 26.sp,
                modifier = Modifier.padding(horizontal = 12.dp)
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth().align(Alignment.BottomCenter),
            horizontalArrangement = Arrangement.SpaceEvenly
        ) {
            OutlinedButton(onClick = onStop, shape = RoundedCornerShape(24.dp)) {
                Icon(Icons.Rounded.Stop, contentDescription = "Stop")
                Spacer(Modifier.width(6.dp))
                Text("Stop")
            }
            Button(
                onClick = onTapOrb,
                colors = ButtonDefaults.buttonColors(containerColor = KristiTeal),
                shape = RoundedCornerShape(24.dp)
            ) {
                Icon(Icons.Rounded.Mic, contentDescription = "Speak", tint = Color(0xFF042F2E))
                Spacer(Modifier.width(6.dp))
                Text("Speak", color = Color(0xFF042F2E))
            }
        }
    }
}

@Composable
private fun PulsingOrb(
    sizeDp: Int,
    rms: Float,
    activeColor: Color,
    onClick: () -> Unit
) {
    val inf = rememberInfiniteTransition(label = "orb")
    val basePulse by inf.animateFloat(
        initialValue = 0.96f,
        targetValue = 1.05f,
        animationSpec = infiniteRepeatable(tween(1400), RepeatMode.Reverse),
        label = "pulse"
    )
    val dynamicScale = basePulse + (rms * 0.22f)

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size((sizeDp + 24).dp)
            .clickable(onClick = onClick)
    ) {
        Box(
            modifier = Modifier
                .size(sizeDp.dp)
                .scale(dynamicScale)
                .clip(CircleShape)
                .background(
                    Brush.radialGradient(
                        listOf(activeColor.copy(alpha = 0.85f), KristiRed.copy(alpha = 0.65f), KristiSurfaceAlt)
                    )
                )
                .border(2.dp, activeColor, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                Icons.Rounded.GraphicEq,
                contentDescription = "Kristi Voice",
                tint = Color.White,
                modifier = Modifier.size((sizeDp / 3).dp)
            )
        }
    }
}
