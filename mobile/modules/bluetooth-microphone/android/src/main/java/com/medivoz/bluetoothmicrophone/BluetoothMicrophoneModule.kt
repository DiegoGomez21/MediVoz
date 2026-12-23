package com.medivoz.bluetoothmicrophone

import android.content.Context
import android.content.IntentFilter
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

private const val CONNECT_TIMEOUT_MS = 3000L
private const val POLL_MS = 50L

/**
 * Turns the microphone of a Bluetooth headset on and off.
 * expo-audio's `setInput` cannot do it: it gives Android 12+ the input device, and
 * `setCommunicationDevice` only accepts the output side of the headset.
 */
@Suppress("DEPRECATION")
class BluetoothMicrophoneModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "The app is closing" }
  private val audio: AudioManager
    get() = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var isOn = false

  override fun definition() = ModuleDefinition {
    Name("BluetoothMicrophone")

    // False when no headset is connected or it does not answer: the phone's microphone stays in use.
    AsyncFunction("start") Coroutine { ->
      val headset = findHeadset() ?: return@Coroutine false
      isOn = true
      audio.mode = AudioManager.MODE_IN_COMMUNICATION
      val connected = try {
        connect(headset)
      } catch (error: Throwable) {
        stop()
        throw error
      }
      if (!connected) {
        stop()
      }
      connected
    }

    Function("stop") { stop() }

    OnDestroy { runCatching { stop() } }
  }

  private fun findHeadset(): AudioDeviceInfo? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      audio.availableCommunicationDevices.firstOrNull {
        it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || it.type == AudioDeviceInfo.TYPE_BLE_HEADSET
      }
    } else {
      audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }
    }

  private suspend fun connect(headset: AudioDeviceInfo): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      if (!audio.setCommunicationDevice(headset)) {
        return false
      }
      if (headset.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
        waitForSound()
      }
      // Some phones never announce the link, so the selected device decides.
      return audio.communicationDevice?.id == headset.id
    }
    audio.startBluetoothSco()
    audio.isBluetoothScoOn = true
    return waitForSound()
  }

  // The headset takes about a second to open its microphone; recording before that loses the first words.
  private suspend fun waitForSound(): Boolean =
    withTimeoutOrNull(CONNECT_TIMEOUT_MS) {
      while (!isSoundLinkOpen()) {
        delay(POLL_MS)
      }
      true
    } ?: false

  private fun isSoundLinkOpen(): Boolean {
    // The broadcast is sticky: a null receiver reads its last value.
    val state = context.registerReceiver(null, IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED))
    return state?.getIntExtra(AudioManager.EXTRA_SCO_AUDIO_STATE, -1) == AudioManager.SCO_AUDIO_STATE_CONNECTED
  }

  private fun stop() {
    if (!isOn) {
      return
    }
    isOn = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      audio.clearCommunicationDevice()
    } else {
      audio.isBluetoothScoOn = false
      audio.stopBluetoothSco()
    }
    audio.mode = AudioManager.MODE_NORMAL
  }
}
