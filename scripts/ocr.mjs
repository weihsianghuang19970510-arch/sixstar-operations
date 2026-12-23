import {copyFileSync,mkdirSync} from 'node:fs'
const out='dist/ocr/'
mkdirSync(out,{recursive:true})
import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
await build({entryPoints:['scripts/paddle.js'],bundle:true,format:'esm',platform:'browser',alias:{'onnxruntime-web':'onnxruntime-web/wasm'},external:['fs','path'],outfile:out+'reader6-desktop4.js'})
// Bound the ORT shared memory reservation to 384 MiB (6144 pages).
// Keep initial memory and the WASM import's allowed maximum unchanged.
const entry=out+'reader6-desktop4.js'
const js=readFileSync(entry,'utf8')
const declaration='initial: 256, maximum: 65536, shared: true'
if(js.split(declaration).length!==2) throw Error('Review ORT memory configuration before upgrading')
writeFileSync(entry,js.replace(declaration,'initial: 256, maximum: 6144, shared: true'))
for(const ext of ['mjs','wasm']){
 const f='ort-wasm-simd-threaded.'+ext
 copyFileSync('node_modules/onnxruntime-web/dist/'+f,out+f)
}

// Separate non-threaded build for mobile WebKit. Only the selected bundle is downloaded.
await build({entryPoints:['scripts/paddle.js'],bundle:true,format:'esm',platform:'browser',alias:{'onnxruntime-web':'ort-compat/wasm'},external:['fs','path'],outfile:out+'reader6-ios4.js'})
for(const f of ['ort-wasm.wasm','ort-wasm-simd.wasm'])copyFileSync('node_modules/ort-compat/dist/'+f,out+f)
await Promise.all(Object.entries({"small-det":"d218f6fbf0f1c23d2161bd6ac7f5eaa6104fa89955c09290497e31008e2618e4","small-rec":"d267ab077a44a0eedb1ea8f8c542d263f211de8e9d7a029bf9fcfff7e5a88fb1","tiny-det":"ff6ab415b0a6e0c488550f2fb5d5046f1719848df220b2dc21b56402a65bc05d","tiny-rec":"1e13b22717b1edd89d4cde4fda272b6c17d5b505c97c2baea99da1a3a2d54b29"}).map(async ([id,hash])=>{
 const url='https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_'+id.replace("-","_")+'_onnx_infer.tar'
 for(let n=0;n<3;n++)try{
 const bytes=Buffer.from(await (await fetch(n===1?url:'https://sixstar-operations.vercel.app/ocr/'+id+'.tar',{signal:AbortSignal.timeout(40000)})).arrayBuffer())
 if(createHash('sha256').update(bytes).digest('hex')!==hash)throw new Error('model checksum')
 writeFileSync(out+id+'.tar',bytes)
 return
 }catch(e){if(n===2)throw e}
}))
