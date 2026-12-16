const header = "id,title,description,price,availability,link,image_link,gtin";
const base = "Reusable bottle,19.00 USD,in_stock,https://example.com/item,https://example.com/item.jpg";
export const baselineSample = [
  header, `BLUE,Blue bottle,${base},4006381333932`, `GREEN,Green bottle,${base},4006381333931`,
  `RED,,${base},`, `BLACK,Black bottle,${base},`,
].join("\n");
export const revisionSample = [
  header, `BLUE,Blue bottle,${base},4006381333931`, `GREEN,Green bottle,${base.replace("19.00 USD", "$19.00")},4006381333931`,
  `RED,,${base},`, `WHITE,White bottle,${base},`,
].join("\n");
