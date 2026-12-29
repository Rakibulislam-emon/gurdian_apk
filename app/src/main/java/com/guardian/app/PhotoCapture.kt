package com.guardian.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.Log
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.ByteArrayOutputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class PhotoResult(
    val data: String,      // base64 of the compressed full image
    val thumb: String,     // base64 of the small thumbnail
    val width: Int,
    val height: Int,
    val bytes: Int,
)

object PhotoCapture {
    private const val TAG = "PhotoCapture"
    private const val MAX_BYTES = 120 * 1024
    private const val FULL_EDGE = 1080
    private const val THUMB_EDGE = 320
    private const val CAPTURE_TIMEOUT_MS = 25_000L

    // CameraX binds one session at a time; two overlapping requests produced
    // "No supported surface combination is found" on a real device test.
    private val mutex = Mutex()

    suspend fun take(context: Context, owner: LifecycleOwner, facing: String): PhotoResult =
        mutex.withLock { capture(context, owner, facing) }

    private suspend fun capture(context: Context, owner: LifecycleOwner, facing: String): PhotoResult {
        Log.d(TAG, "take: starting, facing=$facing")
        val executor: ExecutorService = Executors.newSingleThreadExecutor()
        val cameraProvider = ProcessCameraProvider.getInstance(context).get()
        Log.d(TAG, "take: provider ready, cameras=${cameraProvider.availableCameraInfos.size}")
        // A Service has no associated display; rotation is corrected from EXIF
        // by the console, so a fixed target rotation is fine here.
        val useCase = ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
            .setTargetRotation(android.view.Surface.ROTATION_0)
            .build()

        try {
            val selector = if (facing == "front") CameraSelector.DEFAULT_FRONT_CAMERA
            else CameraSelector.DEFAULT_BACK_CAMERA
            cameraProvider.bindToLifecycle(owner, selector, useCase)

            val image = kotlinx.coroutines.withTimeout(CAPTURE_TIMEOUT_MS) {
                suspendCancellableCoroutine<ImageProxy> { cont ->
                    useCase.takePicture(executor, object : ImageCapture.OnImageCapturedCallback() {
                        override fun onCaptureSuccess(proxy: ImageProxy) { cont.resume(proxy) }
                        override fun onError(exc: ImageCaptureException) {
                            if (cont.isActive) cont.resumeWithException(exc)
                        }
                    })
                    cont.invokeOnCancellation { /* no direct cancel; short-lived */ }
                }
            }

            try {
                return encode(image)
            } finally {
                image.close()
            }
        } finally {
            cameraProvider.unbindAll()
            executor.shutdown()
        }
    }

    private fun encode(image: ImageProxy): PhotoResult {
        val yuv = image.toBitmap()
        val full = scaleToEdge(yuv, FULL_EDGE)
        val jpeg = compressUnder(full, MAX_BYTES)
        val thumb = compressUnder(scaleToEdge(yuv, THUMB_EDGE), 24 * 1024)
        return PhotoResult(
            data = Base64.encodeToString(jpeg, Base64.NO_WRAP),
            thumb = Base64.encodeToString(thumb, Base64.NO_WRAP),
            width = full.width,
            height = full.height,
            bytes = jpeg.size,
        )
    }

    private fun ImageProxy.toBitmap(): Bitmap {
        val plane = planes[0]
        val buffer = plane.buffer
        val bytes = ByteArray(buffer.remaining())
        buffer.get(bytes)
        Log.d(TAG, "decode: format=${format} planes=${planes.size} jpegBytes=${bytes.size}")
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        buffer.rewind()
        return bitmap ?: error("Could not decode captured image (format=$format bytes=${bytes.size})")
    }

    private fun scaleToEdge(source: Bitmap, edge: Int): Bitmap {
        val ratio = minOf(1f, edge.toFloat() / maxOf(source.width, source.height))
        if (ratio >= 1f) return source
        return Bitmap.createScaledBitmap(
            source,
            (source.width * ratio).toInt(),
            (source.height * ratio).toInt(),
            true
        )
    }

    private fun compressUnder(bitmap: Bitmap, maxBytes: Int): ByteArray {
        var quality = 82
        var out = ByteArrayOutputStream()
        while (quality >= 30) {
            out.reset()
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
            if (out.size() <= maxBytes) return out.toByteArray()
            quality -= 8
        }
        // Last resort: shrink by half and try once more.
        val smaller = Bitmap.createScaledBitmap(bitmap, bitmap.width / 2, bitmap.height / 2, true)
        out.reset()
        smaller.compress(Bitmap.CompressFormat.JPEG, 55, out)
        return out.toByteArray()
    }
}
