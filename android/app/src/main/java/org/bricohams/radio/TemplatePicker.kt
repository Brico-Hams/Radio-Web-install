package org.bricohams.radio

import android.app.Activity
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import java.io.IOException

/** Country, zone and extras of the bundled channel templates, for a dialog of another channel screen. */
class TemplatePicker(private val activity: Activity) {
    private fun asset(name: String) =
        activity.assets.open("channel-templates/$name").use { String(it.readBytes(), Charsets.UTF_8) }
    // Airports and coverage exist only for some countries.
    private fun assetOrNull(name: String) = try { asset(name) } catch (_: IOException) { null }
    private val countries = ChannelTemplates.available(ChannelTemplates.coverage(assetOrNull("coverage.json")),
        ChannelTemplates.availability(assetOrNull("availability.json")))
    private lateinit var dataset: ChannelTemplates.Dataset
    private var regions = listOf<ChannelTemplates.Region>()
    private val airports = CheckBox(activity).apply { setText(R.string.template_airports) }
    private val pmr = CheckBox(activity).apply { setText(R.string.template_pmr) }
    val view = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    private val country = spinner(R.string.template_country, countries.map { "${it.code} - ${it.displayName(activity.resources.configuration.locales[0])}" })
    private val region = spinner(R.string.rt950_zp_region, emptyList())

    init {
        view.addView(airports); view.addView(pmr)
        country.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) = load()
            override fun onNothingSelected(parent: AdapterView<*>?) = Unit
        }
        load()
    }

    private fun adapter(items: List<String>) = ArrayAdapter(activity, android.R.layout.simple_spinner_dropdown_item, items)

    private fun spinner(label: Int, items: List<String>): Spinner {
        view.addView(TextView(activity).apply { setText(label) })
        return Spinner(activity).apply { adapter = adapter(items); contentDescription = activity.getString(label) }.also(view::addView)
    }

    private fun load() {
        val selected = countries[country.selectedItemPosition.coerceAtLeast(0)]
        dataset = ChannelTemplates.dataset(selected, assetOrNull("${selected.code}.json"), assetOrNull("${selected.code}-airports.json"),
            if (selected.code == "ES") assetOrNull("ES-airband-guide.json") else null)
        regions = dataset.regions.sortedBy { it.name }
        region.adapter = adapter(listOf(activity.getString(R.string.template_all_zones)) + regions.map { it.name })
        pmr.visibility = if (selected.pmr) View.VISIBLE else View.GONE
        if (!selected.pmr) pmr.isChecked = false
    }

    /** Channels of the current choice that fit [profileId]; the plan also tells how many were left out. */
    fun plan(profileId: String): ChannelTemplates.ZonePlan {
        val channels = ChannelTemplates.select(dataset, regions.getOrNull(region.selectedItemPosition - 1)?.id ?: "",
            airports.isChecked, pmr.isChecked, false)
        return ChannelTemplates.zonePlan(ChannelTemplates.profiles(asset("profiles.json")).first { it.id == profileId }, channels)
    }
}
