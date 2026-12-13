import { createFileRoute } from "@tanstack/react-router";

import { LegalPage, LegalSection } from "@/components/app/LegalPage";

const TITLE = "Privacy Policy — Transfer Set";
const DESC = "How Transfer Set collects, uses and protects your information.";

export const Route = createFileRoute("/privacy")({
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
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy Policy"
      intro="Transfer Set helps you prepare property transfer documents. This policy explains what information we handle and the choices you have. It applies to everyone: guests and signed-in users."
    >
      <LegalSection title="1. Information we collect">
        <ul>
          <li><strong>Account details:</strong> your name, email address and profile picture when you sign in with Google, or the name and email you enter when you sign up with email.</li>
          <li><strong>Your documents:</strong> the files and details of parties you save to your account.</li>
          <li><strong>Records in Google Drive:</strong> if you use the Records page and connect Google Drive, the records (name, date, notes, images and PDFs) you save are stored in your own Google Drive, not on our servers.</li>
          <li><strong>Activity history:</strong> a record of actions such as creating, editing, sharing or deleting a file, shown to you on your Activity page.</li>
          <li><strong>Technical data:</strong> basic information such as browser type and error reports, used to keep the service working.</li>
        </ul>
      </LegalSection>

      <LegalSection title="2. Guest use">
        <p>You can use the tool as a guest without an account. Guest work stays on your device and is not saved to our servers. Clearing your browser data may remove it.</p>
      </LegalSection>

      <LegalSection title="3. How we use information">
        <ul>
          <li>To create and secure your account and keep you signed in.</li>
          <li>To save, show, share and print the documents you create.</li>
          <li>To maintain, troubleshoot and improve the service.</li>
          <li>To send account emails such as confirmation and password reset links.</li>
        </ul>
        <p>We do not sell your personal information and we do not use your documents for advertising.</p>
      </LegalSection>

      <LegalSection title="4. Google sign-in and Google Drive">
        <p><strong>Sign-in:</strong> if you choose Google sign-in, we receive only your name, email address and profile picture.</p>
        <p><strong>Google Drive (optional):</strong> the Records page asks for the <code>drive.file</code> permission only when you choose "Connect Google Drive". This permission lets Transfer Set see and manage only the files and folders it creates itself, in a folder called "Transfer Set Records". It cannot see your other Drive files.</p>
        <ul>
          <li>We use this access only to save, open, download, share and delete the records you create in the app.</li>
          <li>Your Drive files are not copied to our servers, sold, used for advertising, or used to train AI models.</li>
          <li>No person at Transfer Set reads your Drive files, except where you share a file with us or the law requires it.</li>
        </ul>
        <p>You can disconnect at any time in your <a href="https://myaccount.google.com/permissions" className="font-medium text-foreground underline" target="_blank" rel="noreferrer">Google Account permissions</a>. Deleted records go to your Google Drive bin, where you can restore or permanently delete them.</p>
        <p>Transfer Set's use of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy" className="font-medium text-foreground underline" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
      </LegalSection>

      <LegalSection title="5. Storage and security">
        <p>Signed-in files are stored in your private account and are protected by access rules so that only you can open, change or delete them. Records saved to Google Drive are protected by your Google Account's own security. Data is sent over encrypted connections. No system is perfectly secure, so please keep your password private and sign out on shared devices.</p>
      </LegalSection>

      <LegalSection title="6. Sharing">
        <p>We share information only with the service providers that host and run the app (for example, hosting, database and authentication providers), when you choose to share a file with someone, or when the law requires it. Anyone you share a file or record with, for example through a Drive "anyone with the link" link, can see its contents until you stop sharing.</p>
      </LegalSection>

      <LegalSection title="7. Cookies and local storage">
        <p>We use cookies and browser storage that are needed to keep you signed in and remember your preferences and guest work. We do not use them for third-party advertising.</p>
      </LegalSection>

      <LegalSection title="8. Retention and your choices">
        <ul>
          <li>You can edit your display name on your profile page at any time.</li>
          <li>You can delete any saved file or record whenever you like.</li>
          <li>You can remove Transfer Set's Google Drive access in your Google Account at any time.</li>
          <li>You can ask us to delete your account and all related data by contacting us.</li>
        </ul>
        <p>We keep your data while your account is active and remove it when you ask us to delete it, unless the law requires us to keep it.</p>
      </LegalSection>

      <LegalSection title="9. Children">
        <p>Transfer Set is not intended for children under 13, and we do not knowingly collect their information.</p>
      </LegalSection>

      <LegalSection title="10. Changes to this policy">
        <p>We may update this policy from time to time. The date at the top shows when it last changed. Continuing to use the service after an update means you accept the new version.</p>
      </LegalSection>

      <LegalSection title="11. Contact">
        <p>For privacy questions or deletion requests, contact the site owner using the contact details provided on the website where Transfer Set is published.</p>
      </LegalSection>
    </LegalPage>
  );
}
