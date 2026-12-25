# Instagram review notes for Newbert Social

The product name on the website is Newbird Social Automation. The authorization screen uses Newbert Social. This installation manages the operator’s own Instagram professional account. The people commenting on a Reel do not need a Newbird login.

## Links for Meta

- [Website](https://newbert-ai-video.vercel.app/)
- [Privacy policy](https://newbert-ai-video.vercel.app/privacy)
- [Data deletion instructions](https://newbert-ai-video.vercel.app/data-deletion)
- [Account connection](https://newbert-ai-video.vercel.app/app/publishing)
- [Comment replies](https://newbert-ai-video.vercel.app/app/replies)
- [Video creation](https://newbert-ai-video.vercel.app/app/create)

## Permission explanations

Request only the features being demonstrated. Keep each explanation paired with real evidence from that feature.

| Permission | Why the operator uses it | Evidence to show |
| --- | --- | --- |
| instagram_basic | Unified Login identifies the selected Instagram professional account. The studio displays the account name so the operator knows which profile will publish and send replies. | Authorize one professional account and show its username under Connect accounts. |
| instagram_manage_comments | Newbird reads new comment events and checks recent comments on a selected published Reel. It compares the post ID, author, comment ID, text and time against an active rule and excludes the operator’s own comments. | Show a fresh top-level comment from a separate eligible account and the result of checking that Reel. |
| instagram_manage_messages | Newbird uses the matching comment ID to send one private reply containing the operator's message and resource link. A unique receipt prevents duplicate attempts. The workflow does not need to read the recipient's inbox. | Show the recorded attempt and the actual private reply in the commenter’s Instagram inbox or Requests. A preview or enabled switch alone cannot establish delivery. |
| instagram_content_publish | The operator selects a video, reviews the caption and authorizes publishing. The service creates an Instagram Reel container, checks processing and publishes the approved asset. | On an authorized test profile, show the approval, completed publication and the same Reel on Instagram. Do not publish duplicate posts to obtain a test count. |

## Reviewer walkthrough and recording plan

1. Use a dedicated reviewer workspace if Meta requests access. Provide approved credentials through Meta's private review fields only. Keep owner passwords, verification links, access tokens, app secrets and real customer information out of recordings and this repository.
2. Sign in. Open Connect accounts and choose Connect Instagram. Show the Meta consent screen and one authorized professional Instagram asset. Return to the studio and show the connected handle. A connection alone does not enable DMs.
3. For publishing, show the approved video and caption, the explicit publish action, the resulting published state and matching Reel. Use a caption that discloses the link reply to commenters. Only record an authorized publish.
4. Open Comment replies. Choose Any comment · one Reel, the intended published Reel, a short message and an HTTPS resource. Show the preview and the account confirmation, then turn on replies. On a live account with a rule already enabled, keep it enabled and show the saved selections.
5. In a separate authorized test account, leave a new top-level comment such as “Hello” after activation. Show the same Reel in both accounts. Wait for the automatic path. Record the reply count and the receiving account's actual DM, including the destination link. If the manual check is needed, label that step explicitly. Record any failure as a failure.
6. Show that replaying a check does not duplicate the DM. In a test workspace demonstrate Pause replies and where to disconnect. Keep the production connection intact.
7. Open the public policy and deletion instructions while signed out. Explain how the operator processes deletion requests. Check any data handling answers against actual provider arrangements before certifying.

## Operational checks

- The signed webhook endpoint is `/api/v1/instagram/comments`. Verify the comments subscription for both the Meta app and the Instagram account. Verify the access level in Meta and test with a new comment from an unrelated account before claiming public coverage.
- The backup scan reads a maximum of 25 recent comments on the selected Reel every two minutes while the API process is running. It can miss comments during busy periods or host sleep. A result of zero means no comments were returned to that check. It does not establish that the Instagram post has no comments.
- The active rule applies to new eligible top-level comments. A prior attempt or an uncertain send must not be retried blindly. Check the inbox or Requests independently before asserting receipt.
- The app does not require advertising access for this workflow. Tech Provider enrollment applies to separate business portfolios. Use the company's actual records if business verification is requested.

## Meta references

- [Instagram webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-instagram)
- [Private replies](https://developers.facebook.com/documentation/instagram-platform/private-replies)
- [App Review](https://developers.facebook.com/docs/app-review/)
- [Business verification](https://developers.facebook.com/docs/development/release/business-verification/)
