import { LegalPage } from "@/components/landing/legal-page";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 19, 2026">
      <p>AppMaxing helps you upload, edit and schedule videos to the social media accounts you connect. This page explains what data we keep and why.</p>
      <h2>What we collect</h2>
      <p>Your name, email address and, if you sign in with Google or Facebook, your account id and profile picture from that provider. When you connect Facebook Pages or Instagram accounts we store access tokens (encrypted) and basic Page details such as name, follower count and post statistics. We also store the videos, captions and schedules you create.</p>
      <h2>How we use it</h2>
      <p>Only to run the service for you: to sign you in, to publish the posts you schedule, and to show you analytics. We do not sell your data and we do not use it for advertising.</p>
      <h2>Where it is stored</h2>
      <p>Data is stored with our hosting and database providers in the European Union. Access tokens are encrypted at rest.</p>
      <h2>Deleting your data</h2>
      <p>You can disconnect any social account from the Connections page at any time, which removes its tokens. To delete your account and all of its data, contact the administrator of this AppMaxing instance and it will be removed within 30 days. If you signed in with Facebook, you can also remove AppMaxing from your Facebook settings under Apps and Websites.</p>
      <h2>Contact</h2>
      <p>Questions about privacy can be sent to the administrator of this AppMaxing instance.</p>
    </LegalPage>
  );
}
