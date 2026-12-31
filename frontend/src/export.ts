import type { Asset } from '../../shared/domain'
export function download(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}
export function csv(name: string, table: string[][]) {
  const content = table
    .map((row) =>
      row
        .map(
          (s) =>
            '"' +
            String(s ?? '')
              .replace(/^[\s]*[=+@-]/, (m) => "'" + m)
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff' + content], { type: 'text/csv;charset=utf-8' }))
  download(url, name + '.csv')
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export async function pdf(name: string, table: string[][], summary = '') {
  const { jsPDF } = await import('jspdf'),
    { autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF({ orientation: 'landscape' })
  doc
    .setTextColor('#075e53')
    .setFontSize(17)
    .text('AquaLog AI   /   ' + name, 14, 17)
  doc.setFontSize(10)
let y=26
for(const line of doc.splitTextToSize(summary,265) as string[]){if(y>188){doc.addPage();y=16}doc.text(line,14,y);y+=5}
  autoTable(doc, {
    head: [table[0]],
    body: table.slice(1),
    startY:y+5,
    headStyles: { fillColor: '#0f766e' },
  })
  doc.save(name + '.pdf')
}
export async function labels(assets: Asset[], base: string, demo: boolean) {
  const { jsPDF } = await import('jspdf'),
    qr = await import('qrcode')
  const doc = new jsPDF()
  for (const [i, a] of assets.entries()) {
    if (i && i % 8 === 0) doc.addPage()
    const x = 10 + 95 * (i % 2),
      y = 10 + 68 * Math.floor((i % 8) / 2)
    doc.setFontSize(12).text((demo ? 'DEMO  ' : 'AquaLog  ') + a.code, x, y + 6)
    doc.addImage(await qr.toDataURL(base + '/assets/' + a.code), 'PNG', x, y + 8, 42, 42)
    doc.setFontSize(10).text(a.name, x, y + 54, { maxWidth: 90 })
  }
  doc.save('Asset labels.pdf')
}
