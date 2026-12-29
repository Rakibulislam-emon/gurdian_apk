package com.guardian.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

private data class Guide(val brand: String, val steps: String)

private val GUIDES = listOf(
    Guide("Xiaomi / Redmi / POCO",
        "Settings → Apps → Manage apps → Notes → Battery saver → 'No restrictions'. " +
            "Then Security → Autostart → enable Notes. " +
            "Also lock the app in Recents so it is not cleared."),
    Guide("Samsung",
        "Settings → Applications → Notes → Battery → 'Unrestricted'. " +
            "Then Settings → Battery and device care → Battery → Background usage limits → " +
            "'Never sleeping apps' → add Notes."),
    Guide("Realme / OPPO",
        "Settings → Battery → Battery optimization → Notes → 'Don't optimize'. " +
            "Then Settings → Apps → Notes → Autostart = ON, " +
            "and 'Allow background activity' = ON."),
    Guide("vivo",
        "Settings → Battery → Background high power consumption → Notes → ON. " +
            "Then Task manager → lock Notes to keep it running."),
    Guide("OnePlus",
        "Settings → Apps → Notes → Battery usage → 'Don't optimize'. " +
            "Then Battery optimization → Notes → 'Not optimized'."),
    Guide("Other Android phones",
        "Settings → Apps → Notes → Battery → 'Unrestricted' / 'Don't optimize'. " +
            "Also disable 'Sleep standby' / 'Put to sleep' and enable 'Autostart' if present.")
)

@Composable
fun OemGuideScreen(brand: String, onBack: () -> Unit) {
    val normalized = brand.lowercase()
    val match = GUIDES.find { g ->
        g.brand.lowercase().split(" / ").any { normalized.contains(it.lowercase()) }
    } ?: GUIDES.last()

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text("Battery & background guide", fontWeight = FontWeight.Bold,
            color = Color.White, style = MaterialTheme.typography.titleMedium)
        Text("Detected: ${brand.ifBlank { "unknown" }}", color = Color(0xFF8B98AB),
            style = MaterialTheme.typography.bodySmall)
        Text(match.steps, color = Color.White, style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.height(6.dp))
        Text("These steps stop Android from killing background sync or blocking photo " +
                "requests while the screen is off. Do this once.",
            color = Color(0xFF8B98AB), style = MaterialTheme.typography.bodySmall)
        Button(onClick = onBack, modifier = Modifier.fillMaxWidth()) {
            Text("Back")
        }
    }
}
