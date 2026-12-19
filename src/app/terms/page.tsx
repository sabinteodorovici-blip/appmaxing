import { LegalPage } from "@/components/landing/legal-page";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="December 19, 2026">
      <p>By creating an account you agree to these terms.</p>
      <h2>Your content</h2>
      <p>You own the videos and text you upload. You give AppMaxing permission to process them (for example to add captions or create variants) and to publish them to the accounts you connect, only as you instruct.</p>
      <h2>Acceptable use</h2>
      <p>You are responsible for what you publish and must follow the rules of each platform you post to, including Meta&apos;s Terms and Community Standards. Do not use AppMaxing to publish content you do not have the rights to.</p>
      <h2>Plans and billing</h2>
      <p>Paid plans renew automatically until cancelled. You can cancel at any time and keep access until the end of the paid period.</p>
      <h2>Availability</h2>
      <p>We work to keep the service running, but it is provided as is. Social platforms can change or limit their APIs, which may affect publishing.</p>
      <h2>Ending your account</h2>
      <p>You can stop using AppMaxing at any time. We may suspend accounts that break these terms or the rules of the connected platforms.</p>
    </LegalPage>
  );
}
