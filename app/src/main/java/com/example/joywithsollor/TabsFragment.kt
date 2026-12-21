package com.example.joywithsollor

import android.content.pm.ActivityInfo
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import androidx.lifecycle.ViewModelProvider
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.floatingactionbutton.FloatingActionButton

class TabsFragment : Fragment() {

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, saved: Bundle?): View =
        inflater.inflate(R.layout.fragment_tabs, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        // Экран вкладок всегда строго портретный, даже если открыт из локального landscape-видео.
        requireActivity().requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT

        val vm = ViewModelProvider(requireActivity()).get(TabsViewModel::class.java)
        val list = view.findViewById<RecyclerView>(R.id.tabsRecyclerView)
        val add = view.findViewById<FloatingActionButton>(R.id.newTabButton)

        val adapter = TabsAdapter(
            onClick = { pos ->
                if (pos >= 0) {
                    // Сначала переключаем активную вкладку, потом закрываем табы:
                    // иначе popBackStack на миг показывает старый локальный landscape-фрагмент.
                    view.post {
                        vm.switchTab(pos)
                        parentFragmentManager.popBackStack()
                    }
                }
            },
            onClose = { pos -> if (pos >= 0) vm.closeTab(pos) }
        )
        list.layoutManager = LinearLayoutManager(requireContext())
        list.adapter = adapter

        val refresh: () -> Unit = {
            adapter.submit(vm.tabs.value.orEmpty(), vm.activeIndex.value ?: 0)
            buildFavorites(view, vm)
        }
        vm.tabs.observe(viewLifecycleOwner) { refresh() }
        vm.activeIndex.observe(viewLifecycleOwner) { refresh() }
        refresh()

        val filesBtn = view.findViewById<android.widget.ImageButton>(R.id.tabsFilesButton)
        val pickLocal = registerForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.OpenDocument()
        ) { uri ->
            if (uri != null) {
                try {
                    requireContext().contentResolver.takePersistableUriPermission(
                        uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (e: Throwable) {}
                val name = LocalPlayerFragment.displayName(requireContext(), uri)
                val act = requireActivity() as? MainActivity
                if (act != null) vm.createLocalTab(uri.toString(), name, act.runtime)
                parentFragmentManager.popBackStack()
            }
        }
        filesBtn.setOnClickListener { pickLocal.launch(arrayOf("video/*")) }

        add.setOnClickListener {
            (requireActivity() as? MainActivity)?.createNewTab()
            parentFragmentManager.popBackStack()
        }

        view.findViewById<android.widget.ImageButton>(R.id.extensionsButton).setOnClickListener {
            parentFragmentManager.beginTransaction()
                .replace(R.id.fragmentContainer, ExtensionsFragment())
                .addToBackStack(null)
                .commit()
        }
    }

    /** Ряд избранных вверху: круглые иконки, тап — открыть сайт в новой вкладке. */
    private fun buildFavorites(root: View, vm: TabsViewModel) {
        val row = root.findViewById<android.widget.LinearLayout>(R.id.favRow) ?: return
        val scroll = root.findViewById<android.view.View>(R.id.favRowScroll)
        val favs = Favorites.all(requireContext())
        SLog.d("Sollor", "FAVROW count=" + favs.size)
        row.removeAllViews()
        if (favs.isEmpty()) { scroll?.visibility = android.view.View.GONE; return }
        scroll?.visibility = android.view.View.VISIBLE
        val d = resources.displayMetrics.density
        val size = (44 * d).toInt()
        favs.forEach { fav ->
            val iv = android.widget.ImageView(requireContext()).apply {
                layoutParams = android.widget.LinearLayout.LayoutParams(size, size).apply {
                    marginEnd = (8 * d).toInt()
                }
                scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                outlineProvider = object : android.view.ViewOutlineProvider() {
                    override fun getOutline(v: android.view.View, o: android.graphics.Outline) {
                        o.setOval(0, 0, v.width, v.height)
                    }
                }
                clipToOutline = true
            }
            Favicons.load(requireContext(), fav.url, iv, fav.title)
            iv.setOnClickListener {
                SLog.d("Sollor", "FAVCLICK url=" + fav.url)
                val act = requireActivity() as? MainActivity ?: return@setOnClickListener
                // создаём вкладку и сразу возвращаемся: MainFragment при возврате
                // сам привяжет новую активную вкладку
                parentFragmentManager.popBackStack()
                android.os.Handler(android.os.Looper.getMainLooper()).post {
                    act.showBrowserNow()
                    vm.createTab(fav.url, act.runtime)
                }
            }
            row.addView(iv)
        }
    }
}
