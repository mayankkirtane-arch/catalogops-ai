export const plans = {
  free: { name:"Free", price:0, clients:1, seats:1, monitors:0, minHours:24, connections:0, reports:5, scheduled:false, targetVariants:500, currentVariants:0 },
  lite: { name:"Lite", price:19, clients:1, seats:1, monitors:3, minHours:24, connections:2, reports:50, scheduled:true, targetVariants:2000, currentVariants:2000 },
  pro: { name:"Pro", price:59, clients:5, seats:5, monitors:15, minHours:6, connections:10, reports:250, scheduled:true, targetVariants:15000, currentVariants:2000 },
  ultra: { name:"Ultra", price:149, clients:15, seats:15, monitors:45, minHours:1, connections:30, reports:1000, scheduled:true, targetVariants:50000, currentVariants:2000 },
} as const;
export type Plan = keyof typeof plans;
export function isPlan(value:unknown):value is Plan {return typeof value==="string"&&Object.hasOwn(plans,value);}
