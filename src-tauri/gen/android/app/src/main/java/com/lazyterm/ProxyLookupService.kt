package com.lazyterm

import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.DeadObjectException
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.Process
import app.tauri.plugin.Invoke
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.URI
import java.util.Collections
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.FutureTask
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

// ServiceConnection, timeout and reply all run on the main looper. Only the
// first completion can take the Invoke, including when binding itself stalls.
private const val CANCEL_LOOKUP = 1
private const val WORKERS = 4

internal class ProxyLookup(
  private val context: Context,
  private var pending: Invoke?,
  private val id: String,
  private val onFinished: () -> Unit,
) : ServiceConnection {
  private val main = Handler(Looper.getMainLooper())
  private val deadline = Runnable { finish(null, timedOut = true) }
  private lateinit var url: String
  private var bound = false
  private var remote: Messenger? = null

  fun start(args: ProxySelectionArgs) {
    url = args.url
    main.postDelayed(deadline, if (args.download) 30_000L else 5_000L)
    val intent = Intent(context, ProxyLookupService::class.java)
      .putExtra("clientPid", Process.myPid())
    bound = try {
      context.bindService(intent, this, Context.BIND_AUTO_CREATE)
    } catch (_: Exception) {
      false
    }
    if (!bound) finish(null)
  }

  override fun onServiceConnected(name: ComponentName, service: IBinder) {
    if (pending == null) return
    val message = Message.obtain().apply {
      data = Bundle().apply {
        putString("id", id)
        putString("url", url)
      }
      replyTo = Messenger(Handler(Looper.getMainLooper()) { reply ->
        finish(reply.data)
        true
      })
    }
    try {
      remote = Messenger(service)
      remote?.send(message)
    } catch (_: DeadObjectException) {
      remote = null
    } catch (_: Exception) {
      finish(null)
    }
  }

  // A bound client reconnects after the worker process is retired. Reuse the
  // same ID and deadline. A timed-out or canceled lookup has already unbound.
  override fun onServiceDisconnected(name: ComponentName) { remote = null }
  override fun onBindingDied(name: ComponentName) = finish(null)
  override fun onNullBinding(name: ComponentName) = finish(null)

  fun cancel() = finish(null)

  private fun finish(result: Bundle?, timedOut: Boolean = false) {
    val invoke = pending ?: return
    pending = null
    onFinished()
    main.removeCallbacks(deadline)
    if (result == null) {
      try {
        remote?.send(Message.obtain().apply {
          what = CANCEL_LOOKUP
          data = Bundle().apply { putString("id", id) }
        })
      } catch (_: android.os.RemoteException) {
        // Disconnection also ends the client's wait.
      }
    }
    remote = null
    if (bound) {
      try {
        context.unbindService(this)
      } catch (_: IllegalArgumentException) {
        // A dead service may already have been detached.
      }
    }
    when (val kind = result?.getString("kind")) {
      "direct" -> invoke.resolveObject(mapOf("mode" to "direct"))
      "socks5", "http" -> invoke.resolveObject(mapOf(
        "mode" to "proxy", "kind" to kind, "host" to result.getString("host"),
        "port" to result.getInt("port"),
      ))
      else -> if (timedOut) {
        invoke.reject("System proxy lookup timed out", "APP_REQUEST_TIMEOUT")
      } else {
        invoke.reject("System proxy selection failed")
      }
    }
  }
}

// Android PAC may block in Binder even after Thread.interrupt(). Keep this
// non-exported service in its own process, with no WebView or SSH sessions.
class ProxyLookupService : Service() {
  private var clientPid = 0
  private val running = Collections.synchronizedSet(mutableSetOf<String>())
  private val jobs = ConcurrentHashMap<String, FutureTask<Unit>>()
  // Rust admits four live lookups. Even if all workers are still in Binder,
  // the whole live set fits in the queue and retains its original deadlines.
  private val workers = ThreadPoolExecutor(
    WORKERS, WORKERS, 0L, TimeUnit.SECONDS, ArrayBlockingQueue(WORKERS)
  )
  private val requests = Messenger(Handler(Looper.getMainLooper()) { message ->
    val id = message.data.getString("id") ?: return@Handler true
    if (message.what == CANCEL_LOOKUP) {
      jobs.remove(id)?.let { job ->
        job.cancel(true)
        workers.remove(job)
      }
      // If every worker is stuck in a canceled call, no live job is executing.
      // Retire this process even if queued clients keep the service bound.
      synchronized(running) {
        if (running.size == WORKERS && running.none { jobs.containsKey(it) }) retire()
      }
      return@Handler true
    }
    val reply = message.replyTo ?: return@Handler true
    val url = message.data.getString("url") ?: return@Handler true
    val job = FutureTask<Unit> {
      running.add(id)
      val result = try {
        if (!jobs.containsKey(id)) return@FutureTask
        select(url)
      } catch (_: Exception) {
        Bundle()
      } finally {
        running.remove(id)
      }
      if (jobs.remove(id) != null) respond(reply, result)
    }
    jobs[id] = job
    try {
      workers.execute(job)
    } catch (_: RejectedExecutionException) {
      jobs.remove(id)
      respond(reply, Bundle())
    }
    true
  })

  override fun onBind(intent: Intent): IBinder {
    clientPid = intent.getIntExtra("clientPid", 0)
    return requests.binder
  }

  override fun onDestroy() {
    workers.shutdownNow()
    super.onDestroy()
    // Android calls this only after the last client unbinds. If a lookup
    // outlived all clients, retire only this dedicated worker process.
    if (running.isNotEmpty()) retire()
  }

  private fun retire() {
    if (clientPid > 0 && clientPid != Process.myPid()) Process.killProcess(Process.myPid())
  }

  private fun respond(reply: Messenger, result: Bundle) {
    try {
      reply.send(Message.obtain().apply { data = result })
    } catch (_: android.os.RemoteException) {
      // The requester already left.
    }
  }

  private fun select(url: String): Bundle {
    val proxy = ProxySelector.getDefault()?.select(URI(url))?.firstOrNull()
      ?: error("No system proxy decision")
    return Bundle().apply {
      if (proxy.type() == Proxy.Type.DIRECT) {
        putString("kind", "direct")
      } else {
        val endpoint = proxy.address() as InetSocketAddress
        putString("kind", when (proxy.type()) {
          Proxy.Type.HTTP -> "http"
          Proxy.Type.SOCKS -> "socks5"
          else -> error("Unsupported system proxy")
        })
        putString("host", endpoint.hostString)
        putInt("port", endpoint.port)
      }
    }
  }
}
