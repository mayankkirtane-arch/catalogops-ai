import { parseFeed, suggestMapping, type Feed } from "../catalog.ts";
import type { CellEdit } from "../corrections.ts";

export class ShopifyHold extends Error {}
function hold(message:string):never { throw new ShopifyHold(message); }

function amount(raw:string) {
  // Compare exact decimal units, without floating point rounding or currency conversion.
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(raw)) hold("Review an unsupported price format.");
  const [whole, fraction=""]=raw.split(".");
  const value=BigInt(whole+fraction.padEnd(6,"0"));
  if (!value) hold("Review zero prices.");
  return value;
}

export function shopifyEdits(feed:Feed, snapshot:string):CellEdit[] {
  const shop=parseFeed(snapshot);
  const columns=shop.headers;
  const [key,price,currency,status,sale,policy]=["Provider variant ID","Variant Price","Shop currency",
    "Product status","Available for sale","Inventory policy"].map(h=>columns.indexOf(h));
  if (!shop.shopify || [key,price,currency,status,sale,policy].some(i=>i<0))
    hold("Sync Shopify again to load current prices and availability.");
  const variants=new Map<string,string[]>();
  for (const {values} of shop.records) {
    const id=values[key];
    if (!/^gid:\/\/shopify\/ProductVariant\/[1-9]\d*$/.test(id) || variants.has(id))
      hold("Review missing or duplicate Shopify variant IDs.");
    variants.set(id,values);
  }
  const m=suggestMapping(feed.headers);
  const headers=feed.headers.map(h=>h.trim().toLowerCase().replace(/[\s-]+/g,"_"));
  const variant=headers.indexOf("shopify_variant_id");
  if (feed.shopify || variant<0 || m.price<0 || m.availability<0 || m.currency>=0 ||
      headers[m.price]!=="price" || new Set(headers).size!==headers.length ||
      headers.some(h=>["sale_price","sale_price_effective_date","availability_date","subscription_cost","installment"].includes(h)))
    hold("Use a standard Google feed with shopify_variant_id, price including currency, and availability. Review promotional or dated offers manually.");
  const seen=new Set<string>(), edits:CellEdit[]=[];
  for (const {row,values} of feed.records) {
    const raw=values[variant];
    const id=/^[1-9]\d*$/.test(raw)?"gid://shopify/ProductVariant/"+raw:raw;
    const v=variants.get(id);
    if (!v || seen.has(id)) hold("Row "+row+" needs a unique matching Shopify variant ID.");
    seen.add(id);
    if (v[status]!=="ACTIVE" || v[policy]!=="DENY" || !["true","false"].includes(v[sale]))
      hold("Row "+row+" needs an active Shopify variant with confirmed availability and no overselling.");
    const match=/^(\d+(?:\.\d+)?)\s+([A-Z]{3})$/.exec(values[m.price]);
    if (!match || match[2]!==v[currency]) hold("Check the price and shop currency on row "+row+".");
    const before=amount(match[1]), after=amount(v[price]);
    const delta=before>after?before-after:after-before;
    if (delta*BigInt(100)>before*BigInt(5)) hold("Row "+row+" exceeds the 5% price change limit.");
    if (delta) edits.push({row,column:m.price,before:values[m.price],after:v[price]+" "+v[currency]});
    const stock=values[m.availability];
    if (stock!=="in_stock" && stock!=="out_of_stock") hold("Review the stock status on row "+row+".");
    const next=v[sale]==="true"?"in_stock":"out_of_stock";
    if (stock!==next) edits.push({row,column:m.availability,before:stock,after:next});
  }
  return edits;
}
