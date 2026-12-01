# Complete the video studio and social publishing

Reviewed: **1 December 2026**. This is an implementation plan, not a claim that the unfinished integrations already work.

The immediate goal is one dependable journey: create and review an educational video, connect an account, approve a specific export and caption, and publish it once. Scheduling follows that working manual path.

## Starting point

| Area | Evidence in this repository | Remaining acceptance |
| --- | --- | --- |
| Studio | Accounts, private workspaces, projects, storyboards, speech, rendering and saved-output flows | Complete the hosted journey with a fresh account and an actual reviewed video |
| Hosting | [3 November migration/deployment records](PROJECT-STATUS.md) describe Render/Supabase services and a Vercel build | Verify current service health, frontend/API wiring, email, private playback and recovery |
| Instagram connection | [F13](milestones/F13-INSTAGRAM-CONNECTION.md) implements OAuth state, encrypted tokens, refresh and disconnect | Configure the real Meta app and demonstrate a real professional-account connection |
| Instagram publishing | Connection changes already pause delivery records | Implement and verify publishing; F13 does not post content |
| Facebook | Requested extension to the original Instagram-first scope | Add a separate Page connection and publishing adapter |
| Scheduling | Existing durable jobs provide reusable infrastructure | Add delivery-specific leases, approval binding, retries, reconciliation and monitoring |

## 1. Finish the hosted video journey

Start here before adding another integration. Check the frontend's `API_INTERNAL_ORIGIN`, same-origin API proxy, production auth origin, email delivery, database roles, worker, fonts and private storage using the [hosting guide](HOSTED-PILOT-PLAN.md).

Run one recorded acceptance journey: signup, email verification, login, create a project, generate or edit a storyboard, inspect the evidence, approve the saved revision, acknowledge speech use, render, play and download. Sign out and back in; confirm the same saved output remains available. Use a small explicitly approved allowance for any real provider calls.

Exercise a failed provider request, an exhausted allowance and a worker restart. The interface should explain recovery and retain the user's work. Record actual render duration, failure rate and cost rather than promising unlimited generation.

**Done:** a reviewer can reproduce the hosted journey without a developer's local machine, and another account cannot access the project's media.

## 2. Connect one real Instagram professional account

Continue the existing **Instagram Login** adapter in [`apps/api/src/modules/instagram`](../apps/api/src/modules/instagram). Meta documents `instagram_business_basic` and `instagram_business_content_publish` for this route. The authorization code is exchanged on the server, followed by a long-lived token; refresh must happen before expiry. Standard access is suitable for an owned/managed account added in the app dashboard; serving other accounts requires the appropriate access approval. See [Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login).

Implementation tasks:

- Add the intended professional account to the Meta app's development configuration and confirm the exact granted permissions.
- Store `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, an explicitly selected supported `INSTAGRAM_API_VERSION`, and `INSTAGRAM_TOKEN_KEY` in server configuration. Keep the encryption key stable and backed up separately from the database.
- Register the exact HTTPS callback `APP_ORIGIN/api/v1/instagram/callback`. The frontend, cookie session and callback must use the intended origin.
- Run `npm run instagram:check`, then complete the account owner's interactive login and consent. Confirm the returned account identity and permission response match the adapter.
- Implement monitored refresh and provider deauthorization/revocation handling. Expired or rejected access should pause deliveries and request reconnection.

Keep the existing single-use state, session/workspace binding, AES-GCM token encryption and redacted audit records. Never collect a user's Instagram password inside Newbert or put provider tokens in the browser.

**Done:** connect, refresh, disconnect and reconnect work with the real owner account; replayed callbacks and cross-workspace access fail; disconnect stops queued work. This gate does not authorize a post.

## 3. Publish one approved Instagram Reel manually

The official flow creates a media container, checks its processing status, then publishes the ready container. For the current Instagram Login path, Meta needs to fetch the video from a reachable URL; the studio's session-bound playback URL is insufficient. Query the publishing-limit endpoint and validate the current media requirements before submission. See [Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing).

Proposed application work:

1. Add a reviewed export record binding the workspace, connection/grant, immutable video version, caption and approval. Show the destination account before the user confirms.
2. Create a restricted, expiring media-delivery URL for that export. It must remain accessible long enough for provider processing while exposing only the approved artifact. Keep the general media bucket private.
3. Add provider methods for container creation, status lookup and publication. Persist each returned provider identifier before the next external step.
4. Grant the publishing executor only the minimum token access it needs. The current F13 worker cannot read the encrypted secret table; review that boundary explicitly.
5. Show progress and store the published media ID and permalink. A request timeout after submission is an uncertain outcome: reconcile provider state before offering a retry.

**Done:** one owner-approved Reel appears on the intended account; reloading, double-clicking and retrying after a timeout do not create a second post. Failed processing and rejected access produce useful recovery messages.

## 4. Add Facebook Page publishing

Use a **Facebook Page** as the initial destination. Keep its connection, permissions and Page token separate from the Instagram Login grant. The Page video documentation requires a Page access token associated with the ability to create content, plus `pages_manage_posts`, `pages_read_engagement` and `pages_show_list`. Confirm the permissions and dependencies shown for the selected product/version in the dashboard. See [Page Videos](https://developers.facebook.com/docs/graph-api/reference/page/videos).

For Reels, implement the Page-specific start/upload/status/finish lifecycle and persist its video/upload identifiers. The [Page Video Reels reference](https://developers.facebook.com/docs/graph-api/reference/page/video_reels) defines its publishing state, scheduling and AI-generated disclosure fields. Decide whether Newbert or Meta owns a given schedule; do not create both schedules for the same delivery.

Add a Page selector, account-access checks, encrypted token storage, refresh/reconnect behavior and clear destination labels. Reuse the approved artifact and delivery abstractions, with a separate platform adapter and provider error mapping.

**Done:** one explicitly approved video publishes to the chosen Page, the user sees its link, and missing permission or token revocation pauses the delivery. Instagram success must not automatically imply Facebook success.

## 5. Add durable scheduling and duplicate protection

Reuse the PostgreSQL job/lease infrastructure, but implement social delivery as its own state machine:

```mermaid
stateDiagram-v2
  [*] --> Approved
  Approved --> Scheduled
  Scheduled --> Processing
  Processing --> Published: Confirmed result
  Processing --> Reconcile: Uncertain result
  Reconcile --> Published: Provider confirms
  Reconcile --> NeedsReview: Cannot establish outcome
  Processing --> Paused: Access or quota problem
  Scheduled --> Cancelled: User cancels
  Paused --> Approved: User reviews recovery
