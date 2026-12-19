import { json, validTarget } from "./provider-api.ts";

export class InventoryLookupError extends Error {
  readonly reason:"permission"|"draft"|"tracking"|"locations"|"provider";
  constructor(reason:"permission"|"draft"|"tracking"|"locations"|"provider") { super(reason); this.reason=reason; }
}

const variantPattern=/^gid:\/\/shopify\/ProductVariant\/[1-9]\d*$/;
const itemPattern=/^gid:\/\/shopify\/InventoryItem\/[1-9]\d*$/;
const locationPattern=/^gid:\/\/shopify\/Location\/[1-9]\d*$/;
export const validVariant=(id:string)=>variantPattern.test(id);
export function validQuantity(before:number,after:number) {
  return Number.isSafeInteger(before) && Number.isSafeInteger(after) && before>=0 && after>=0 &&
    before<=1000000 && after<=1000000 && before!==after && Math.abs(after-before)<=100;
}
function obj(v:unknown):Record<string,unknown> {
  if (!v || typeof v!=="object" || Array.isArray(v)) throw Error("Invalid Shopify response");
  return v as Record<string,unknown>;
}
export function inventoryAPI(shop:string,access:string,fetcher:typeof fetch=fetch) {
  shop=validTarget("shopify",shop);
  async function graphql(query:string,variables:Record<string,unknown>) {
    const response=await json("https://"+shop+"/admin/api/2026-07/graphql.json",{
      method:"POST",headers:{"X-Shopify-Access-Token":access,"Content-Type":"application/json"},
      body:JSON.stringify({query,variables}),
    },fetcher);
    if (response.errors) {
      const errors=Array.isArray(response.errors)?response.errors:[];
      const denied=errors.some(e=>{
        if (!e || typeof e!=="object") return false;
        const x=e as Record<string,unknown>;
        return /access denied|access scope|permission/i.test(String(x.message??"")) ||
          (x.extensions && typeof x.extensions==="object" && (x.extensions as Record<string,unknown>).code==="ACCESS_DENIED");
      });
      throw new InventoryLookupError(denied?"permission":"provider");
    }
    return obj(response.data);
  }
  async function levels(variant:string) {
    if (!validVariant(variant)) throw Error("Invalid variant");
    const data=await graphql(`query Inventory($id:ID!){
      productVariant(id:$id){id product{status} inventoryItem{id tracked
        inventoryLevels(first:50){nodes{location{id name isActive} quantities(names:["available"]){name quantity}}
          pageInfo{hasNextPage}}}}
      currentAppInstallation{accessScopes{handle}}
    }`,{id:variant});
    const scopes=obj(data.currentAppInstallation).accessScopes;
    if (!Array.isArray(scopes) || !scopes.some(s=>obj(s).handle==="write_inventory")) throw new InventoryLookupError("permission");
    if (!data.productVariant) throw new InventoryLookupError("draft");
    const v=obj(data.productVariant), product=obj(v.product), item=obj(v.inventoryItem);
    if (v.id!==variant || product.status!=="DRAFT") throw new InventoryLookupError("draft");
    if (item.tracked!==true) throw new InventoryLookupError("tracking");
    if (typeof item.id!=="string" || !itemPattern.test(item.id)) throw new InventoryLookupError("provider");
    const connection=obj(item.inventoryLevels), nodes=connection.nodes;
    if (!Array.isArray(nodes) || obj(connection.pageInfo).hasNextPage!==false) throw new InventoryLookupError("locations");
    const result:{id:string;name:string;quantity:number}[]=[];
    for (const node of nodes) {
      const n=obj(node), location=obj(n.location), quantities=n.quantities;
      if (location.isActive!==true) continue;
      if (typeof location.id!=="string" || !locationPattern.test(location.id) || typeof location.name!=="string" ||
        !Array.isArray(quantities)) throw Error("Invalid location");
      const q=quantities.map(obj).find(x=>x.name==="available")?.quantity;
      if (typeof q!=="number" || !Number.isSafeInteger(q) || q<0 || q>1000000) throw Error("Invalid quantity");
      result.push({id:location.id,name:location.name.slice(0,150),quantity:q});
    }
    if (new Set(result.map(x=>x.id)).size!==result.length) throw Error("Duplicate location");
    return {item:String(item.id),locations:result};
  }
  async function set(item:string,location:string,before:number,after:number,key:string) {
    if (!itemPattern.test(item) || !locationPattern.test(location) || !validQuantity(before,after) ||
      !/^[0-9a-f-]{36}$/.test(key)) throw Error("Invalid inventory change");
    const data=await graphql(`mutation InventorySet($input:InventorySetQuantitiesInput!,$key:String!){
      inventorySetQuantities(input:$input) @idempotent(key:$key){
        inventoryAdjustmentGroup{reason changes{name quantityAfterChange}}
        userErrors{code field message}
      }
    }`,{key,input:{name:"available",reason:"correction",referenceDocumentUri:"catalogops://inventory/"+key,
      quantities:[{inventoryItemId:item,locationId:location,changeFromQuantity:before,quantity:after}]}});
    const result=obj(data.inventorySetQuantities);
    if (!Array.isArray(result.userErrors)) throw Error("Unconfirmed inventory response");
    if (result.userErrors.length) return false;
    const changes=obj(result.inventoryAdjustmentGroup).changes;
    // Shopify may omit the resulting quantity (null). The caller must still
    // verify the exact live item, location and quantity before marking success.
    if (!Array.isArray(changes) || !changes.some(c=>{
      const change=obj(c);
      return change.name==="available" && (change.quantityAfterChange===after || change.quantityAfterChange===null);
    }))
      throw Error("Unconfirmed inventory response");
    return true;
  }
  return {levels,set};
}
