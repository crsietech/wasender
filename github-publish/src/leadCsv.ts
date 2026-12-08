const columns = [
  ['Business Name', 'name'], ['Phone', 'phone'], ['Email', 'email'],
  ['Category', 'category'], ['Source', 'source'], ['Status', 'status'],
  ['City', 'city'], ['Address', 'address'], ['Website', 'website'],
] as const
const followUpColumns = [
  ['Follow-up status', 'follow_up_status'], ['Follow-up date', 'follow_up_date'], ['Notes', 'notes'],
] as const

export function csvCell(value: string, preservePhone = false) {
  // Quoting alone does not stop spreadsheet formula evaluation or numeric conversion.
  const asText = /^[\s]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) || (preservePhone && /^\s*0\d/.test(value))
  return `"${(asText ? "'" + value : value).replace(/"/g, '""')}"`
}

export function downloadLeadCsv(leads: Lead[], filename: string) {
  if (!leads.length) return
  const includeAttribution = leads.some(lead => lead.source === 'OpenStreetMap')
  const exportColumns = leads.some(lead => lead.follow_up_status) ? [...columns, ...followUpColumns] : columns
  const header: string[] = exportColumns.map(([label]) => label)
  if (includeAttribution) header.push('Attribution')
  const rows = leads.map(lead => {
    const cells = exportColumns.map(([, field]) => {
      const value = field === 'name' ? lead.business || lead.name : lead[field]
      if (field === 'phone' && (value ?? '').replace(/\D/g, '').length < 7) return csvCell('')
      return csvCell(value ?? '', field === 'phone')
    })
    if (includeAttribution) {
      cells.push(csvCell(lead.source === 'OpenStreetMap'
        ? '© OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright)'
        : ''))
    }
    return cells.join(',')
  })
  downloadCsv([header.join(','), ...rows].join('\r\n'), `${filename}_${Date.now()}.csv`)
}

export function downloadCsv(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
