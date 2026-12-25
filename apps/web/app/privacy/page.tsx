import Link from "next/link";
import { PrivacyInfo } from "../../components/privacy-info";

export const metadata = {
  title: "Privacy policy | Newbird Social Automation (Newbert Social)",
  description:
    "How Newbird uses Instagram comments, connected accounts, video projects and contact forms, and how to request data deletion.",
};
export default function Privacy() {
  return (
    <PrivacyInfo>
      <p>
        This policy covers the Newbird studio, its connected social accounts,
        people who comment on posts with a reply rule, and visitors who submit a
        contact form.
      </p>
      <h2>When you comment on Instagram</h2>
      <p>
        When a creator enables replies, Newbird receives comment events from
        Meta or checks recent comments on the selected Reel. It reads the
        comment text, comment and media IDs, time, and available author
        identifiers to match the rule, exclude the creator’s own comments and
        avoid replying twice.
      </p>
      <p>
        A rule may match an exact keyword across posts or any new top-level
        comment on one selected Reel, including an emoji. Newbird sends the
        comment ID, creator’s message and link to Meta for a private reply.
        Instagram controls delivery. Commenting does not sign you up for an
        email list.
      </p>
      <p>
        Newbird’s reply log stores a hash derived from account and comment IDs,
        an attempt time and delivery status. It does not store your comment text
        in that log. A creator can see totals for reply attempts.
      </p>
      <h2>Studio accounts and publishing</h2>
      <ul>
        <li>
          Sign-in uses your email, password hash, session cookies and
          verification records. Newbird uses these to authenticate you, recover
          access and protect your workspace. Browser storage helps remember
          choices and avoid duplicate submissions.
        </li>
        <li>
          Projects may include topics, sources, drafts, narration, media,
          approvals and export history. Newbird uses these to produce, save and
          deliver your videos.
        </li>
        <li>
          Connecting Instagram or LinkedIn gives Newbird account identifiers,
          profile details, permissions and an access token stored in encrypted
          form. Newbird uses these to show the account you selected and perform
          the actions you enable.
        </li>
        <li>
          Publishing shares the approved media and caption with the selected
          platform and records delivery status and post IDs. Instagram may fetch
          a video using a temporary link. A published post can be public.
        </li>
      </ul>
      <h2>Forms and external links</h2>
      <p>
        When you request information, the creator named on the form can view and
        export your email and consent record, including the time and version of
        the consent text. The creator manages any exported copies. Sites you
        open from a reply or a video have their own privacy practices.
      </p>
      <h2>Service providers</h2>
      <p>
        Vercel, Render and Supabase provide hosting and database services.
        Hosting and email providers may process network addresses, request
        details and delivery information to run and secure the service.
        Connected features send the required data to Meta or LinkedIn. Providers
        may process data outside your country.
      </p>
      <p>
        For video features, topic searches can go to Wikipedia, planning inputs
        and sources to Google Gemini, and the narration script and voice choice
        to ElevenLabs. The Instagram reply feature matches rules directly and
        does not submit comments to these AI tools.
      </p>
      <h2>Retention and your choices</h2>
      <p>
        Workspace records, projects, contacts, publishing history and reply
        receipts can remain until removed or a deletion request is processed.
        Disconnecting Instagram removes the stored access token and disables its
        active reply rule. Connection history may remain. Temporary publishing
        media is cleared during delivery or cleanup. Providers may retain backup
        and security records on their own schedules.
      </p>
      <p>
        You can pause a rule, disconnect a channel or request access, correction
        or removal of your information. See the{" "}
        <Link href="/data-deletion">data deletion instructions</Link> for how to
        make a request, including if you only commented on a Reel.
      </p>
    </PrivacyInfo>
  );
}
