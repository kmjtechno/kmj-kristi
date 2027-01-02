package com.kmjtechno.kristi.ui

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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kmjtechno.kristi.R
import com.kmjtechno.kristi.ui.theme.KmjBorderStrong
import com.kmjtechno.kristi.ui.theme.KmjHeaderBg
import com.kmjtechno.kristi.ui.theme.KmjInk
import com.kmjtechno.kristi.ui.theme.KmjMuteLight
import com.kmjtechno.kristi.ui.theme.KmjRed

// Uses the crisp 512x512 official locked KMJ TECHNO icon generated from assets/kmj-app-icon.png
@Composable
fun OfficialKmjIcon(size: Dp = 36.dp) {
    Box(
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(8.dp))
            .background(KmjHeaderBg)
            .border(1.dp, KmjBorderStrong, RoundedCornerShape(8.dp)),
        contentAlignment = Alignment.Center
    ) {
        Image(
            painter = painterResource(id = R.drawable.kmj_official_icon),
            contentDescription = "KMJ TECHNO Official Logo",
            contentScale = ContentScale.Fit,
            modifier = Modifier.size(size - 2.dp)
        )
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
