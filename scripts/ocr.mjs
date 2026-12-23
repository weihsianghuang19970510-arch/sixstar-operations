import {copyFileSync,mkdirSync,readdirSync} from 'node:fs'
const out='dist/ocr/'
mkdirSync(out,{recursive:true})
copyFileSync('node_modules/tesseract.js/dist/worker.min.js',out+'worker.min.js')
const core='node_modules/tesseract.js-core/'
for(const f of readdirSync(core)) if(f.endsWith('.wasm.js'))copyFileSync(core+f,out+f)
for(const lang of ['chi_tra','eng']){
 const dir='node_modules/@tesseract.js-data/'+lang+'/'
 const file=lang+'.traineddata.gz'
 const src=readdirSync(dir,{recursive:true}).filter(f=>f.endsWith(file)).sort((a,b)=>a.length-b.length)[0]
 copyFileSync(dir+src,out+file)
}
