import cv from '@techstark/opencv-js'
import {PaddleOCR} from '@paddleocr/paddleocr-js'
self.onmessage=async ({data})=>{
 try{
 const root=location.origin+'/ocr/'
 const models={det:root+'det.tar',rec:root+'rec.tar'}
 const o=await PaddleOCR.create({textDetectionModelName:"PP-OCRv5_mobile_det",textDetectionModelAsset:{url:models.det},textRecognitionModelName:"PP-OCRv5_mobile_rec",textRecognitionModelAsset:{url:models.rec},ortOptions:{backend:"wasm",wasmPaths:root}})
 self.postMessage({ready:true})
 const mat=cv.matFromImageData(data);const [r]=await o.predict(mat);mat.delete()
 self.postMessage({items:r.items})
 }catch(e){self.postMessage({error:String(e).slice(0,140)})}
}