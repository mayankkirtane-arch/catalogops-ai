import { cloudServer } from "../../../../workspace/server";
import { receiveWooAuthorization } from "../../../../workspace/woo-authorization";

export const runtime="nodejs";
export async function POST(request:Request){
  const db=cloudServer()?.db;
  if(!db)return new Response(null,{status:503});
  try{
    const reader=request.body?.getReader();
    if(!reader)return new Response(null,{status:400});
    const chunks:Uint8Array[]=[];let size=0;
    for(;;){
      const part=await reader.read();if(part.done)break;
      size+=part.value.byteLength;
      if(size>4096){await reader.cancel();return new Response(null,{status:413});}
      chunks.push(part.value);
    }
    const data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(typeof data.user_id!=="string"||typeof data.consumer_key!=="string"||typeof data.consumer_secret!=="string"||
      !await receiveWooAuthorization(db,data.user_id,{key:data.consumer_key,secret:data.consumer_secret},data.key_permissions))
      return new Response(null,{status:400});
    return new Response(null,{status:200});
  }catch{return new Response(null,{status:400});}
}
