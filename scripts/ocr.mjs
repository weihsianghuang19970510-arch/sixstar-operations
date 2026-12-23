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

import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
await build({entryPoints:['scripts/paddle.js'],bundle:true,format:'esm',platform:'browser',alias:{'onnxruntime-web':'onnxruntime-web/wasm'},external:['fs','path'],outfile:out+'paddle-v3.js'})
for(const ext of ['mjs','wasm']){
 const f='ort-wasm-simd-threaded.'+ext
 copyFileSync('node_modules/onnxruntime-web/dist/'+f,out+f)
}

await Promise.all(Object.entries({det:"781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30",rec:"f7e792bc836f36e7ef895ad47c426d75b0b75b1650caa6d63fe9418441ffba8c"}).map(async ([id,hash])=>{
 const url='https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_'+id+'_onnx_infer.tar'
 for(let n=0;n<3;n++)try{
 const bytes=Buffer.from(await (await fetch(url,{signal:AbortSignal.timeout(40000)})).arrayBuffer())
 if(createHash('sha256').update(bytes).digest('hex')!==hash)throw new Error('model checksum')
 writeFileSync(out+id+'.tar',bytes)
 return
 }catch(e){if(n===2)throw e}
}))
