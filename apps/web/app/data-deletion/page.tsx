import Link from "next/link";
import { PrivacyInfo } from "../../components/privacy-info";

export const metadata = {
  title: "User data deletion | Newbird Social Automation (Newbert Social)",
  description:
    "Request deletion of Newbird workspace, form, Instagram or LinkedIn data.",
};
export default function Deletion() {
  return (
    <PrivacyInfo deletion>
      <p>
        You can request deletion even if you have never created a Newbird
        account. The connected app appears as <strong>Newbert Social</strong> in
        Meta.
      </p>
      <h2>Request deletion</h2>
      <ol>
        <li>
          Send a private Instagram message to{" "}
          <a href="https://www.instagram.com/rejex534/">@rejex534</a> with the
          words <strong>Newbird data deletion</strong>. Use the account involved
          if you can.
        </li>
        <li>
          Say what to remove. For a comment, include the comment link if
          available, or the Reel link, your handle and approximate comment time.
          For a form, identify the offer and creator. For a workspace, identify
          the account and say whether to remove specific data or the entire
          workspace.
        </li>
        <li>
          The operator handles requests manually and may need to verify control
          of the account or email before removing records. Use the same private
          conversation to ask about progress or confirmation. A hashed reply
          receipt may need the original comment ID to locate it.
        </li>
      </ol>
      <h2>Stop automated replies or disconnect</h2>
      <p>
        In <Link href="/app/replies">Comment replies</Link>, select{" "}
        <strong>Pause replies</strong> to stop new sends. In{" "}
        <Link href="/app/publishing">Connect accounts</Link>, choose the
        connected channel and confirm disconnection. You can also remove the app
        from the relevant platform’s connected apps or business integrations.
      </p>
      <p>
        Disconnecting leaves previously published content, delivered messages
        and some workspace records in place. For removal of remaining Newbird
        data, follow the request steps above.
      </p>
      <h2>Copies outside Newbird</h2>
      <p>
        Use the original platform to manage posts, comments and messages there.
        If you submitted a lead form, contact the creator named on it about any
        email lists or exports. Backups and records required for security or
        legal obligations may remain after active data is removed.
      </p>
    </PrivacyInfo>
  );
}
