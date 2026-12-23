import cv from '@techstark/opencv-js'
import {PaddleOCR} from '@paddleocr/paddleocr-js'
self.onmessage=async ({data})=>{
 try{
 const original=self.fetch.bind(self)
 self.fetch=async(input,init)=>{
   const url=typeof input==="string"?input:input instanceof URL?input.href:input.url
   const file=url.split("/").pop()
   const label=file.endsWith("det.tar")?"文字定位模型":file.endsWith("rec.tar")?"文字辨識模型":"運算引擎"
   for(let attempt=0;attempt<2;attempt++){
     try{
       self.postMessage({stage:(attempt?"重試下載":"載入")+label+"…"})
       const res=await original(input,attempt?{...init,cache:"reload"}:init)
       if(!res.ok)throw Error("HTTP "+res.status)
       return res
     }catch(err){if(attempt)throw Error(label+"下載失敗 "+String(err).slice(0,50))}
   }
 }
 const root=location.origin+'/ocr/'
 const size=self.location.search==="?tiny"?"tiny":"small"
 const models={det:root+size+'-det.tar',rec:root+size+'-rec.tar'}
 const o=await PaddleOCR.create({textRecognitionBatchSize:size==='tiny'?1:3,textDetectionModelName:"PP-OCRv6_"+size+"_det",textDetectionModelAsset:{url:models.det},textRecognitionModelName:"PP-OCRv6_"+size+"_rec",textRecognitionModelAsset:{url:models.rec},ortOptions:{backend:"wasm",numThreads:1,proxy:false,wasmPaths:{wasm:root+"ort-wasm-simd-threaded.wasm"}}})
 self.postMessage({ready:true})
 const mat=cv.matFromImageData(data);const [r]=await o.predict(mat,size==="tiny"?{textDetLimitType:"max",textDetLimitSideLen:960}:{});mat.delete()
 self.postMessage({items:r.items})
 }catch(e){self.postMessage({error:String(e).slice(0,140)})}
}