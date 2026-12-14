import { permanentRedirect } from "next/navigation";

export default function PaidAudit() {
  permanentRedirect("/feed-checker");
}
