package com.noteku.app

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "NativePrint")
class NativePrintPlugin : Plugin() {

    private var printWebView: WebView? = null

    @PluginMethod
    fun printHtml(call: PluginCall) {
        val html = call.getString("html") ?: ""
        val title = call.getString("title") ?: "Noteku"
        val act = activity
        if (act == null) {
            call.reject("Activity tidak tersedia")
            return
        }
        // WebView harus dibuat di UI thread.
        act.runOnUiThread {
            try {
                val webView = WebView(act)
                printWebView = webView
                webView.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        try {
                            val printManager = act.getSystemService(Context.PRINT_SERVICE) as PrintManager
                            val printAdapter = view.createPrintDocumentAdapter(title)
                            printManager.print(title, printAdapter, PrintAttributes.Builder().build())
                            val result = JSObject()
                            result.put("ok", true)
                            call.resolve(result)
                        } catch (e: Exception) {
                            call.reject(e.message ?: "gagal mencetak")
                        }
                    }
                }
                webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
            } catch (e: Exception) {
                call.reject(e.message ?: "gagal mencetak")
            }
        }
    }
}
