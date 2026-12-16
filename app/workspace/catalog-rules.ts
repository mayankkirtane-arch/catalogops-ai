import { importCatalog, parseFeed, suggestMapping } from "../catalog.ts";
import { changesBetween, correctedCsv } from "../corrections.ts";

export const conditions = {
  all: "Every product row", contains: "Contains", equals: "Equals",
  empty: "Is empty", present: "Has a value",
};
export const operations = {
  prefix: "Add prefix", suffix: "Add suffix", fill: "Fill if empty",
  set: "Set value", tidy: "Clean up spacing", upper: "Uppercase", lower: "Lowercase",
};
export type Rule = {
  enabled: boolean;
  field: string;
  condition: keyof typeof conditions;
  match: string;
  target: string;
  operation: keyof typeof operations;
  value: string;
};
export type RuleSet = { automatic: boolean; rules: Rule[] };
export const needsMatch = (r: Rule) => r.condition === "contains" || r.condition === "equals";
export const needsValue = (r: Rule) => ["prefix","suffix","fill","set"].includes(r.operation);
export const canTarget = (name: string) =>
  /^(title|product_title|brand|vendor|description|color|size|material|pattern|gender|age_group|product_type|type|google_product_category|custom_label_[0-4]|tags|availability|condition)$/i.test(name.trim().replace(/[\s-]+/g,"_"));

export class RuleError extends Error {}

export function readRules(input: unknown): RuleSet {
  if (!input || typeof input !== "object" || !("automatic" in input) || typeof input.automatic !== "boolean"
      || !("rules" in input) || !Array.isArray(input.rules) || input.rules.length > 20)
    throw new RuleError("Use up to 20 rules per client.");
  const rules = input.rules.map((r:Rule,i) => {
    if (!r || typeof r.enabled !== "boolean" ||
        ![r.field,r.target,r.match,r.value,r.condition,r.operation].every(s=>typeof s==="string" && s.length<=200 && !/[\r\n\0]/.test(s)) ||
        !Object.hasOwn(conditions,r.condition) || !Object.hasOwn(operations,r.operation) ||
        !canTarget(r.target) || (r.condition!=="all" && !r.field.trim()) ||
        (needsMatch(r) && !r.match.trim()) || (needsValue(r) && !r.value.trim()))
      throw new RuleError("Complete rule "+(i+1)+" with a valid column and value.");
    return {enabled:r.enabled,field:r.field,condition:r.condition,match:r.match,
      target:r.target,operation:r.operation,value:r.value};
  });
  return {automatic:input.automatic,rules};
}

function transform(current:string,rule:Rule) {
  const text=rule.value.trim();
  switch(rule.operation) {
    case "set": return text;
    case "fill": return current.trim() ? current : text;
    case "tidy": return current.trim().replace(/[ \t]+/g," ");
    case "upper": return current.toUpperCase();
    case "lower": return current.toLowerCase();
    case "prefix": case "suffix": {
      const value=current.trim();
      const prefix=rule.operation==="prefix";
      const folded=value.toLowerCase(), term=text.toLowerCase();
      if (!value || folded===term || (prefix ? folded.startsWith(term+" ") : folded.endsWith(" "+term))) return current;
      return prefix ? text+" "+value : value+" "+text;
    }
  }
}

export function runRules(csv:string,config:RuleSet) {
  const {rules}=readRules(config);
  const feed=parseFeed(csv);
  const mapping=suggestMapping(feed.headers);
  const variantRows=new Set(importCatalog(feed,mapping).variants.map(v=>v.row));
  const columns=feed.headers.map(h=>h.toLowerCase());
  const records=feed.records.map(r=>({...r,values:r.values.slice()}));
  const counts=rules.map(()=>0);
  let growth=0;
  rules.forEach((r,i)=>{
    if(!r.enabled)return;
    const from=columns.indexOf(r.field.toLowerCase()),to=columns.indexOf(r.target.toLowerCase());
    if(to<0 || (r.condition!=="all" && from<0))
      throw new RuleError("Rule "+(i+1)+" needs a missing column. Update or pause the rule, or turn off automatic imports.");
    const match=r.match.trim().toLowerCase();
    for(const record of records){
      if(!variantRows.has(record.row))continue;
      const cells=record.values;
      const field=(cells[from]??"").trim().toLowerCase();
      if((r.condition==="empty" && field) || (r.condition==="present" && !field) ||
         (r.condition==="equals" && field!==match) || (r.condition==="contains" && !field.includes(match)))continue;
      const before=cells[to];
      const after=transform(before,r);
      if(before===after)continue;
      growth+=after.length-before.length;
      if(after.length>10000 || growth>524288 || (!after.trim() && !cells.some((v,j)=>j!==to && v.trim())))
        throw new RuleError("Rule "+(i+1)+" would exceed the size limit or leave a blank row.");
      cells[to]=after;
      counts[i]++;
    }
  });
  const next={...feed,records};
  const output=correctedCsv(next);
  if(new TextEncoder().encode(output).length>524288)throw new RuleError("The edited catalog exceeds 512 KiB.");
  const changes=changesBetween(feed,next);
  return {csv:output,changes,counts,rows:new Set(changes.map(c=>c.row)).size};
}
