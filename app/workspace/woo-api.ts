import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";

export function wooOrigin(input:string) {
  const url=new URL(input.trim());
  if(url.protocol!=="https:" || url.username || url.password || url.port ||
    url.pathname!=="/" || url.search || url.hash || isIP(url.hostname) ||
    !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(url.hostname) ||
    /\.(localhost|local|internal|test|invalid)$/i.test(url.hostname))
    throw new Error("Enter a public HTTPS store origin without a path.");
  return url.origin;
}

export function publicIPv4(ip:string) {
  if(isIP(ip)!==4)return false;
  const [a,b,c]=ip.split(".").map(Number);
  return !(a===0||a===10||a===127||a>=224||
    (a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||
    (a===192&&(b===168||(b===0&&(c===0||c===2))||(b===88&&c===99)))||
    (a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));
}

export type WooKeys={key:string;secret:string};
export function validWooKeys(keys:WooKeys) {
  return /^ck_[a-f0-9]{40}$/i.test(keys.key)&&/^cs_[a-f0-9]{40}$/i.test(keys.secret);
}

// Resolve and pin the address for each request. Redirects are never followed.
export async function wooGet(origin:string,path:string,keys:WooKeys):Promise<unknown> {
  const url=new URL(wooOrigin(origin));
  if(!/^\/wp-json\/wc\/v3\/products(?:\/\d+\/variations)?\?per_page=100&page=\d+$/.test(path) || !validWooKeys(keys))
    throw new Error("Invalid WooCommerce request.");
  const addresses=await lookup(url.hostname,{family:4,all:true});
  if(!addresses.length||addresses.some(a=>!publicIPv4(a.address)))throw new Error("Store address is not public.");
  return new Promise((resolve,reject)=>{
    const req=request({hostname:addresses[0].address,servername:url.hostname,port:443,path,method:"GET",
      headers:{Host:url.hostname,Authorization:"Basic "+Buffer.from(keys.key+":"+keys.secret).toString("base64"),Accept:"application/json"}},res=>{
      if(res.statusCode!==200){res.resume();reject(new Error("WooCommerce denied the request."));return;}
      const chunks:Buffer[]=[];let size=0;
      res.on("data",(chunk:Buffer)=>{size+=chunk.length;if(size>2*1024*1024){req.destroy(new Error("Response too large."));return;}chunks.push(chunk);});
      res.on("end",()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));}catch{reject(new Error("Invalid store response."));}});
      res.on("error",reject);
    });
    req.setTimeout(15000,()=>req.destroy(new Error("Store request timed out.")));
    req.on("error",reject);req.end();
  });
}

type Get=typeof wooGet;
const object=(v:unknown)=>v&&typeof v==="object"?v as Record<string,unknown>:{};
const string=(v:unknown)=>typeof v==="string"||typeof v==="number"?String(v).slice(0,10000):"";
const csvCell=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
export async function wooSnapshot(origin:string,keys:WooKeys,currency:string,get:Get=wooGet) {
  origin=wooOrigin(origin);
  if(!/^[A-Z]{3}$/.test(currency)||!validWooKeys(keys))throw new Error("Invalid store settings.");
  const rows:string[][]=[["id","title","description","link","image_link","price","availability"]];
  const deadline=Date.now()+90000;let requests=0;
  async function page(path:string,n:number){
    if(Date.now()>deadline||++requests>80)throw new Error("Store exceeds sync limits.");
    const result=await get(origin,path+"?per_page=100&page="+n,keys);
    if(!Array.isArray(result))throw new Error("Invalid store response.");
    return result;
  }
  function add(product:Record<string,unknown>,parent:Record<string,unknown>){
    const id=string(product.id),title=string(parent.name||product.name);
    if(!/^\d+$/.test(id)||!title)throw new Error("Invalid product.");
    const images=Array.isArray(parent.images)?parent.images:[];
    const image=string(object(product.image).src||object(images[0]).src);
    const price=string(product.price);
    const stock=string(product.stock_status||parent.stock_status);
    rows.push([id,title,string(product.description||parent.description),string(product.permalink||parent.permalink),image,
      /^\d+(?:\.\d+)?$/.test(price)?price+" "+currency:"",
      stock==="instock"?"in_stock":stock==="outofstock"?"out_of_stock":stock==="onbackorder"?"backorder":""]);
    if(rows.length>2001)throw new Error("Store exceeds 2,000 rows.");
  }
  for(let n=1;;n++){
    const products=await page("/wp-json/wc/v3/products",n);
    for(const raw of products){
      const p=object(raw),id=string(p.id);
      if(!/^\d+$/.test(id))throw new Error("Invalid product.");
      if(p.type==="variable"){
        for(let v=1;;v++){
          const variants=await page("/wp-json/wc/v3/products/"+id+"/variations",v);
          for(const item of variants)add(object(item),p);
          if(variants.length<100)break;
        }
      }else add(p,p);
    }
    if(products.length<100)break;
  }
  const csv=rows.map(row=>row.map(csvCell).join(",")).join("\n")+"\n";
  if(Buffer.byteLength(csv)>524288)throw new Error("Catalog exceeds the 512 KiB import limit.");
  return {csv,count:rows.length-1};
}
