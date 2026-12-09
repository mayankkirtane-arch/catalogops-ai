export const maxFileBytes = 5 * 1024 * 1024;
export const maxRows = 20_000;
const maxColumns = 200;

export async function readCsvFile(file: File) {
  if (!/\.csv$/i.test(file.name)) throw new Error("Choose a file with the .csv extension.");
  if (file.size > maxFileBytes) throw new Error("Choose a CSV no larger than 5 MB.");
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Save the file as UTF-8 CSV and try again.");
  }
}

const aliases = {
  offerId: ["id", "offer_id", "variant_id"],
  productGroup: ["item_group_id", "handle", "url_handle", "product_handle"],
  title: ["title", "product_title"],
  structuredTitle: ["structured_title"],
  description: ["description", "body_(html)", "body_html"],
  structuredDescription: ["structured_description"],
  sku: ["variant_sku", "sku"],
  price: ["variant_price", "price"],
  currency: ["currency", "currency_code"],
  availability: ["availability"],
  quantity: ["variant_inventory_qty", "inventory_quantity"],
  brand: ["vendor", "brand"],
  gtin: ["variant_barcode", "gtin", "barcode"],
  link: ["link", "product_url"],
  image: ["image_link", "image_src", "image_url", "product_image_url"],
  variantImage: ["variant_image", "variant_image_url"],
} as const;

const googleVariantFields = new Set([
  "age_group", "capacity", "color", "count", "flavor", "format", "gender", "material",
  "pattern", "scent", "size", "size_type", "size_system", "theme", "variant_option",
]);

export type Field = keyof typeof aliases;
export type Mapping = Record<Field, number>;
export type Feed = {
  headers: string[];
  records: { values: string[]; row: number }[];
  shopify: boolean;
};

export function parseFeed(input: string): Feed {
  const source = input.replace(/^\uFEFF/, "");
  const records: Feed["records"] = [];
  let headers: string[] | undefined;
  let values: string[] = [];
  let value = "";
  let state: "field" | "quoted" | "closed" = "field";
  let line = 1;
  let row = 1;

  function finishField() {
    values.push(value);
    if (values.length > maxColumns) throw new Error(`Row ${row} exceeds the ${maxColumns}-column limit.`);
    value = "";
    state = "field";
  }

  function finishRecord() {
    finishField();
    if (values.some((cell) => cell.trim())) {
      if (!headers) {
        headers = values.map((cell) => cell.trim());
        const named = headers.filter(Boolean).map((cell) => cell.toLowerCase());
        if (!named.length) throw new Error("Add a header row with named columns.");
        if (new Set(named).size !== named.length) throw new Error("Rename duplicate column headers and try again.");
      } else {
        if (values.length !== headers.length) {
          throw new Error(`Row ${row} has ${values.length} columns. The header has ${headers.length}.`);
        }
        if (records.length === maxRows) throw new Error(`Choose a CSV with up to ${maxRows.toLocaleString()} data rows.`);
        records.push({ values, row });
      }
    }
    values = [];
  }

  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === "\0") throw new Error("Choose a UTF-8 CSV file.");
    if (char === "\r" || char === "\n") {
      if (char === "\r" && source[index + 1] === "\n") index++;
      if (state === "quoted") {
        value += "\n";
      } else {
        finishRecord();
        row = line + 1;
      }
      line++;
    } else if (state === "quoted") {
      if (char === '"' && source[index + 1] === '"') {
        value += '"';
        index++;
      } else if (char === '"') {
        state = "closed";
      } else {
        value += char;
      }
    } else if (char === ",") {
      finishField();
    } else if (char === '"' && !value && state === "field") {
      state = "quoted";
    } else if (char === '"' || state === "closed") {
      throw new Error(`Check the CSV quoting on row ${row}.`);
    } else {
      value += char;
    }
  }

  if (state === "quoted") throw new Error(`A quoted field on row ${row} is missing its closing quote.`);
  finishRecord();
  const columns = headers ?? [];
  if (!records.length) throw new Error("Include a header row and at least one product row.");
  const normalized = columns.map(headerKey);
  return {
    headers: columns,
    records,
    shopify: normalized.some((key) => key === "handle" || key === "url_handle" || key === "product_handle")
      && normalized.some((key) => key.startsWith("variant_") || /^option_?\d_value$/.test(key) || key === "product_image_url"),
  };
}

