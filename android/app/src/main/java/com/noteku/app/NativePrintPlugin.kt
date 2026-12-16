package com.noteku.app

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "NativePrint")
class NativePrintPlugin : Plugin() {

    @PluginMethod
    fun printHtml(call: PluginCall) {
        val html = call.getString("html") ?: ""
        val title = call.getString("title") ?: "Noteku"
        try {
            val webView = WebView(context)
            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
            val printManager = context.getSystemService(Context.PRINT_SERVICE) as PrintManager
            val jobName = title
            val printAdapter = webView.createPrintDocumentAdapter(jobName)
            printManager.print(jobName, printAdapter, PrintAttributes.Builder().build())
            val result = JSObject()
            result.put("ok", true)
            call.resolve(result)
        } catch (e: Exception) {
            call.reject(e.message ?: "gagal mencetak")
        }
    }
}
