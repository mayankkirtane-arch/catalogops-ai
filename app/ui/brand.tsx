import Link from "next/link";

const paths = {
  arrow: "M4 12h16m-7-7 7 7-7 7",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  folder: "M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18",
  compare: "M3 7h17l-4-4m5 14H4l4 4",
  report: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9ZM14 3v6h6M8 16v-2m4 2v-5m4 5v-3",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM12 15v2",
  alert: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7v6m0 4h.01",
  chat: "M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-5a9 9 0 1 1 16.6-4.5ZM8 10h8m-8 4h5",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "m5 5 14 14M19 5 5 19",
};

export function Icon({name, size=18}: {name:keyof typeof paths; size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export function Wordmark() {
  return <Link className="wordmark" href="/" aria-label="CatalogOps AI home">
    <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M2 24.5 18 33l16-8.5V20l-16 8.5L2 20Z" fill="#0f766e"/>
      <path d="M2 17.5 18 26l16-8.5V13l-16 8.5L2 13Z" fill="#0d9488"/>
      <path d="M2 10.5 18 2l16 8.5L18 19Z" fill="#14b8a6"/>
      <path d="m12.5 10.5 4 2.2 7-4" stroke="white" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
    <span>CatalogOps <span className="brand-ai">AI</span></span>
  </Link>;
}
