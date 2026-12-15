package com.example.joywithsollor

import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import androidx.lifecycle.ViewModel
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoSession

class TabsViewModel : ViewModel() {

    private val _tabs = MutableLiveData<List<Tab>>(emptyList())
    val tabs: LiveData<List<Tab>> = _tabs

    private val _activeIndex = MutableLiveData(0)
    val activeIndex: LiveData<Int> = _activeIndex

    private val _closeTick = MutableLiveData(0)
    val closeTick: LiveData<Int> = _closeTick

    private var nextId = 1L

    /** Адрес новой вкладки (меняется командой plllay://set). */
    var newTabUrl: String = NEW_TAB_URL

    companion object {
        const val HOME_URL = "https://cntrl.digital/plllay-app-v1-4-0"
        private const val NEW_TAB_URL = "https://google.com"
    }

    fun initFirstTab(runtime: GeckoRuntime) {
        if (_tabs.value.isNullOrEmpty()) createTab(HOME_URL, runtime)
    }

    /** Локальный файл как вкладка: сессия пустая, видео откроет плеер. */
    fun createLocalTab(uri: String, name: String, runtime: GeckoRuntime) {
        val session = GeckoSession()
        session.open(runtime)
        val tab = Tab(
            id = nextId++, session = session, title = name, url = uri,
            isLocal = true, localUri = uri
        )
        val list = _tabs.value.orEmpty().toMutableList()
        list.add(tab)
        _tabs.value = list
        _activeIndex.value = list.size - 1
        SLog.d("Sollor", "LOCAL_TAB id=" + tab.id + " uri=" + uri + " name=" + name)
    }

    fun createTab(url: String? = null, runtime: GeckoRuntime) {
        val session = GeckoSession()
        session.open(runtime)
        val target = url ?: newTabUrl
        val tab = Tab(id = nextId++, session = session, title = "New Tab", url = target)
        val list = _tabs.value.orEmpty().toMutableList()
        list.add(tab)
        _tabs.value = list
        _activeIndex.value = list.size - 1
        SLog.d("Sollor", "TAB_CREATE id=" + tab.id + " url=" + target +
                " active=" + _activeIndex.value + " total=" + list.size)
        session.loadUri(target)
    }

    /** Добавить вкладку с уже созданной сессией (Gecko сам загрузит адрес). */
    fun addTabWithSession(session: GeckoSession, url: String) {
        val tab = Tab(id = nextId++, session = session, title = "New Tab", url = url)
        val list = _tabs.value.orEmpty().toMutableList()
        list.add(tab)
        _tabs.value = list
        _activeIndex.value = list.size - 1
        SLog.d("Sollor", "TAB_CREATE id=" + tab.id + " url=" + url +
                " active=" + _activeIndex.value + " total=" + list.size + " (new session)")
    }

    /** Полностью пересоздать сессию вкладки: помогает, когда страница «умерла». */
    fun recreateTab(index: Int, runtime: GeckoRuntime): Boolean {
        val list = _tabs.value.orEmpty().toMutableList()
        val old = list.getOrNull(index) ?: return false
        val url = old.url
        GeckoSessionHelper.forget(old.session)
        runCatching { old.session.close() }
        val session = GeckoSession()
        session.open(runtime)
        list[index] = old.copy(session = session)
        _tabs.value = list
        _activeIndex.value = index
        session.loadUri(if (url.isBlank() || url == "about:blank") newTabUrl else url)
        SLog.d("Sollor", "TAB_RECREATE id=" + old.id + " url=" + url)
        return true
    }

    fun switchTab(index: Int) {
        if (index < 0 || index >= (_tabs.value?.size ?: 0)) return
        _activeIndex.value = index
    }

    fun closeTab(index: Int) {
        val list = _tabs.value.orEmpty().toMutableList()
        if (index < 0 || index >= list.size) return

        val activeBefore = _activeIndex.value ?: 0
        val removed = list.removeAt(index)
        GeckoSessionHelper.forget(removed.session)
        removed.session.close()
        _tabs.value = list

        if (list.isEmpty()) {
            onTabsEmpty?.invoke()
            _closeTick.value = (_closeTick.value ?: 0) + 1
            return
        }

        _activeIndex.value = when {
            activeBefore > index -> activeBefore - 1
            activeBefore == index && index < list.size -> index
            activeBefore == index -> list.size - 1
            else -> activeBefore
        }
        _closeTick.value = (_closeTick.value ?: 0) + 1
    }

    var onTabsEmpty: (() -> Unit)? = null

    fun updateTabInfo(index: Int, title: String?, url: String?) {
        val list = _tabs.value.orEmpty().toMutableList()
        if (index < 0 || index >= list.size) return
        val old = list[index]
        list[index] = old.copy(title = title ?: old.title, url = url ?: old.url)
        _tabs.value = list
    }

    fun getActiveTab(): Tab? {
        val list = _tabs.value ?: return null
        val i = _activeIndex.value ?: 0
        return if (i in list.indices) list[i] else null
    }
}
