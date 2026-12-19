import { redirect } from "next/navigation";

// Competition accounts no longer use an external Accounts OAuth callback.
// Any stale /auth/callback navigation is sent to the local Competition login.
export default function AuthCallbackPage() {
  redirect("/login");
}