function headerKey(header: string) {
  return header.toLowerCase().trim().replace(/[\s-]+/g, "_");
}

export function suggestMapping(headers: string[]): Mapping {
  const normalized = headers.map(headerKey);
  return Object.fromEntries(
    Object.entries(aliases).map(([field, names]) => [
      field,
      names.map((name) => normalized.indexOf(name)).find((index) => index >= 0) ?? -1,
    ]),
  ) as Mapping;
}

export function importCatalog(feed: Feed, mapping: Mapping) {
  const fields = Object.keys(aliases) as Field[];
  const headerKeys = feed.headers.map(headerKey);
  const imageMetadata = new Set(["image_src", "image_alt_text", "image_position", "image_url", "product_image_url", "image_alt", "image_order"]);
  const imageColumns = headerKeys.flatMap((key, index) => imageMetadata.has(key) || index === mapping.image ? [index] : []);
  const optionColumns = headerKeys.flatMap((key, index) => /^option_?\d_value$/.test(key) ? [index] : []);
  const dimensionColumns = headerKeys.flatMap((key, index) => (
    feed.shopify ? optionColumns.includes(index) : googleVariantFields.has(key)
  ) ? [{ key, index }] : []);
  const products = new Map<string, { title: string; brand: string; image: string }>();
  const items: ({
    row: number;
    options: string[];
    dimensions: { key: string; value: string }[];
  } & Record<Field, string>)[] = [];
  let imageRows = 0;

  for (const record of feed.records) {
    const item = Object.fromEntries(fields.map((field) => [
      field, record.values[mapping[field]]?.trim() ?? "",
    ])) as Record<Field, string>;
    const key = item.productGroup ? `group:${item.productGroup}` : `row:${record.row}`;
    const imageOnly = feed.shopify && item.productGroup && imageColumns.some((index) => record.values[index].trim())
      && record.values.every((cell, index) => !cell.trim() || index === mapping.productGroup || imageColumns.includes(index));
    if (imageOnly) {
      imageRows++;
      continue;
    }

    const product = products.get(key) ?? { title: "", brand: "", image: "" };
    product.title ||= item.title;
    product.brand ||= item.brand;
    product.image ||= item.image;
    products.set(key, product);
    const options = optionColumns.map((index) => record.values[index].trim()).filter(Boolean);
    const dimensions = dimensionColumns.map(({ key, index }) => ({ key, value: record.values[index].trim() }));
    items.push({ row: record.row, ...item, options, dimensions });
  }

  const variants = items.map((item) => {
    const product = products.get(item.productGroup ? `group:${item.productGroup}` : `row:${item.row}`);
    return {
      ...item,
      title: item.title || (feed.shopify ? product?.title : "") || "",
      brand: item.brand || (feed.shopify ? product?.brand : "") || "",
      image: item.variantImage || item.image || (feed.shopify ? product?.image : "") || "",
    };
  });
  return { products: products.size, variants, imageRows };
}

export const sampleName = "sample-google-shopping.csv";
export const sampleCsv = [
  "id,item_group_id,title,description,price,availability,brand,gtin,link,image_link,color",
  'TRAIL-GRN,TRAIL,"Trail bottle, green",Reusable bottle,19.00 USD,in_stock,Demo Outfitters,,https://example.com/trail-green,https://example.com/trail-green.jpg,Green',
  'TRAIL-BLK,TRAIL,"Trail bottle, black",Reusable bottle,19.00 USD,in_stock,Demo Outfitters,,https://example.com/trail-black,https://example.com/trail-black.jpg,Black',
  "TOTE,,Everyday tote,Cotton tote,14.00 USD,in_stock,Demo Outfitters,,https://example.com/tote,https://example.com/tote.jpg,",
].join("\n") + "\n";
