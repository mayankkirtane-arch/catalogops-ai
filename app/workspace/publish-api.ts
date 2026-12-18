import { parseFeed } from "../catalog.ts";
import { json, validTarget, type Provider } from "./provider-api.ts";

export type TitleChange = { item:string; before:string; after:string; source:string };
type Remote = { provider:Provider; target:string; access:string };

export function destination(provider:Provider, target:string) {
  if (provider === "shopify") return process.env.CATALOGOPS_SHOPIFY_PUBLISH_SHOP === target ? target : null;
  const source = process.env.CATALOGOPS_MERCHANT_PUBLISH_SOURCE;
  return source && source.startsWith("accounts/"+target+"/dataSources/") &&
    /^accounts\/\d+\/dataSources\/\d+$/.test(source) ? source : null;
}

// Require a complete provider snapshot, unchanged identities and exactly one changed cell.
export function titleChange(provider:Provider, target:string, source:string, snapshot:string, approved:string) {
  const a=parseFeed(snapshot), b=parseFeed(approved);
  if (a.records.length!==b.records.length || JSON.stringify(a.headers)!==JSON.stringify(b.headers)) return null;
  const shop=provider==="shopify";
  const col=a.headers.indexOf(shop?"Title":"title"), key=a.headers.indexOf(shop?"Provider variant ID":"resourceName");
  if (col<0 || key<0 || a.shopify!==shop || a.headers.length!==new Set(a.headers).size) return null;
  let change:TitleChange|null=null;
  const seen=new Set<string>();
  for (const [i,row] of a.records.entries()) {
    const original=row.values, next=b.records[i].values, item=original[key];
    if (!item || seen.has(item) || original.length!==a.headers.length || next.length!==original.length) return null;
    seen.add(item);
    for (const [j,before] of original.entries()) {
      const after=next[j];
      if (before===after) continue;
      if (change || j!==col || ![before,after].every(t=>t.trim()===t && t.length>0 && t.length<=150 &&
        !/[\p{Cc}\p{Cf}<>]/u.test(t) && !/^[=+@-]/.test(t))) return null;
      if (shop) {
        if (!/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(item)) return null;
      } else {
        const identity=["contentLanguage","feedLabel","id"].map(h=>original[a.headers.indexOf(h)]);
        if (identity.some(v=>!v || v.includes("~")) || item!=="accounts/"+target+"/products/"+identity.join("~")) return null;
      }
      change={item,before,after,source};
    }
  }
  return change;
}

function object(value:unknown) {
  if (!value || typeof value!=="object" || Array.isArray(value)) throw Error("Invalid provider object");
  return value as Record<string,unknown>;
}

export function titleAPI(remote:Remote, change:TitleChange, fetcher:typeof fetch) {
  const {provider,access}=remote, target=validTarget(provider,remote.target);
  const google="https://merchantapi.googleapis.com/products/v1/accounts/"+target;
  const id=Buffer.from(change.item.slice(("accounts/"+target+"/products/").length)).toString("base64url");
  const headers={Authorization:"Bearer "+access,"Content-Type":"application/json"};
  async function graphql(query:string, variables:Record<string,unknown>) {
    const response=await json("https://"+target+"/admin/api/2026-07/graphql.json",{
      method:"POST",headers:{"X-Shopify-Access-Token":access,"Content-Type":"application/json"},
      body:JSON.stringify({query,variables}),
    },fetcher);
    if (response.errors) throw Error("GraphQL failed");
    return object(response.data);
  }
  return {
    async read() {
      if (provider==="merchant") {
        const product=await json(google+"/products/"+id,{headers},fetcher);
        if (product.name!==change.item || product.dataSource!==change.source) throw Error("Merchant source changed");
        const title=object(product.productAttributes).title;
        if (typeof title!=="string") throw Error("Missing title");
        return {title,productId:change.item};
      }
      const data=await graphql(`query Title($id:ID!){
        productVariant(id:$id){id product{id title status variants(first:2){nodes{id}}}}
        currentAppInstallation{accessScopes{handle}}
      }`,{id:change.item});
      const v=object(data.productVariant), product=object(v.product);
      const variants=object(product.variants).nodes;
      const scopes=object(data.currentAppInstallation).accessScopes;
      if (v.id!==change.item || typeof product.id!=="string" || !/^gid:\/\/shopify\/Product\/\d+$/.test(product.id)
        || typeof product.title!=="string" || !Array.isArray(variants) || variants.length!==1
        || object(variants[0]).id!==change.item) throw Error("Ambiguous product");
      return {title:product.title,productId:product.id,draft:product.status==="DRAFT",writable:Array.isArray(scopes) &&
        scopes.some(s=>object(s).handle==="write_products")};
    },
    async write(productId:string,title:string) {
      if (provider==="merchant") {
        const name="accounts/"+target+"/productInputs/"+id;
        const params=new URLSearchParams({dataSource:change.source,updateMask:"productAttributes.title"});
        await json(google+"/productInputs/"+id+"?"+params,{
          method:"PATCH",headers,body:JSON.stringify({name,productAttributes:{title}}),
        },fetcher);
      } else {
        const data=await graphql(`mutation ChangeTitle($product:ProductUpdateInput!){
          productUpdate(product:$product){product{id title} userErrors{field message}}
        }`,{product:{id:productId,title}});
        const result=object(data.productUpdate);
        if (!Array.isArray(result.userErrors) || result.userErrors.length ||
          object(result.product).id!==productId || object(result.product).title!==title) throw Error("Update unconfirmed");
      }
    },
  };
}
