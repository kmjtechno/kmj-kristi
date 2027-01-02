package com.kmjtechno.kristi

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import com.kmjtechno.kristi.data.KristiPermissions
import com.kmjtechno.kristi.ui.KristiApp
import com.kmjtechno.kristi.ui.KristiViewModel
import com.kmjtechno.kristi.ui.theme.KristiTheme

class MainActivity : ComponentActivity() {
    private val vm: KristiViewModel by viewModels()
    private var pendingMicAction: (() -> Unit)? = null

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        vm.refreshPermissions()
        if (granted) {
            pendingMicAction?.invoke()
        }
        pendingMicAction = null
    }

    private val multiPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        vm.refreshPermissions()
    }

    private fun requestMissingRuntimePermissions() {
        val missing = KristiPermissions.requiredRuntimePermissions().filter { perm ->
            ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            multiPermissionLauncher.launch(missing.toTypedArray())
        } else {
            vm.refreshPermissions()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        vm.refreshPermissions()
        requestMissingRuntimePermissions()

        setContent {
            val uiState by vm.state.collectAsState()
            LaunchedEffect(uiState.jarvisLiveMode) {
                if (uiState.jarvisLiveMode) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            }

            KristiTheme {
                KristiApp(
                    vm = vm,
                    onRequestMicPermission = { action ->
                        val hasMic = ContextCompat.checkSelfPermission(
                            this,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                        if (hasMic) {
                            action()
                        } else {
                            pendingMicAction = action
                            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                        }
                    },
                    onRequestAllPermissions = {
                        requestMissingRuntimePermissions()
                    },
                    onOpenBatterySettings = {
                        KristiPermissions.openBatteryOptimizationSettings(this)
                    },
                    onOpenInstallSettings = {
                        KristiPermissions.openInstallPackagesSettings(this)
                    },
                    onOpenAppSettings = {
                        KristiPermissions.openAppDetailsSettings(this)
                    }
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        vm.refreshPermissions()
    }
}
