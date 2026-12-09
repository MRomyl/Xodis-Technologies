import PDFDocument from 'pdfkit'
import type { Response } from 'express'
import type { Quote } from './pricing.js'

const dollars=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100)
export function sendDocument(res:Response,kind:'Quote'|'Invoice',quote:Quote,reference:string) {
  res.set({'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="xodis-'+kind.toLowerCase()+'.pdf"'})
  const pdf=new PDFDocument({margin:48,info:{Title:'Xodis '+kind}})
  pdf.on('error',error=>res.destroy(error))
  pdf.pipe(res)
  pdf.fontSize(23).fillColor('#113358').text('Xodis Technologies')
  pdf.moveDown(.4).fontSize(16).fillColor('#101820').text(kind+' · Test / estimate')
  pdf.fontSize(10).text(reference).moveDown()
  pdf.text(kind==='Invoice'?'Test transaction record. No real payment was taken.':'Estimate subject to supplier availability and pricing confirmation.').moveDown()
  for(const line of quote.lines) pdf.text(line.name+' × '+line.quantity+'  —  '+(line.offer?dollars(line.amount):'Unpriced'))
  pdf.moveDown()
  if(quote.bundle) pdf.text('Combined supplier purchase: '+quote.bundle.label+' at '+quote.bundle.location)
  for(const [name,value] of [['Components',quote.merchandise],['Assembly',quote.assembly],['Shipping',quote.shipping],['Discount',-quote.discount],['Estimated tax',quote.tax]] as const) {
    pdf.text(name+'  '+dollars(value))
  }
  pdf.moveDown(.5).fontSize(15).text('Total  '+dollars(quote.total))
  pdf.end()
}
