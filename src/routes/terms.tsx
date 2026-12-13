import { createFileRoute } from "@tanstack/react-router";

import { LegalPage, LegalSection } from "@/components/app/LegalPage";

const TITLE = "Terms of Service — Transfer Set";
const DESC = "The rules for using Transfer Set.";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of Service"
      intro="By using Transfer Set, as a guest or with an account, you agree to these terms. If you do not agree, please do not use the service."
    >
      <LegalSection title="1. The service">
        <p>Transfer Set provides tools and templates to prepare, save and print property transfer documents. We may change, add or remove features at any time.</p>
      </LegalSection>

      <LegalSection title="2. Not legal advice">
        <p>Templates and documents are provided for convenience only. They are not legal advice and may not suit your situation or local law. Check every document and, where needed, consult a qualified lawyer or the relevant authority before signing or registering anything.</p>
      </LegalSection>

      <LegalSection title="3. Your account">
        <ul>
          <li>Give accurate information and keep your sign-in details secure.</li>
          <li>You are responsible for activity that happens under your account.</li>
          <li>Tell us promptly if you think your account has been accessed without permission.</li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Your content">
        <p>You own the documents and information you enter. You give us permission to store and process them only so we can provide the service to you. You are responsible for making sure you have the right to use the details you enter, including information about other people.</p>
      </LegalSection>

      <LegalSection title="5. Acceptable use">
        <p>You agree not to:</p>
        <ul>
          <li>Use the service for anything unlawful, fraudulent or misleading.</li>
          <li>Try to access other people's accounts or files, or break the service's security.</li>
          <li>Upload malicious code or overload or disrupt the service.</li>
          <li>Copy, resell or reverse engineer the service except where the law allows.</li>
        </ul>
      </LegalSection>

      <LegalSection title="6. Sharing files">
        <p>If you share a file or record, anyone with the link can view its contents until you stop sharing. You decide what to share and are responsible for it. Records saved to Google Drive are also subject to Google's own terms.</p>
      </LegalSection>

      <LegalSection title="7. Availability and backups">
        <p>We work to keep the service running but do not promise it will always be available or error-free. Please keep your own copy of important documents.</p>
      </LegalSection>

      <LegalSection title="8. Suspension and termination">
        <p>You may stop using the service and ask to delete your account at any time. We may suspend or end access if these terms are broken or to protect the service or other users.</p>
      </LegalSection>

      <LegalSection title="9. Disclaimer and liability">
        <p>The service is provided "as is" without warranties of any kind. To the extent the law allows, we are not liable for indirect or consequential loss, or for loss arising from errors in documents, from relying on templates, or from data loss.</p>
      </LegalSection>

      <LegalSection title="10. Privacy">
        <p>Our <a href="/privacy" className="font-medium text-foreground underline">Privacy Policy</a> explains how we handle your information and forms part of these terms.</p>
      </LegalSection>

      <LegalSection title="11. Changes to these terms">
        <p>We may update these terms. The date at the top shows the latest version. Continuing to use the service after a change means you accept it.</p>
      </LegalSection>

      <LegalSection title="12. Contact">
        <p>For questions about these terms, contact the site owner using the contact details provided on the website where Transfer Set is published.</p>
      </LegalSection>
    </LegalPage>
  );
}
