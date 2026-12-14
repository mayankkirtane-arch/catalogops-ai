import type { Feed, Field, Mapping } from "./catalog";
import type { Finding, Profile } from "./validation";

export type CellEdit = { row: number; column: number; before: string; after: string };
export type Suggestion = CellEdit & { reason: string; kind: "availability" | "price" | "currency" | "gtin" };
const currencies = new Set(Intl.supportedValuesOf("currency"));
const availability = new Set(["in_stock","out_of_stock","preorder","backorder"]);
const key = (row:number,column:number) => `${row}:${column}`;

function normalGtin(raw:string) {
  const codes=raw.trim().split(",").map(v=>v.replace(/[\s-]/g,""));
  if (!codes.every(code=>/^\d{8}$|^\d{12,14}$/.test(code) && !/^0+$/.test(code) && [...code].reverse().reduce((sum,digit,i)=>sum+Number(digit)*(i%2?3:1),0)%10===0)) return null;
  return codes.join(",");
}

// Only rewrite representations of already-present values; never guess product facts.
export function suggestCorrections(feed:Feed,mapping:Mapping,profile:Profile,variantRows?:ReadonlySet<number>) {
  const suggestions:Suggestion[]=[];
  const mapped=Object.values(mapping).filter(c=>c>=0);
  const unambiguous=(c:number)=>c>=0 && mapped.filter(v=>v===c).length===1;
  for(const record of feed.records){
    if(variantRows && !variantRows.has(record.row)) continue;
    const propose=(field:Field,kind:Suggestion["kind"],after:string|null,reason:string)=>{
      const column=mapping[field];
      if(!unambiguous(column) || after===null || !record.values[column]?.trim() || after===record.values[column])return;
      suggestions.push({row:record.row,column,before:record.values[column],after,kind,reason});
    };
    if(profile==="google"){
      const current=record.values[mapping.availability]?.trim().toLowerCase().replace(/[\s-]+/g,"_") ?? "";
      // Explicit spelling variants; ambiguous stock status stays for manual review.
      const canonical=({pre_order:"preorder",back_order:"backorder"} as Record<string,string>)[current]??current;
      propose("availability","availability",availability.has(canonical)?canonical:null,"Normalize the existing stock status.");
      const raw=record.values[mapping.price]?.trim()??"";
      const match=/^(\d+(?:\.\d+)?)\s*([a-z]{3})$/i.exec(raw);
      if(match && Number.isFinite(Number(match[1])) && currencies.has(match[2].toUpperCase())) {
        const separate=record.values[mapping.currency]?.trim().toUpperCase();
        if(!separate || separate===match[2].toUpperCase()) propose("price","price",`${match[1]} ${match[2].toUpperCase()}`,"Keep the same numeric amount and currency; normalize spacing and case.");
      }
      const code=record.values[mapping.currency]?.trim().toUpperCase()??"";
      propose("currency","currency",currencies.has(code)?code:null,"Normalize an existing three-letter currency code.");
      propose("gtin","gtin",normalGtin(record.values[mapping.gtin]??""),"Remove separators only when every existing GTIN passes its check digit.");
    } else {
      // Shopify's barcode field can contain non-GTIN identifiers; leave it untouched.
      const price=record.values[mapping.price]?.trim()??"";
      propose("price","price",/^\d+(?:\.\d+)?$/.test(price)&&Number.isFinite(Number(price))?price:null,"Trim the existing numeric Shopify price.");
    }
  }
  return suggestions;
}

export function applyCellEdits(feed:Feed,edits:readonly CellEdit[]):Feed {
  const records=new Map(feed.records.map(record=>[record.row,record]));
  const byRow=new Map<number,Map<number,string>>();
  for(const edit of edits){
    const record=records.get(edit.row);
    if(!record || !Number.isInteger(edit.column)||edit.column<0||edit.column>=feed.headers.length||typeof edit.after!=="string"||edit.after.includes("\0")||edit.before!==record.values[edit.column]) throw new Error("A correction no longer matches the original cell.");
    const row=byRow.get(edit.row)??new Map<number,string>();
    if(row.has(edit.column)&&row.get(edit.column)!==edit.after)throw new Error("Conflicting edits for the same cell.");
    row.set(edit.column,edit.after);byRow.set(edit.row,row);
  }
  return {...feed,records:feed.records.map(record=>{
    const row=byRow.get(record.row);
    if(!row)return record;
    const values=record.values.slice();for(const [column,value] of row)values[column]=value;
    return {...record,values};
  })};
}

const findingFields:Record<string,Field>={"Offer ID":"offerId",Title:"title",Description:"description",Availability:"availability",Price:"price",Currency:"currency",GTIN:"gtin","Shopify handle":"productGroup","Product URL":"link","Image URL":"image"};
export function findingColumn(finding:Finding,mapping:Mapping) {
  const field=findingFields[finding.field];
  if(!field)return -1;
  if(mapping[field]>=0)return mapping[field];
  return field==="currency"?mapping.price:-1;
}

export function changesBetween(original:Feed,working:Feed):CellEdit[] {
  const changes:CellEdit[]=[];
  const records=new Map(original.records.map(r=>[r.row,r.values]));
  for(const record of working.records){
    const before=records.get(record.row);
    if(!before)continue;
    record.values.forEach((after,column)=>{if(after!== (before[column]??"")) changes.push({row:record.row,column,before:before[column]??"",after});});
  }
  return changes;
}

export function correctedCsv(feed:Feed) {
  const escape=(value:string)=>/[",\r\n]/.test(value)?`"${value.replace(/"/g,'""')}"`:value;
  return [feed.headers,...feed.records.map(row=>row.values)].map(values=>values.map(escape).join(",")).join("\r\n")+"\r\n";
}

export function correctionKey(edit:Pick<CellEdit,"row"|"column">){return key(edit.row,edit.column);}

export function appendFeedColumn(feed:Feed,header:string):Feed {
  const name=header.trim();
  if(!name||name.length>100||/[\r\n\0]/.test(name)||feed.headers.length>=200||feed.headers.some(h=>h.toLowerCase()===name.toLowerCase()))throw new Error("Choose a new, unique column name (maximum 200 columns).");
  return {...feed,headers:[...feed.headers,name],records:feed.records.map(record=>({...record,values:[...record.values,""]}))};
}
