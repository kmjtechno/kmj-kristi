package com.kmjtechno.kristi.ui

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kmjtechno.kristi.ui.theme.KmjBorderStrong
import com.kmjtechno.kristi.ui.theme.KmjHeaderBg
import com.kmjtechno.kristi.ui.theme.KmjInk
import com.kmjtechno.kristi.ui.theme.KmjMuteLight
import com.kmjtechno.kristi.ui.theme.KmjRed

// Exact official KMJ TECHNO locked brand icon PNG (from kmj-main-platform/apps/platform/public/favicon.svg)
private const val OFFICIAL_KMJ_ICON_B64 =
    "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"

@Composable
fun rememberOfficialKmjIcon(): ImageBitmap? {
    return remember {
        runCatching {
            val bytes = Base64.decode(OFFICIAL_KMJ_ICON_B64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        }.getOrNull()
    }
}

@Composable
fun OfficialKmjIcon(size: Dp = 36.dp) {
    val bmp = rememberOfficialKmjIcon()
    Box(
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(8.dp))
            .background(KmjHeaderBg)
            .border(1.dp, KmjBorderStrong, RoundedCornerShape(8.dp)),
        contentAlignment = Alignment.Center
    ) {
        if (bmp != null) {
            Image(
                bitmap = bmp,
                contentDescription = "KMJ TECHNO Official Logo",
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(size - 4.dp)
            )
        }
    }
}

// Locked Top-Left KMJ TECHNO Header Brand Lockup (matches kmjtechno.com THEME_LOCK.md)
@Composable
fun OfficialKmjHeaderLockup(subtitle: String = "INNOVATE | BUILD | SCALE") {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        OfficialKmjIcon(size = 38.dp)
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(color = KmjRed, fontWeight = FontWeight.ExtraBold)) {
                        append("KMJ ")
                    }
                    withStyle(SpanStyle(color = KmjInk, fontWeight = FontWeight.ExtraBold)) {
                        append("TECHNO")
                    }
                },
                fontSize = 15.sp,
                letterSpacing = 0.6.sp
            )
            Text(
                text = subtitle,
                color = KmjMuteLight,
                fontSize = 9.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 1.2.sp
            )
        }
    }
}