```

Store schedule instants in UTC and display the selected IANA timezone, such as `Asia/Kolkata`. Use a uniqueness constraint for the approved delivery and a lease/fencing token for execution. Persist platform identifiers and attempts; retry only operations whose prior outcome is known to be safe to repeat. Use bounded backoff, current provider limits and a maximum attempt count.

Changing the video, caption, connection or destination invalidates the old approval. Reconnection must not silently resume posts authorized for a previous grant. Add cancellation, a delivery history, a reconnect action, redacted diagnostics and alerts for stalled/reconciling work.

An application idempotency key alone cannot guarantee exactly-once behavior at an external API. Reconciliation and visible uncertain states are part of completion.

**Done:** a scheduled test survives a worker restart, publishes once, records its outcome and respects cancellation, account changes and revoked access.

## 6. Prepare access for external creators

Demonstrate the completed flow with development-role accounts before requesting wider access. Meta's [App Review guide](https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction) requires a working, reachable application and recordings showing each requested permission in use. Prepare accurate privacy/data-deletion information, reviewer instructions and a dedicated test path. Do not request unused permissions.

Meta distinguishes Standard and Advanced Access and requires business verification for new Advanced Access permissions; its [data handling FAQ](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/data-handling-questions/faqs) also describes the ongoing data-use process. Follow the actual dashboard requirements for this app. Approval timing is an external dependency, not an engineering completion promise.

**Done:** the permissions needed for the intended audience are approved, an external pilot user can finish onboarding, deletion/disconnect works, and monitoring and support instructions are ready.

## Proposed delivery sequence

| Work package | Deliverable | Depends on |
| --- | --- | --- |
| A | Recorded hosted signup-to-video acceptance | Current hosting configuration and approved provider allowance |
| B | Real Instagram connection and recovery | Meta app setup, professional account, HTTPS callback |
| C | One manually approved Instagram Reel | A + B + provider-readable export delivery |
| D | One manually approved Facebook Page video | A + Page access and separate adapter |
| E | Durable scheduling and reconciliation | C/D with known provider behavior |
| F | External creator pilot and review | Completed flow, documentation and required Meta approvals |

Complete and verify each package before expanding the next one. This sequence is a planning recommendation; no delivery dates or platform approvals have been promised.

## Release evidence to collect

- Unit/integration cases for invalid media, rejected scopes, token expiry, replay, cross-workspace access, double submission, cancelled schedules and ambiguous provider outcomes.
- One real, explicitly authorized publishing run per platform, separate from mocked CI results.
- A restart/retry demonstration with no duplicate delivery, plus a revocation/reconnect demonstration.
- A short product walkthrough, architecture explanation and measured latency/cost/failure notes for the portfolio.
- An updated status record that distinguishes implemented code, passing automated checks and accepted live behavior.

Keep AI assistance transparent. A strong engineering case study explains the system's decisions, limitations and observed behavior, including what still needs work.
