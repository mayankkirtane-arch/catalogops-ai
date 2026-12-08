export const validationSampleName = "sample-feed-with-issues.csv";

const header = "id,item_group_id,title,description,price,currency,availability,brand,gtin,link,image_link,color";

const overrides: Record<number, Record<number, string>> = {
  1: { 2: "" },
  2: { 4: "$19.00" },
  3: { 8: "4006381333932" },
  4: { 0: "DEMO-003" },
  5: { 4: "19.00" },
  6: { 6: "sold soon" },
  7: { 9: "example.com/product/7" },
  8: { 10: "" },
  9: { 3: "" },
  10: { 0: "" },
  11: { 4: "19.00 ZZZ" },
  12: { 5: "EUR" },
  13: { 8: "4006381333931" },
  121: { 1: "TRAIL", 11: "Blue" },
  122: { 1: "TRAIL" },
  123: { 1: "TRAIL", 11: "Blue" },
};

export const validationSampleCsv = [header, ...Array.from({ length: 123 }, (_, index) => {
  const number = index + 1;
  const fields = [
    `DEMO-${String(number).padStart(3, "0")}`, "", `Demo product ${number}`,
    "Synthetic example", "19.00 USD", "", "in_stock", "Demo Outfitters",
    "", `https://example.com/product/${number}`, `https://example.com/image/${number}.jpg`, "",
  ];
  for (const [column, value] of Object.entries(overrides[number] ?? {})) fields[Number(column)] = value;
  return fields.join(",");
})].join("\n") + "\n";
