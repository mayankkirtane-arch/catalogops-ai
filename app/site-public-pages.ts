// Public, reviewed content only. The same descriptions power SEO and help search.
// Add an entry when launching a public page. Never include customer data here.
export const publicPages = [
  {path:"/",title:"CatalogOps overview",keywords:["home","overview","catalogops"],description:"Audit Shopify or Google Shopping CSVs, compare revisions and verify feed fixes with CatalogOps AI."},
  {path:"/feed-checker",title:"Free product feed checker",keywords:["csv","check","upload","validate","errors","warnings","gtin"],description:"Upload a Shopify export or Google Shopping CSV, confirm the column mapping, and review errors and warnings by row. Free checks run in your browser."},
  {path:"/compare",title:"Verify feed revisions",keywords:["compare","revision","baseline","before","after","verify"],description:"Compare a baseline and revised CSV to see cleared issues, new findings and unmatched offers. Both files stay in your browser."},
  {path:"/guides",title:"Feed troubleshooting guides",keywords:["guide","tutorial","troubleshooting"],description:"Browse step-by-step guides to invalid GTINs, Merchant Center price mismatches and missing feed attributes."},
  {path:"/pricing",title:"Plans and pricing",keywords:["pricing","plan","cost","billing","subscription"],description:"Free browser tools are available. Compare workspace limits and planned subscriptions on the pricing page. Checkout is not open yet."},
  {path:"/cookies",title:"Cookies and site data",keywords:["cookie","privacy","consent","storage"],description:"Essential cookies support sign-in and remember the cookie notice. Browser-only projects may use local storage. Review cookie information and settings on the cookies page."},
] as const;

export function publicPage(path:string) {
  return publicPages.find(page=>page.path===path);
}
