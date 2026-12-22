import { redirect } from "next/navigation";

// The proxy normally redirects "/" first; this covers requests it doesn't match.
export default function Home() {
  redirect("/app/dashboard");
}
