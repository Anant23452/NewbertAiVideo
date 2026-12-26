# Newbert AI Video

Newbert AI Video powers the Newbird Social Automation studio. Create narrated educational Reels in English, Hindi, or Hinglish. Start with a topic, edit the story scene by scene, and generate a vertical video with a voiceover. Then publish it to Instagram or schedule it for later.

[Open the studio](https://newbert-ai-video.vercel.app/) · [Run locally](#run-locally) · [Architecture](#architecture) · [Documentation](#documentation)

![Newbird Social Automation homepage with the video idea field, narration language selector, and vertical video examples](docs/ui/homepage.jpg)

## From an idea to a Reel

1. **Open a project.** Start a new video or pick up a saved draft in [Projects](https://newbert-ai-video.vercel.app/app/projects).
2. **Generate the story.** Choose the narration language, then review the script and its sources. Edit any scene before approving the narration.
3. **Generate video with voice.** Newbert records the voiceover, times the visuals to the speech, and renders a 720 × 1280 MP4. Preview the result or download it with a separate VTT caption file.
4. **Share on Instagram.** Review the caption and connected account. Choose **Post now** or **Schedule for later**. You can also upload a narrated H.264/AAC MP4 up to 3 MB.

For example, a Hinglish lesson on breadth-first search can start with exploring a building floor by floor, then show why a queue visits tree nodes one level at a time.

### Comment replies

Connect a professional Instagram account and choose a trigger. An exact keyword such as `GUIDE` can send a resource link privately, or you can reply to comments on one selected Reel. Preview the message before enabling the rule.

## Run locally

Use Node.js 22+, npm, and FFmpeg. The Windows launcher uses embedded PostgreSQL. For Hindi text, make sure a Devanagari font such as Nirmala UI is available.

```powershell
git clone https://github.com/Anant23452/NewbertAiVideo.git
cd NewbertAiVideo
npm ci
npm run dev
```

The launcher prepares the local database and starts the web app, API, and worker. Open [localhost on port 3001](http://127.0.0.1:3001/). The API listens on port 3100.

Local verification and recovery emails are saved on disk. After requesting a link, run the corresponding command in a second terminal with your own email address.

```powershell
npm run auth:mail -- you@example.com --open
npm run auth:mail -- you@example.com --reset --open
```

### Configure generation

Add the following settings to the ignored `apps/api/.env` file and restart the studio. Keep credentials out of Git and project briefs.

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.1-flash-lite
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
ELEVENLABS_MODEL=eleven_multilingual_v2
```

Gemini writes the story and ElevenLabs generates the narration. The current voice integration checks free-plan eligibility and requires attribution for noncommercial use. Review factual claims before approving a script.

Instagram publishing and replies require a configured Meta app, a public HTTPS endpoint, and the appropriate account permissions. Scheduled delivery depends on the worker running at the selected time. See the [Instagram setup guide](docs/deployment/INSTAGRAM-REVIEW.md).

## Architecture

| Component | Responsibility |
| --- | --- |
| [Next.js and React](apps/web/) | Project editor, source review, preview, and publishing controls |
| [Fastify and Better Auth](apps/api/) | Authentication, workspace access, provider integrations, and social delivery |
| [Worker](apps/worker/) | Queued planning, narration, and rendering jobs |
| [PostgreSQL](packages/database/) | Drafts, submitted versions, job state, and delivery history |
| [Composition](packages/contracts/src/composition.ts) | Shared scene instructions for browser previews and FFmpeg rendering |

## Verification

```powershell
npm run check:web
npm run build:api
npm run test:f9
npm run test:social
```

Run the integration suites with local PostgreSQL available. See [testing requirements](docs/TESTING.md) for platform details and the distinction between simulated provider tests and live checks.

## Documentation

- [Database setup and migrations](packages/database/README.md)
- [Storyboard planning and source review](docs/milestones/F7-F8-PLANNING-STORYBOARD.md)
- [Narration and video rendering](docs/milestones/F9-F10-NARRATION-RENDERING.md)
- [Saved videos and revisions](docs/milestones/F11-OUTPUT-HISTORY-REVISIONS.md)
- [API specification](docs/api/openapi-v1.json)
- [Project roadmap](docs/COMPLETION-ROADMAP.md)

Built by [Anant Kumar Patel](https://github.com/Anant23452).
